# Warp and composite frame randomness

On the pinned macOS projectM 4.1.3 reference each shader constructor draws four preset values plus 180 matrix values. Each frame bind consumes four uniform components and 24 further matrix values. In the two-stage control, the first warp starts at zero-based draw 368, the first composite at 396 and the second warp at 424. One programmable stage starts at draw 184. Omitting the composite version in a version-201 preset enables a default programmable composite; explicitly setting it to zero selects the fixed-function path.

## Independent comparisons

The first native probe seeded process-wide `rand` to 1. Extra draws occurred between frames at some readbacks. The qualification build gives the existing native shader draw function its own Darwin `rand_r` state seeded to 1. It records the four values actually passed to OpenGL after the native constructor and matrix draws. The production renderer computes its own sequence. The full workspace tests hash all 120 frames for paired shaders, composite-only, warp with explicitly disabled composite, and warp with implicit default composite.

For each of five newly accepted originals, Mleko's CPU frame input produced the same eight float32 components as the native warp and composite uploads on every frame. Across **1,200 four-component vectors** there were zero differences. The trace compares input values even when a later browser shader type error prevents GPU submission. [Original hashes and trace measurements](original-traces.json)

The dedicated preset shows warp RGB on the left and reversed composite channels on the right. Hardware Chrome checked both colours against native trace values at every frame for 120 frames, allowing one channel level for framebuffer quantisation. The five 640 × 400 full-image checkpoints had zero mean RGB error. [Control preset](../../fixtures/rand-frame.milk) · [Actual native uploads](warp-composite.txt)

## Original presets

All 37 originals with a previous first error on `rand_frame` advanced. Five now import. Of the other 32, eight next stop on `lum`, six on shader-body grammar, and four on `treb_att`. The importer record contains the remaining diagnoses.

*Flexi - meta4free* also required HLSL prefix plus in composite expressions. It rendered on hardware WebGPU. Its first frame agreed, but by frame 30 its mean RGB error was 7.84 levels and 12.64% of pixels exceeded 16 levels against the 3% limit. [Mleko frame 30](meta4free-mleko-30.png) · [Native frame 30](meta4free-native-30.png)

Two Geiss presets reached vector-to-scalar compound assignment errors. *pogo-cubes on tokamak matter* and *Pineal Massage* reached mixed scalar/vector `lerp` overload errors. These are four GPU preparation failures.

All 552 file hashes were checked and all 182 accepted originals were submitted to a fresh hardware Chrome comparison. The newly admitted originals and Dragon Science used fresh native captures. The other 176 used retained native captures of the same file hashes. All 98 previous checkpoint matches passed again. The collection now has **98 matched, 76 visually different, eight GPU preparation failures and 370 import errors**. [Per-file results](corpus.json)

All 13 workspace tasks passed, including 266 unit tests and 21 hardware browser tests. A host property test exposed an invalid assumption that reapplying an identical key sequence must trigger another commit. The corrected assertion checks resulting GPU mesh identity and order, including the no-op case.

## Reproduction

Build the native comparator from this revision. Set `MLEKO_RAND_TRACE` to a different output file for each native invocation to capture frame index, stage, and four components. Run the normal GPU suite for the retained image and every-frame colour controls. For a new collection comparison with independent captures, use the [collection instructions](../RESULTS.md#reproduce-the-collection-run-on-macos) and run:

```sh
python3 verification/native/batch.py "$work/presets" "$native" "$work/rand-frame" \
  --baseline verification/classic/noise-lq/corpus.json --full
```
