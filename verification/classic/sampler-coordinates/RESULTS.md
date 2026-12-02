# Wide coordinates in two-dimensional samplers

Both Goody originals now load and render in hardware Chrome. Both differ from native projectM. The test advances each renderer for 120 frames at 640 × 400 using the standard synthetic audio input and existing RGB and foreground thresholds on an Apple M4 Pro.

| Preset | Frames within tolerance | First failure | What crossed the threshold |
| --- | ---: | ---: | --- |
| Goody – Acid Angel – Fallen Angel | 10 / 120 | 4 | Foreground precision was 0.545 with 11 active Widmo pixels and 6 native pixels. At frame 30, 17.07% of the image differed by over 16 levels. |
| Goody – Vertigo – revisited | 5 / 120 | 6 | 3.47% of pixels differed by over 16 levels, exceeding the 3% limit. By frame 120 this reached 76.45%. |

Compare Acid Angel at frame 30 in [Widmo](acid-angel-widmo-30.png) and [native projectM](acid-angel-native-30.png).

Native projectM 4.1.3 emitted a macOS OpenGL warning about an unloadable texture on unit 1 during Vertigo capture. The warning leaves the native reference for that texture uncertain. [Per-frame measurements and original hashes](sequences.json)

## Coordinate control

The [fixture](../../fixtures/sampler-coordinates.milk) writes a spatial gradient in the warp stage. Its composite stage samples at a three-component coordinate with a constant third lane and assigns the RGB result to a two-component local. In independent native captures, replacing `GetPixel(p)` with `GetPixel(p.xy).xy` produced identical RGB bytes at frames 1, 30, 60, 90 and 120. Replacing it with `GetPixel(p.xz).xy` increased the mean absolute difference to 32.95 levels at each checkpoint. Before the change Chrome rejected the implicit coordinate. With the change its mean absolute difference from native was 0.1724 levels, and foreground precision and recall were both 1 at all five checkpoints. [Browser control measurements](control.json)

## Collection accounting

All 552 original file hashes were checked. A before-and-after comparison of serialized importer outputs and rejection messages differed only on these two files. The [updated collection ledger](corpus.json) incorporates their fresh measurements and carries forward the other 550 outcomes from the [previous full collection comparison](../shader-conversions/RESULTS.md). The totals are 101 checkpoint matches, 81 visual differences, zero GPU preparation errors and 370 import errors.

## Reproduce

Follow the [collection setup](../RESULTS.md#reproduce-the-collection-run-on-macos) to build the native reference and retrieve the pinned preset bytes. The normal hardware browser suite includes the coordinate control. For the complete original sequences, run from the repository root:

```sh
export WIDMO_TEXTURE_DIR="$PWD/packages/widmo/assets" WIDMO_ALL_FRAMES=1 WIDMO_RGB_MASK=1
bun verification/native/corpus.ts "$native" \
  "$work/presets/Milkdrop-Original/Goody - Acid Angel - Fallen Angel.milk" \
  "$work/presets/Milkdrop-Original/Goody - Vertigo - revisited.milk"
```

The sequence assertions report failures for both originals and retain the measured differences. The first informative stage comparison for Acid Angel would capture the feedback texture before its nonlinear composite at frame 30, where both engines have substantial visible output.
