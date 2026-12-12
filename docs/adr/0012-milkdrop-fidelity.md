# MilkDrop fidelity, compatibility profiles and renderer evolution

Accepted 11 December 2026 for Widmo and Mleko. Extends [programmable MilkDrop scenes](0003-programmable-milk.md) and [GPU package ownership](0007-gpu-packages-rework.md).

## Context

The [originals ledger](../../verification/classic/phat-held-sum/corpus.json) records five passing checkpoints for each of 552 presets against projectM 4.1.3. Eleven comparisons use [joined equation lines](../../verification/classic/split-names/RESULTS.md) on the native side. Matching this baseline also reproduced behaviours that upstream subsequently corrected. Programmable shaders received one hundredth of the band level visible to equations. Fixed warp limited a typical authored decay of 0.98 to 0.9375, so a feedback trail faded too quickly.

A single new baseline would lose our ability to distinguish those deliberate changes from regressions in the rest of the renderer. The two releases also differ in other aspects of rendering. [Shader change](https://github.com/projectM-visualizer/projectm/releases/tag/v4.1.5) · [Decay change](https://github.com/projectM-visualizer/projectm/releases/tag/v4.1.6) · [Pinned comparator release](https://github.com/projectM-visualizer/projectm/releases/tag/v4.1.8)

## Decision

Widmo owns a per-scene MilkDrop profile. The ordinary Player, both DJ decks and every Rack layer default to `authentic`. The offline reference profile `projectm-4.1.3` preserves the historical shader divisor and the exact existing decay rule, including its threshold at 0.9999. Both paths share one importer, equation interpreter, shader translator and WebGPU graph. The profile determines how Widmo supplies audio levels, decay, warp coordinates, waveform projection, custom sample selection, shape outline thickness and the source of the blur pyramid.

- Both programmable stages receive the immediate and attenuated bass, mid and treble values in the same units as the equations. The audio package owns the analyser and the output tap. Shader scaling belongs at the point where Widmo writes those six values.
- First Light uses the preset's stereo decay. The general renderer evaluates decay every frame before limiting the fixed warp gain to 1.0. EEL can still read and assign values above one. An authored warp controls its own colour and feedback.

### Warp coordinates

Authentic uses the [4.1.8 warp vertex convention](https://github.com/projectM-visualizer/projectm/blob/v4.1.8/src/libprojectM/MilkdropPreset/Shaders/PresetWarpVertexShaderGlsl330.vert). A neutral warp samples the same texel each frame. Both transformed `uv` and original `uv_orig` omit the historical half texel. First Light uses the same rule in its stereo pass. Motion vectors read the transformed coordinates. The composite mesh retains its separate half texel in both profiles.

For [per-pixel equations](https://github.com/projectM-visualizer/projectm/blob/v4.1.8/src/libprojectM/MilkdropPreset/PerPixelMesh.cpp), Authentic maps the mesh row to `0.5 + y * 0.5 * aspectY` in float32 and negates the stored mesh angle. The 4.1.3 profile uses `0.5 - y * 0.5 * aspectY`, the original angle and the half texel in both warp coordinates. Both profiles keep the shader angle, horizontal coordinate and radius unchanged. This distinction matters on the negative x axis, where the shader sees positive π and Authentic equations see negative π.

### Waveform projection

Authentic follows [4.1.8's built-in wave projection](https://github.com/projectM-visualizer/projectm/blob/v4.1.8/src/libprojectM/MilkdropPreset/Waveform.cpp#L58) in both the general renderer and First Light. Project the waveform after smoothing and adding the offsets for thick strokes, before snapping dots to pixel cells. Preserve the original coordinates for derivative momentum. The line pass still uses reversed framebuffer rows for rasterisation ties. Custom waves, shapes, feedback and composite retain their own coordinates.

[Single-line mode](https://github.com/projectM-visualizer/projectm/blob/v4.1.8/src/libprojectM/MilkdropPreset/Waveforms/Line.cpp) now shares the double line's angle of `1.57 * wave_mystery`. Circle, spiral and derivative modes wrap the [parameter](https://github.com/projectM-visualizer/projectm/blob/v4.1.8/src/libprojectM/MilkdropPreset/Waveforms/WaveformMath.cpp) only outside the inclusive range −1 to 1. Replay preserves the old projection, additive angle and float32 rounding.

The Player's historical `?probe&clock=manual` URL requests the reference profile. Add `&profile=authentic` to measure the shipping rules with the same timing controls. The normal player uses Authentic even with manual stepping. Reference selection serves the measurement harness. A musician can load a preset without a version choice.

### Custom waveform samples

Authentic follows [4.1.8 custom waves](https://github.com/projectM-visualizer/projectm/blob/v4.1.8/src/libprojectM/MilkdropPreset/CustomWaveform.cpp#L94). Per-frame equations can set the output count up to 512. Fewer than two points skip drawing. Both channels start at zero. PCM uses consecutive samples up to 480 and expands longer requests over those 480 inputs. Spectrum mode trims separation from the upper bins, clamped to zero through count minus one. Both paths truncate the float32 source position before smoothing. Animated draws reserve the maximum equation budget and point storage once. The historical profile retains centred PCM, separated channels, reduced counts and integer spectrum strides.

### Shape outlines

Authentic follows the [4.1.8 shape reader](https://github.com/projectM-visualizer/projectm/blob/v4.1.8/src/libprojectM/MilkdropPreset/CustomShape.cpp#L83). Only the first exact `shapecode_N_thickOutline` key supplies the integer flag. A positive value selects four offset strokes. A missing flag selects one. Each stroke uses the shape's existing additive or source-over blend. Historical replay retains Widmo's case folding for this field. This decision leaves other preset keys and EEL identifiers unchanged.

### Blur source

[projectM 4.1.8](https://github.com/projectM-visualizer/projectm/blob/v4.1.8/src/libprojectM/MilkdropPreset/MilkdropPreset.cpp#L123-L128) builds blur from the previous framebuffer after the motion vectors have been drawn. Authentic selects that existing texture for the first horizontal pass. The current composite reads the resulting pyramid and the next warp can sample it. The historical 4.1.3 profile continues to blur the freshly warped image. This changes the source binding without adding a frame copy, another texture or a delay to audio or presentation.

### First-frame overlays and arithmetic

Authentic ignores line and block comments when searching for blur declarations. A commented-out blur call must leave the first frame's overlays visible. Replay searches the original text.

The [4.1.8 evaluator](https://github.com/projectM-visualizer/projectm/tree/v4.1.8/vendor/projectm-eval) distinguishes digit-only integers from decimal and exponent literals. For the pinned macOS comparator, digit-only literals enter as signed 32-bit integers. EEL remainder truncates the evaluated operands to signed 64-bit integers in the double-precision build. Replay retains the old numeric literal handling and signed 32-bit remainder.

In [programmable shaders](https://github.com/projectM-visualizer/projectm/tree/v4.1.8/vendor/hlslparser), Authentic groups `%` with multiplication and division. Integer variables retain integer remainder. Floating operands follow GLSL `mod(x,y)`, equivalent to `x - y * floor(x/y)`. The historical shader parser groups sums first and converts scalar operands to integers. The [first-frame comparison](../../verification/first-frame-4.1.8/RESULTS.md) tests the two languages independently.

### Equation and shader feedback

Authentic evaluates single `&` as signed 64-bit bitwise AND after arithmetic. Replay treats it as integer remainder at the same precedence as `%`. Authentic uses a strict magnitude threshold of 0.00001 for `equal`, `bnot` and division by a near-zero denominator. Replay uses the double-precision 4.1.3 threshold of 1e-300.

For equations, Authentic takes the square root of the absolute input. Nonpositive logarithms and inverse sine or cosine outside the real domain return zero. Powers return zero for NaN results and for near-zero bases with negative exponents. Replay retains the historical domain errors. In shader code, 4.1.8 preserves the signed base of `pow(x, 1)` for a literal exponent of one. A variable exponent retains the absolute-base rule even when its current value is one.

The [frame-30 comparison](../../verification/frame-30-4.1.8/RESULTS.md) separates equation and shader changes, checks every tick through 120 for the 12 original failures and retains the five-checkpoint corpus gate.

### Feedback precision

Authentic computes spiral radius, angle and projection in float32 steps. The single line clips each endpoint against the other in native order and rounds the sample step before projecting each vertex. A one-pixel shift can become visible many frames later when a shader repeatedly samples the previous image.

For a component increment by two varying scalar products, Authentic rounds the first contribution with the destination before applying the second. RGB sums with a literal gain retain the third-lane fused operation before subtraction. A stored RGB difference with a broadcast scalar can receive a fused product across all three lanes. These are translation rules for the [measured shader expressions](../../verification/frame-60-4.1.8/RESULTS.md), independent of the preset filename. Replay preserves the earlier grouping.

## Evidence rules

Keep [4.1.3](../../verification/native/build.sh) and [4.1.8](../../verification/native/build-4.1.8.sh) as independently checksum-pinned offline comparators. Both use the same instrumented clock, controlled inputs and OpenGL capture client. The executable reports the version of the library it actually loads. The capture manifest, browser report and resulting ledger carry that version. Historical manifests and reports without a version describe 4.1.3. Rebuild older executables before fresh capture.

Store new evidence separately. Compare matched inputs at the same dimensions and ticks. A partial replay may carry checkpoints forward only within a single reference version. A complete replay can establish a new versioned baseline. Qualify a change first with an isolated probe, then retain disagreements on real presets alongside successes. A successful targeted comparison supports that specific behaviour. A broader compatibility claim needs a separate corpus run.

## Alternatives and costs

Keeping 4.1.3 as the playback target would preserve known weak shader response and short trails. Replacing it outright would mix unrelated version differences into the historic comparisons. Forking the renderer would duplicate the pipeline and increase the number of paths every GPU fix must cover. Maintaining both profiles requires testing each one and carrying provenance through the comparator.

Stronger shader signals and longer-lived feedback can change the appearance of existing sets. [Paired measurements](../../verification/projectm-4.1.8/RESULTS.md) include Mleko, Afterglow, First Light and a split-name original. The [coordinate comparison](../../verification/warp-4.1.8/RESULTS.md) measures feedback drift and separates the per-pixel and shader conventions. The [waveform comparison](../../verification/waveform-4.1.8/RESULTS.md) covers the nine supported built-in modes. The [outline comparison](../../verification/outline-4.1.8/RESULTS.md) covers overlapping shapes and both blend modes. The [sampling comparison](../../verification/sampling-4.1.8/RESULTS.md) covers PCM, spectrum and animated counts. The [blur and collection comparison](../../verification/blur-4.1.8/RESULTS.md) checks the source frame and replays every original against 4.1.8. Any future enhanced rendering will need its own opt-in behaviour and evidence.
