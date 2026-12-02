# Rework the audio package as Effect services around an imperative audio thread

Accepted, 2026-12-01; amended the same day to favour newtypes and optics. Builds on [0004](0004-platter-playback.md); the platter model and the worklet stay.

## Context

`packages/audio` plays a decoded track from a platter model on an audio worklet ([0004](0004-platter-playback.md)). It works, and it is written imperatively throughout. That was a fair way to get scratching working, and it now sits oddly beside the rest of the repository, where the controls are pure reducers matched over tagged messages and their side effects are Commands, Subscriptions and scoped resources.

The imperative style is in four places, and they are not alike:

| Where | What it does | Why it is imperative |
| --- | --- | --- |
| `render` in `platter.ts` | Fills one block of 128 samples, 375 times a second | It has about 2.7 ms and runs on the audio thread, where an allocation risks a garbage-collection pause that is heard as a click |
| `apply`, `grab`, `moveHand`, `release`, `seek` | Change the platter when a command arrives | Habit: they mutate the same object `render` does |
| `localTrack` | Wires Web Audio nodes, sends commands, keeps the last reported position | Habit: a bag of methods over `let` variables, an `ended` callback, one `watch` listener slot, a manual `close()` and a thrown `Error` |
| `createAnalysis`, `estimateBpm` | Spectrum, alignment and tempo over typed arrays | Numerics: tight loops over samples |

The cost of the third row lands in the player. `apps/playground/src/first-light.ts` is 689 lines, and its transport holds `let context`, `let track` and `let platter`, three revision counters (`audioRevision`, `presetRevision`, `transportRevision`) that exist to throw away the results of asynchronous work that has been overtaken, a `closed` flag checked after every `await`, and hand-scheduled animation frames for the meters and the redraw. Each of those is something Effect already does: scopes, interruption, and streams.

The package's tests reflect the same split. The platter has 12 example tests and the track 210 lines of tests against a hand-built fake of the Web Audio surface, passed in through a `createNode` parameter that exists only for testing. Nothing in the package is property-tested or mutation-tested.

## Decision

Make the audio package idiomatic Effect everywhere except inside the loops that touch samples, in two steps that can each be released alone.

**Step 1. Pure platter commands.** No change in behaviour, and none outside the package.

- `PlatterCommand` and `PlatterReport` become tagged unions built from Schema, with `_tag` in place of `type`, so the worklet boundary has one schema both sides agree on and every match over them is exhaustive.
- `apply` becomes `step(platter, command, sampleRate)` and returns a new platter, as the controls' `step` does. A command arrives a few times a second at most, so the copy costs nothing. `grab`, `moveHand`, `release` and `seek` become the named cases of that match.
- `render` keeps mutating. It takes the platter and the buffers, and returns nothing. This is the one function allowed to, and a comment at its head says why.
- The worklet processor stays a class, as the platform requires, and shrinks to a shell: it holds the current platter, replaces it with `step` on a message, and calls `render` in `process`. It imports types and the pure functions only. No Effect runtime runs on the audio thread.
- The platter gets property tests generated from the command schema, and mutant.cafe is run over the package, before and after, as it was for the controls.

**Step 2. The track as a scoped service, and the player on top of it.**

- `localTrack` becomes a service, `Track`, made by a scoped Effect: connecting the nodes is the acquire, and disconnecting them the release, so `close()` goes and a track cannot outlive the scope that loaded it.
- The platter's reports become a `Stream`. `position` is the latest element, `watch` is a subscription to it, and `ended` is an element of the stream, not a callback handed in at construction.
- A file that is not usable audio fails with a tagged error in the error channel. Decoding, which is a promise that can reject, becomes an Effect with that error too.
- The Web Audio surface the track needs (a context, a filter, a gain, a worklet node) is a small service with a live Layer and a test Layer. The `createNode` parameter goes, and the fake in `local-track.test.ts` becomes that test Layer.
- In the player, loading a file and starting playback become Commands. Interruption replaces the revision counters and the `closed` flag: a load that has been overtaken is cancelled, not allowed to finish and then ignored. The position feed and the meters become Subscriptions.
- `estimateBpm` returns an `Option`. Whether it also moves off the main thread is left for when it is measured to matter.

**Throughout: newtypes for quantities, optics for updates.**

The package passes many different quantities around as bare `number`s, and the bugs that invites are the ones a type can stop. `platter.position` is in samples, a command's `seconds` is in seconds, and `apply` converts between them with `command.seconds * sampleRate` wherever it remembers to. A fader's travel and the gain it becomes are both a number from 0 to 1. A newtype makes each of these its own type at no cost at run time.

- `Samples`, `Seconds` and `Rate` (samples of buffer per sample of output) for the platter and its commands, with one named conversion between samples and seconds.
- `Level` (a fader's travel) and `Gain` (what is multiplied into the signal), so `levelGain` is the only way from one to the other.
- `Hertz` for the filter, and `Jump` for the number that tells a report from before a seek from one after it.

A newtype says what a number is, not that it is in range. Where a range must hold at a boundary, such as a level within 0 to 1 arriving from a control, the Schema for that message checks it; inside the package the newtype is enough.

Step 1 makes `step` return a new platter, and that is where optics come in. A platter is a struct, a hand on the record is an optional part of it, and each command changes one or two fields. A lens per field (`Optic.id<Platter>().key("rate")`) and a prism for the part that exists only while a hand is following replace the object spreads that pure updates otherwise need, and name what each command touches. The same lenses give the tests a way to say "this command changes only these fields". `Newtype.makeIso` is itself an optic, so a lens can focus through a `Seconds` to the number inside it where arithmetic needs it.

Optics are not used in `render`, the analysis or the tempo estimate. An optic builds a new value on every update, which is the allocation those loops exist to avoid; they keep assigning to fields. Newtypes are used there, because they cost nothing.

Both come from the installed `effect` 4.1.6. `Optic` is marked stable. `Newtype` is marked unstable, and its wrap and unwrap are identity casts: the distinction exists only in the type checker and nothing is allocated, which is what allows it inside loops that must not allocate.

`createAnalysis` is not changed. It is called every frame by the renderer, it is correct against the native reference ([0001](0001-first-light.md)), and its loops are the same kind of code as `render`.

## Alternatives

- **Leave it.** It works and is tested. But every new transport feature adds another revision counter or callback to `first-light.ts`, and the package stays the one place in the repository that cannot be tested the way the rest is.
- **Make everything pure, `render` included.** `render` would return a new platter each block, which is one small object 375 times a second on the audio thread. It would probably be fine, and "probably" is the problem: a click under load is hard to reproduce and harder to attribute. The model is already separated from the thread; purity inside the loop buys nothing a test can see.
- **Run an Effect runtime in the worklet.** It would let the processor be written like the rest. It would also put a scheduler, fibers and their allocations on a thread with a hard deadline, and bundle the runtime into the worklet module. Nothing the processor does needs it.
- **Wrap only the edges: keep `localTrack` and call it from Commands.** Smaller, and it would remove the revision counters. But the callbacks and the manual `close()` would remain, so the player would still be bridging two styles, and the test fake would still need its special parameter.
- **Step 2 without step 1.** Possible, since they touch different files. Step 1 is first because it is small, cannot change behaviour, and gives the platter the tests that make step 2 safe.

## Consequences

- Step 2 rewrites the transport half of `first-light.ts`. That file is what the 12 WebGPU browser tests exercise, including out-of-order file completion, so they are the acceptance test for it, and they must pass unchanged.
- The worklet boundary carries structured-clone messages. Tagged unions from Schema clone as plain objects, so nothing changes on the wire except the name of one field; both sides ship together, so there is no compatibility window.
- The audio thread still holds its own copy of the samples, and the page still learns the position a few milliseconds late. Neither is addressed here; both are recorded in [0004](0004-platter-playback.md).
- Importing Schema types into `platter.ts` must not pull the Effect runtime into the worklet bundle. A check on the built worklet's size goes into the package's tests so that a stray runtime import fails loudly.
- The audio package gains `effect` as a dependency. Today it has none.
- `Newtype` is marked unstable in Effect 4.1.6, so its API may change under us. The exposure is small: an interface declaration per quantity and calls to `Newtype.value` and `Newtype.makeIso`. If it moves, `Brand` is the fallback, at the cost of a constructor call where a newtype has a cast.
- Tests and callers must build quantities through the isos. That is a little more to type in a test, and it is the point: a test can no longer pass seconds where samples are wanted.
- Once the files import Effect, the repository's lint rules apply to them, including `no-if-statement` and `no-ternary`. `render`, the analysis and the tempo estimate will need a recorded exemption: they are loops over samples, and matching per sample is the allocation this decision exists to avoid.

## Follow-ups and review

- Owner: Alan. Step 1 can start when this is accepted.
- Before step 1, record the platter's mutation score, so the rework is shown not to weaken it.
- Review if a click or drop-out appears that was not there before step 1, or if the worklet bundle grows past a few kilobytes.

## Scoped track output · 2 December 2026

The fidelity work applies the track-lifetime portion of step 2. Acquire the decoded track and its output tap in a scoped Effect. Closing the track’s scope releases its nodes, report subscription and worklet. Timestamp reports on the audio thread and consume them as a stream on the page. Keep frame reads and the platter sample loop imperative, with reusable typed arrays. Both MilkDrop paths consume the selected PCM through the existing frame-input binding. Effect UI owns transport intent and the GPU session owns drawing. [Playback decision](0004-platter-playback.md#playback-fidelity-and-live-input--2-december-2026) · [Track tests](../../packages/audio/src/local-track.test.ts)

The page and worklet share a Schema for tagged commands and reports. A pure `step` returns the next platter for each motion command. The worklet imports the message types at compile time and uses plain record updates in `step`. The package test builds the worklet, checks its module dependencies and caps the minified bundle at 4 KiB. The production bundle for this change is 2,096 bytes. [Wire protocol](../../packages/audio/src/platter-protocol.ts) · [Worklet build test](../../packages/audio/src/platter-worklet.test.ts)

Applying newtypes and optics throughout the platter model, and migrating the remaining transport commands and subscriptions, are separate steps.

For this change, mutant.cafe 0.2.0 ran with one worker on `src/platter.ts` and its own tests in isolated snapshots. At `b329637`, tests caught all six generated mutations. After consolidating the motion commands in `step`, tests caught all three generated mutations, including both replacements of the reducer. One function in each version had no generated mutation.
