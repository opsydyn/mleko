# Rework the GPU packages: typed diagnostics, one error channel, one uniform layout

Accepted, 2026-12-01; amended the same day to begin with a Schema for the preset, and to favour newtypes and optics. Companion to [0006](0006-audio-in-idiomatic-effect.md), which does the same for audio.

## Context

Three packages draw the visualiser: `@mleko/webgpu` (a device, a canvas and a graph of render passes), `@mleko/ui-webgpu` (an Effect UI host that turns a view into those passes) and `@mleko/visuals` in `packages/mleko` (MilkDrop presets parsed and turned into passes and per-frame inputs). They are verified from the outside: 12 browser tests drive real WebGPU, and a native projectM build is the reference for what the pixels should be ([0001](0001-first-light.md), [0003](0003-programmable-milk.md)).

From the inside they are thinly tested. mutant.cafe was run over each on 1 December 2026. It breaks one function at a time in a way that still type-checks and reports whether any unit test notices.

| Package | Mutants | Caught | Missed | No test reaches it | Unit tests |
| --- | --- | --- | --- | --- | --- |
| `@mleko/audio` (for comparison) | 56 | 54 | 0 | 2 | 32 |
| `@opsydyn/effect-knobs` (for comparison) | 597 | about 561 | about 36 | 0 | 176 |
| `@mleko/webgpu` | 30 | 4 | 0 | 24 | 4 |
| `@mleko/ui-webgpu` | 23 | 8 | 13 | 0 | 2 |
| `@mleko/visuals` | 129 | 43 | 71 | 15 | 12 |

The low counts for the GPU packages understate the gap. mutant.cafe mutates named functions, and it left 36 sites in `@mleko/webgpu` and 63 in `@mleko/visuals` alone because the code is long closures with nothing to name. `graph-session.ts` is one 339-line function; the tool found 12 mutants in it and no unit test reaches any of them.

Reading the code gives the reasons. In order of how much they matter:

1. **Preset parsing takes untrusted files and is the least tested.** `eel.ts` (the equation language) has 25 surviving mutants: swapping `above` for `below`, or changing what `equal` and `sqr` return, goes unnoticed. `milk.ts` has 12. The parsers throw about 60 plain `Error`s with a message and usually no line or position, and `importMilk` chooses a format with a regex, a `try`/`catch` and two more regexes. Nothing checks that arbitrary input produces a diagnostic and not a crash.
2. **A preset's settings are not a type.** The programmable path accepts 230 named settings: 82 scalars, and four custom shapes of 24 settings and four custom waves of 13. They are kept as a list of names in a set, and a parsed preset's values are a plain record from name to number. `legacy.ts` reads them in 49 places as `v.b1ed ?? 0.25`, with each default written where it is used, so a misspelt name is not an error: it reads as the default. Whether a setting is a flag, an integer or a float is implied only by the `b`, `n` or `f` at the start of its name, and no range is checked. Only the older fixed stereo renderer has a type, `MilkPreset`, for 27 settings. The list of names is complete for what we have measured: of the 552 presets in projectM's original collection, 403 fail to import and none fails on an unknown setting.
3. **The uniform layout is written twice and agreed by convention.** `firstLightInput` fills `u[0]` to `u[25]` by number, and the WGSL reads the same slots by position. All 15 mutants in that file are unreached by unit tests. A slot moved on one side is silent until a pixel comparison fails, and that comparison says nothing about which slot.
4. **A session reports failure three ways.** As an Effect failure when opening, through a `Deferred` that `try`/`catch` blocks complete while drawing, and as a rejected promise with a plain `Error` from `prepare`. A caller must handle all three and they carry different information.
5. **`graph-session.ts` does four jobs in one closure:** it owns GPU resources, schedules frames, caches pipelines, and keeps statistics for the browser tests. About twenty mutable variables are shared between them, and the frame loop is stopped by a flag, not by a scope.
6. **The graph validator names the stage but not the rule.** Six different faults produce the same sentence.
7. **A stage is identified by its object.** Pipelines are cached in a `Map` keyed on the stage, so an equal stage built afresh recompiles its shader. The contract is not written down.
8. **Test scaffolding is in production code:** the `swap`, `freeze`, `clear` and `tint` perturbations in `firstLightInput`, the frame-interval statistics in the session, and a fixture imported from `verification/` by relative path.

What is sound and stays: `surface.ts` already acquires and releases the device and canvas in a scope with tagged failures; the interpreters never evaluate imported text as code; the validator's rules are right; and the per-frame `step` and `fill` are imperative for the reason [0006](0006-audio-in-idiomatic-effect.md) gives for the audio render loop.

## Decision

Rework the three packages in six steps. Each can be released alone, and each is finished when the browser tests and the native comparison pass unchanged and the package's mutation score has not fallen.

**Step 1. The preset is a Schema.** One Schema describes a preset: each of the 82 scalar settings with its kind (flag, integer or float), its default and its range; a custom shape and a custom wave as structs, four of each; and the numbered code blocks. Reading a preset file is decoding against it, so the list of accepted names, the defaults and the range checks all come from the one description, and the code reads `preset.decay` where it now reads `v.fdecay ?? 0.98`. The record from name to number goes. The older `MilkPreset` becomes a narrowing of the same Schema, not a second definition. Effect derives a generator of values from a Schema, which is what the property tests in the next step are fed with.

**Step 2. Parsers return diagnostics.** `equation`, `compileEquations`, `parseMilk`, `legacyPreset` and `shaderBody` return a `Result` whose failure is a tagged diagnostic with the offending line, column and text. `importMilk` chooses a format by matching on those, not by catching. Each parser gets property tests: any string yields a preset or a diagnostic and never throws, and a printed preset parses back to itself. The equation language gets a table test per operator, which is what its surviving mutants are.

**Step 3. One description of the uniforms.** A single table names each uniform, its type and which setting of the preset Schema, or which signal, it comes from. The WGSL struct and the code that fills the buffer are both produced from it, so the two cannot disagree.

**Step 4. One error channel.** Everything a session can fail with is a member of one tagged error, and it arrives one way: opening and preparing fail as Effects, and a failure while drawing ends a stream of session events that the caller already reads. `prepare` returns an Effect.

**Step 5. The session in three parts.** Resources (buffers, textures, pipelines) are acquired and released in a scope. A pure function takes the stages and the canvas size and returns the plan for a frame: which targets exist, which pass reads and writes which. An executor walks that plan against the device, and is the only part that stays imperative. The plan is what gets tested; the statistics the browser tests need move behind a debug option.

**Step 6. The validator gives reasons, and stages have keys.** Each rule fails with its own tagged reason. A stage carries an explicit key, and the pipeline cache uses it.

**Throughout: newtypes for quantities, optics for the preset and the plan.**

These packages also pass different quantities as bare `number`s: a frame count, a width in pixels, a uniform's slot, a time in seconds, a count of floats in a buffer. `fill(tick, width, height, uniforms, storage)` takes three of them in a row. Each becomes a newtype (`Tick`, `Pixels`, `Seconds`, `Slot`, `Floats`), as [0006](0006-audio-in-idiomatic-effect.md) does for audio, and for the same reason: the distinction costs nothing at run time, so it can be kept even in `step` and `fill`.

Optics fit two of the steps directly.

- **The preset (step 1).** A preset is a deep struct: scalars, four shapes, four waves, code blocks. A lens per setting is derived from the Schema, a traversal reaches the same setting across all four shapes or waves, and a prism reaches a shape only when it is enabled. Equations that assign to a setting each frame become `modify` through that setting's lens, in place of writing into a record by name.
- **The uniforms (step 3).** The one description of the uniforms is a list of entries, each a name, a WGSL type and an optic into the preset or the frame's signals. Producing the WGSL struct reads the names and types; filling the buffer reads through the optics. The table and the Schema cannot drift apart, because an optic into a setting that does not exist does not compile.
- **The plan (step 5).** The per-frame plan is built by updating a small struct of targets and passes, which is again lenses in place of spreads.

Optics are for building and updating descriptions: the preset, the uniform table, the plan. They are not used inside `step` or `fill`, where an update per frame per field would allocate. There the optics are applied once, when a preset is loaded, to produce the plain function that `fill` then calls.

Both come from the installed `effect` 4.1.6. `Optic` is marked stable. `Newtype` is marked unstable, and its wrap and unwrap are identity casts: the distinction exists only in the type checker and nothing is allocated, which is what allows it inside loops that must not allocate.

`ui-webgpu` needs little: its host is mutable because Effect UI's host interface is. It gains tests for the 13 mutants that survive, and its hand-written checks of a stage and a frame input are replaced by the ones `@mleko/webgpu` exports.

The perturbations move out of `firstLightInput` into the test that uses them, and the fixture import becomes a parameter.

## Alternatives

- **Leave it, since the pixels are verified.** The outside-in tests are good and they are slow, need a GPU, and say that something is wrong without saying what. Every finding above is one of those: a wrong operator, a moved uniform, an unhandled failure.
- **Start with the session, because it is the least idiomatic.** It is the most visible, but it is also the code least likely to be wrong in a way that matters, because the browser tests exercise it constantly. The parsers take input from strangers.
- **Replace the hand-written parsers with a parser library.** It would give positions and error recovery for free. The grammars are small, the interpreters are deliberately closed over a fixed vocabulary, and a dependency that parses untrusted input is a larger thing to trust than 400 lines we can test. Revisit if the shader translator grows.
- **Make `step` and `fill` pure.** Rejected for the reason in [0006](0006-audio-in-idiomatic-effect.md): they run every frame, and allocation there is the thing to avoid.

## Consequences

- Every step changes code the browser tests cover, so those tests and the native comparison are the acceptance test throughout. They need a GPU; none of this can be verified without one.
- Parser diagnostics change the text a user sees when a preset is rejected. The browser tests assert some of those messages and will need the new wording.
- Step 1 changes every place a setting is read. The defaults it gathers must equal the ones written at the use sites today, which the native comparison checks: a wrong default changes pixels.
- The Schema records what we accept, not everything MilkDrop defines. It was checked against one collection of 552 presets; a preset from elsewhere may use a setting it lacks, and will be told so by name.
- Step 3 changes how shaders are assembled. The generated WGSL must be compared, text for text, with what is written today before the hand-written version is removed.
- The packages will import more of Effect, so the repository's lint rules will apply to more of their code. `step`, `fill` and the interpreters' inner loops need the same recorded exemption as the audio render loop.
- `Newtype` is marked unstable in Effect 4.1.6, so its API may change under us. The exposure is an interface declaration per quantity and calls to `Newtype.value` and `Newtype.makeIso`; `Brand` is the fallback.
- Deriving a lens per setting from the Schema ties this code to how Effect relates Schemas and optics (`Schema.toIso` and the `key` and `tag` combinators). If a derived optic proves awkward for a nested or optional setting, a hand-written lens for that setting is acceptable, and is still checked against the Schema's type.
- `bun run mutants` now runs mutant.cafe over every package, so each step can be measured against the table above.

## Follow-ups and review

- Owner: Alan. Step 1 can start when this is accepted. Steps 2 and 3 build on it. None of this depends on [0006](0006-audio-in-idiomatic-effect.md).
- Rename `packages/mleko` to match its package name, `visuals`, and drop "legacy" from the names of the programmable path, which is the main one. Left out of the steps because it touches every import and changes no behaviour.
- Review if a step cannot be finished without changing a browser test's assertion about pixels, as opposed to its assertion about a message.
