# MilkDrop fidelity, compatibility profiles and renderer evolution

Accepted 11 December 2026 for Widmo and Mleko. Extends [programmable MilkDrop scenes](0003-programmable-milk.md) and [GPU package ownership](0007-gpu-packages-rework.md).

## Context

The [originals ledger](../../verification/classic/phat-held-sum/corpus.json) records five passing checkpoints for each of 552 presets against projectM 4.1.3. Eleven comparisons use [joined equation lines](../../verification/classic/split-names/RESULTS.md) on the native side. Matching this baseline also reproduced two behaviours that upstream subsequently corrected. Programmable shaders received one hundredth of the band level visible to equations. Fixed warp limited a typical authored decay of 0.98 to 0.9375, so a feedback trail faded too quickly.

A single new baseline would lose our ability to distinguish those deliberate changes from regressions in the rest of the renderer. The two releases also differ in other aspects of rendering. [Shader change](https://github.com/projectM-visualizer/projectm/releases/tag/v4.1.5) · [Decay change](https://github.com/projectM-visualizer/projectm/releases/tag/v4.1.6) · [Pinned comparator release](https://github.com/projectM-visualizer/projectm/releases/tag/v4.1.8)

## Decision

Widmo owns a per-scene MilkDrop profile. The ordinary Player, both DJ decks and every Rack layer default to `authentic`. The offline reference profile `projectm-4.1.3` preserves the historical shader divisor and the exact existing decay rule, including its threshold at 0.9999. Both paths share one importer, equation interpreter, shader translator and WebGPU graph. The profile selects two values as the renderer fills its frame buffers.

- Both programmable stages receive the immediate and attenuated bass, mid and treble values in the same units as the equations. The audio package owns the analyser and the output tap. Shader scaling belongs at the point where Widmo writes those six values.
- First Light uses the preset's stereo decay. The general renderer evaluates decay every frame before limiting the fixed warp gain to 1.0. EEL can still read and assign values above one. An authored warp controls its own colour and feedback.

The Player's historical `?probe&clock=manual` URL requests the reference profile. Add `&profile=authentic` to measure the shipping rules with the same timing controls. The normal player uses Authentic even with manual stepping. Reference selection serves the measurement harness. A musician can load a preset without a version choice.

## Evidence rules

Keep [4.1.3](../../verification/native/build.sh) and [4.1.8](../../verification/native/build-4.1.8.sh) as independently checksum-pinned offline comparators. Both use the same instrumented clock, controlled inputs and OpenGL capture client. The executable reports the version of the library it actually loads. The capture manifest, browser report and resulting ledger carry that version. Historical manifests and reports without a version describe 4.1.3. Rebuild older executables before fresh capture.

Store new evidence separately. Compare matched inputs at the same dimensions and ticks. A partial replay may carry checkpoints forward only within a single reference version. A complete replay can establish a new versioned baseline. Qualify a change first with an isolated probe, then retain disagreements on real presets alongside successes. A successful targeted comparison supports that specific behaviour. A broader compatibility claim needs a separate corpus run.

## Alternatives and costs

Keeping 4.1.3 as the playback target would preserve known weak shader response and short trails. Replacing it outright would mix unrelated version differences into the historic comparisons. Forking the renderer would duplicate the pipeline and increase the number of paths every GPU fix must cover. Two small profile decisions instead require testing both modes and carrying provenance through the comparator.

Stronger shader signals and longer-lived feedback can change the appearance of existing sets. [Paired measurements](../../verification/projectm-4.1.8/RESULTS.md) include Mleko, Afterglow, First Light and a split-name original. These results leave coordinate, waveform and blur differences open for independent probes. Any future enhanced rendering will need its own opt-in behaviour and evidence.
