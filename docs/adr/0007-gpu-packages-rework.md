# Rework the GPU packages: typed diagnostics, one error channel, one uniform layout

Proposed, 2026-12-01. Not yet accepted. Companion to [0006](0006-audio-in-idiomatic-effect.md), which does the same for audio.

## Context

Three packages draw the visualiser: `@widmo/webgpu` (a device, a canvas and a graph of render passes), `@widmo/ui-webgpu` (an Effect UI host that turns a view into those passes) and `@widmo/visuals` in `packages/widmo` (MilkDrop presets parsed and turned into passes and per-frame inputs). They are verified from the outside: 12 browser tests drive real WebGPU, and a native projectM build is the reference for what the pixels should be ([0001](0001-first-light.md), [0003](0003-programmable-milk.md)).

From the inside they are thinly tested. mutant.cafe was run over each on 1 December 2026. It breaks one function at a time in a way that still type-checks and reports whether any unit test notices.

| Package | Mutants | Caught | Missed | No test reaches it | Unit tests |
| --- | --- | --- | --- | --- | --- |
| `@widmo/audio` (for comparison) | 56 | 54 | 0 | 2 | 32 |
| `@opsydyn/effect-knobs` (for comparison) | 597 | about 561 | about 36 | 0 | 176 |
| `@widmo/webgpu` | 30 | 4 | 0 | 24 | 4 |
| `@widmo/ui-webgpu` | 23 | 8 | 13 | 0 | 2 |
| `@widmo/visuals` | 129 | 43 | 71 | 15 | 12 |

The low counts for the GPU packages understate the gap. mutant.cafe mutates named functions, and it left 36 sites in `@widmo/webgpu` and 63 in `@widmo/visuals` alone because the code is long closures with nothing to name. `graph-session.ts` is one 339-line function; the tool found 12 mutants in it and no unit test reaches any of them.

Reading the code gives the reasons. In order of how much they matter:

1. **Preset parsing takes untrusted files and is the least tested.** `eel.ts` (the equation language) has 25 surviving mutants: swapping `above` for `below`, or changing what `equal` and `sqr` return, goes unnoticed. `milk.ts` has 12. The parsers throw about 60 plain `Error`s with a message and usually no line or position, and `importMilk` chooses a format with a regex, a `try`/`catch` and two more regexes. Nothing checks that arbitrary input produces a diagnostic and not a crash.
2. **The uniform layout is written twice and agreed by convention.** `firstLightInput` fills `u[0]` to `u[25]` by number, and the WGSL reads the same slots by position. All 15 mutants in that file are unreached by unit tests. A slot moved on one side is silent until a pixel comparison fails, and that comparison says nothing about which slot.
3. **A session reports failure three ways.** As an Effect failure when opening, through a `Deferred` that `try`/`catch` blocks complete while drawing, and as a rejected promise with a plain `Error` from `prepare`. A caller must handle all three and they carry different information.
4. **`graph-session.ts` does four jobs in one closure:** it owns GPU resources, schedules frames, caches pipelines, and keeps statistics for the browser tests. About twenty mutable variables are shared between them, and the frame loop is stopped by a flag, not by a scope.
5. **The graph validator names the stage but not the rule.** Six different faults produce the same sentence.
6. **A stage is identified by its object.** Pipelines are cached in a `Map` keyed on the stage, so an equal stage built afresh recompiles its shader. The contract is not written down.
7. **Test scaffolding is in production code:** the `swap`, `freeze`, `clear` and `tint` perturbations in `firstLightInput`, the frame-interval statistics in the session, and a fixture imported from `verification/` by relative path.

What is sound and stays: `surface.ts` already acquires and releases the device and canvas in a scope with tagged failures; the interpreters never evaluate imported text as code; the validator's rules are right; and the per-frame `step` and `fill` are imperative for the reason [0006](0006-audio-in-idiomatic-effect.md) gives for the audio render loop.

## Decision

Rework the three packages in five steps. Each can be released alone, and each is finished when the browser tests and the native comparison pass unchanged and the package's mutation score has not fallen.

**Step 1. Parsers return diagnostics.** `equation`, `compileEquations`, `parseMilk`, `legacyPreset` and `shaderBody` return a `Result` whose failure is a tagged diagnostic with the offending line, column and text. `importMilk` chooses a format by matching on those, not by catching. Each parser gets property tests: any string yields a preset or a diagnostic and never throws, and a printed preset parses back to itself. The equation language gets a table test per operator, which is what its surviving mutants are.

**Step 2. One description of the uniforms.** A single table names each uniform, its type and where it comes from. The WGSL struct and the code that fills the buffer are both produced from it, so the two cannot disagree.

**Step 3. One error channel.** Everything a session can fail with is a member of one tagged error, and it arrives one way: opening and preparing fail as Effects, and a failure while drawing ends a stream of session events that the caller already reads. `prepare` returns an Effect.

**Step 4. The session in three parts.** Resources (buffers, textures, pipelines) are acquired and released in a scope. A pure function takes the stages and the canvas size and returns the plan for a frame: which targets exist, which pass reads and writes which. An executor walks that plan against the device, and is the only part that stays imperative. The plan is what gets tested; the statistics the browser tests need move behind a debug option.

**Step 5. The validator gives reasons, and stages have keys.** Each rule fails with its own tagged reason. A stage carries an explicit key, and the pipeline cache uses it.

`ui-webgpu` needs little: its host is mutable because Effect UI's host interface is. It gains tests for the 13 mutants that survive, and its hand-written checks of a stage and a frame input are replaced by the ones `@widmo/webgpu` exports.

The perturbations move out of `firstLightInput` into the test that uses them, and the fixture import becomes a parameter.

## Alternatives

- **Leave it, since the pixels are verified.** The outside-in tests are good and they are slow, need a GPU, and say that something is wrong without saying what. Every finding above is one of those: a wrong operator, a moved uniform, an unhandled failure.
- **Start with the session, because it is the least idiomatic.** It is the most visible, but it is also the code least likely to be wrong in a way that matters, because the browser tests exercise it constantly. The parsers take input from strangers.
- **Replace the hand-written parsers with a parser library.** It would give positions and error recovery for free. The grammars are small, the interpreters are deliberately closed over a fixed vocabulary, and a dependency that parses untrusted input is a larger thing to trust than 400 lines we can test. Revisit if the shader translator grows.
- **Make `step` and `fill` pure.** Rejected for the reason in [0006](0006-audio-in-idiomatic-effect.md): they run every frame, and allocation there is the thing to avoid.

## Consequences

- Every step changes code the browser tests cover, so those tests and the native comparison are the acceptance test throughout. They need a GPU; none of this can be verified without one.
- Parser diagnostics change the text a user sees when a preset is rejected. The browser tests assert some of those messages and will need the new wording.
- Step 2 changes how shaders are assembled. The generated WGSL must be compared, text for text, with what is written today before the hand-written version is removed.
- The packages will import more of Effect, so the repository's lint rules will apply to more of their code. `step`, `fill` and the interpreters' inner loops need the same recorded exemption as the audio render loop.
- `bun run mutants` now runs mutant.cafe over every package, so each step can be measured against the table above.

## Follow-ups and review

- Owner: Alan. Step 1 can start when this is accepted, and does not depend on [0006](0006-audio-in-idiomatic-effect.md).
- Rename `packages/widmo` to match its package name, `visuals`, and drop "legacy" from the names of the programmable path, which is the main one. Left out of the steps because it touches every import and changes no behaviour.
- Review if a step cannot be finished without changing a browser test's assertion about pixels, as opposed to its assertion about a message.
