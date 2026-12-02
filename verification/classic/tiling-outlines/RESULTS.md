# Smooth shape outlines in *tiling the tube*

| Field | Finding |
| --- | --- |
| Result | complete |
| Claim | Measuring distance from the pixel center to the original outline segment corrects all six implicated source texels. All four remaining frame-60 outliers move inside the 16-level tolerance. |
| Evidence | Native and WebGPU produced identical RGB in all 1,080 fixed-alpha fill controls across six backgrounds and three source colors. Changing only outline coverage restored native RGB at the six source texels. An independent run with the production shader and no readback or texture substitution confirmed the four final pixels. [Controlled draws](MATRIX.md) · [Ordinary RGB and histogram](frame-60.json) |
| Remaining uncertainty | Two of the four final pixels still differ by one and two channel levels. Seven of 108 controlled edge samples differ by one level. Rotated and overlapping lines retain larger localized errors. Measurements apply to Apple M4 Pro, 640 × 400, the fixed 60 Hz clock and the pinned audio fixture. |
| Next | Trace frame 39, which has the largest count of over-threshold pixels in the original’s 120-frame replay. [Complete sequence](sequence.json) |

## Coverage and blending

The original uses a 70% red outline. We replayed its positions from frames 52, 57 and 58 over six known backgrounds with three source colors. Each fixture also rendered unantialiased constant-alpha fills over the same destination colors. Native OpenGL and Widmo’s WebGPU blending returned identical RGB on all 1,080 fill samples. For the original foreground and backgrounds, supplying the geometric line coverage as the fill alpha reproduced the native outline RGB at every implicated texel. The earlier Widmo outline missed each red value by one. [Fixtures and all measured controls](MATRIX.md)

The earlier shader interpolated the two sides of the triangles used to draw the line to estimate coverage. The GPU’s triangle rasterization can move that interpolated value across a color-rounding boundary. The corrected shader carries the original segment origin and normal into the fragment as flat values and evaluates perpendicular distance at the framebuffer pixel center. The existing blend factors consume the resulting alpha. The six source texels now read red **52** on frame 52, **88** on frame 57 and **132** on frame 58, matching projectM on their measured backgrounds. [Production shader](../../../packages/widmo/src/legacy-gpu.ts) · [Regression preset](../../fixtures/shape-outline-coverage.milk)

The native floating-point probe repeated the original line draw with blending disabled. Its alpha distinguished sublevel differences that collapse to the same 8-bit value over black. The wider color matrix went from 30 to seven unequal edge RGB triples. Twenty-seven previous misses became exact and four previous matches moved one level away. For rotated thin and four-copy thick shapes, all ten checkpoints stayed inside tolerance. At frame 60 in the thin holdout, pixels over 16 moved from 3,544 to 3,549. [Pre-blend coverage](NATIVE.md) · [Rotated holdout](rotated-holdout.json)

## Ordinary frame 60

Applying the coverage change only on frame 52 corrected the first pair below to within two levels. Isolated changes on frames 57 and 58 corrected their respective pixels. Applying it on all three onset frames, or running the ordinary corrected renderer throughout, left zero frame-60 pixels over 16. The RGB table uses the ordinary production run. [Frame-local interventions and rejected alternatives](browser-observations.json)

| Output pixel (x, y) | projectM RGB | Widmo before | Widmo after | Largest channel error before → after |
| --- | --- | --- | --- | ---: |
| (342, 176) | 38, 59, 60 | 55, 76, 76 | 39, 59, 60 | 17 → 1 |
| (343, 177) | 35, 56, 56 | 55, 76, 76 | 35, 56, 56 | 20 → 0 |
| (344, 180) | 50, 68, 69 | 71, 89, 89 | 52, 70, 70 | 21 → 2 |
| (346, 183) | 80, 98, 98 | 60, 78, 78 | 80, 98, 98 | 20 → 0 |

Across the entire frame, 255,741 of 256,000 pixels matched projectM in every RGB channel. The largest remaining channel error was 10. Mean absolute RGB error fell from 0.001659 to 0.001118 levels. The two pixels repaired by the preceding warp mesh correction remained exact. [Corrected image](widmo-60.png) · [Native image](../shader-polar/tiling-native-60.png) · [All four points and complete error histogram](frame-60.json)

All 120 ordinary frames continued to pass the four collection criteria. At frames 1, 30, 60, 90 and 120 the counts of pixels over 16 changed from 0, 5, 4, 6 and 44 to 0, 5, 0, 6 and 41. Frame 39 had 141 such pixels and mean absolute RGB error 0.037238 levels. [Per-frame measurements](sequence.json)

## Collection replay

All 552 pinned source digests and import outcomes agreed with the previous ledger. We compared the complete render plans of all 311 playable originals and their GPU input buffers at every tick through frame 120. The outline shader changed in 137 plans. The other 174 plans and their input buffers were identical. Fixed-function blend state and stage input buffers were identical throughout the collection. [Affected originals and stage indices](impact.json)

All 137 affected originals ran against fresh projectM images at frames 1, 30, 60, 90 and 120. Of those 685 checkpoints, 344 stayed inside tolerance and 341 stayed outside. Numeric measurements changed for 38 originals. All 40 previous five-checkpoint matches and 97 previous divergences in this group retained their classification. The full ledger remains at **163 matched, 148 visually divergent and 241 import errors**. The native runner emitted 29 texture-unit warnings across the affected batch. All 685 image measurements completed. [Latest ledger](corpus.json) · [Transition audit](transition-controls.json)

On the integrated checkout, strict TypeScript, lint, formatting, dead-code checks, 385 unit tests, the production build and all 44 standard hardware browser tests passed. The independent 120-frame browser comparison passed with identical metrics on both tested checkouts. All completed suites recorded zero skipped tests. The dead-code configuration now registers the two command-line diagnostics from the preceding mesh investigation and recognizes the standalone browser experiment specs. [Regression test](../../../apps/playground/browser/programmable.spec.ts) · [Verification entry points](../../../.fallowrc.json)

## Reproduction

Use the [pinned native projectM build and collection](../RESULTS.md#reproduce-the-collection-run-on-macos). The [color/background matrix](MATRIX.md), [native floating-point readback](NATIVE.md) and [browser controls](BROWSER.md) describe the stage experiments. For ordinary playback use the [120-frame capture and browser comparison](../tiling-the-tube/RESULTS.md#reproduction). The regression case compares all six source RGB triples from the authored fixture and fails on the preceding renderer.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'blends moving shape outlines'
```

For a complete requalification, use the full batch with a fresh output directory. The command verifies all 552 hashes, renders every playable original and records expected divergences with a nonzero exit status. The retained [affected cohort](impact.json) identifies the 137 measurements refreshed in this ledger.

```sh
python3 verification/native/batch.py "$work/presets" "$native" "$work/outline-full" \
  --baseline verification/classic/tiling-six-pixels/corpus.json --full
```
