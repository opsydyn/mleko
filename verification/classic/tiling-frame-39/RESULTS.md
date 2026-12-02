# Frame 39 of *martin – tiling the tube*

On Apple M4 Pro at 640 × 400, the original preset went from **141 pixels over tolerance to zero** at frame 39. Peak channel error fell from **109 to 13** and mean absolute RGB error from **0.037238 to 0.000380** levels out of 255. Seventy-eight pixels still differ by at least one level. Both runs used the ordinary standalone player, the same 48 kHz synthetic signal and native projectM 4.1.3. [Native frame](native-39.png) · [Previous Widmo frame](before-39.png) · [Corrected Widmo frame](widmo-39.png) · [Pixels and error histograms](frame-39.json)

## From screen pixels to their first differing draw

The eight visible clusters sampled 23 distinct red texels that already differed immediately after the frame-39 warp. Every later overlay preserved those 23 red values. Reconstructing the composite from its measured UVs, gradients and blur samples predicted both engines’ RGB to within one channel level at all 141 screen positions. Replacing only incoming feedback restored them all. Replacing only incoming blur restored none. [Composite footprints for every outlier](composite-footprints.json) · [Cluster boundaries](clusters.json)

Thirty-eight independent runs replaced one earlier frame of history apiece. At three onsets, we supplied identical native incoming textures, compared the warp and each subsequent draw, and then replayed ordinary history with just one red byte replaced. Coordinates below start at the top left. [Per-draw and single-byte interventions](BROWSER.md)

| Earliest causal draw | Warp texel | Previous Widmo red | projectM and corrected Widmo red | Original frame-39 positions explained |
| --- | --- | ---: | ---: | ---: |
| Frame 19 warp | (583, 156) | 175 | 176 | 3 |
| Frame 23 warp | (74, 156) | 23 | 22 | 137 |
| Frame 33 warp | (56, 201) | 20 | 19 | 1 |

At the frame-19 texel, all three horizontal vertex UVs already agreed. The original browser interpolated X to 0.9084464908. ProjectM produced 0.9084465504. Substituting just native interpolated X crossed the filter boundary and restored red 176. The native source neighborhood contained red values 0, 255, 0 and 170. Independently replaying the three source neighborhoods at fixed sampling coordinates gave identical filtered red and stored red in all 192 sampling-phase combinations. [Native transform and fragment measurements](NATIVE.md) · [Independent sampler control](sampler-results.json)

## Correction and playback

The warp now uses projectM’s raster orientation. A full-screen pass copies each RGBA8 texel from the opposite row into feedback history before blur and overlays. The CPU applies the measured float32 mesh-transform rounding. On the matched inputs, Widmo now reproduces the native interpolated mesh UV, final sampling UV and stored red at all three traced draws. An authored fixture exercises all three via the normal importer. The intermediate texture costs 8,294,400 bytes at 1920 × 1080, before driver overhead. Frame timing at that resolution was outside this measurement. [Architecture decision](../../../docs/adr/0003-programmable-milk.md) · [Regression fixture](../../fixtures/warp-filter-boundaries.milk) · [Exact browser readbacks](fragment-observations.json)

All 120 frames passed the existing image criteria before and after the correction. The number of frames with zero over-threshold pixels increased from 10 to 39. Across the sequence, 969 over-threshold pixel observations fell to 510. Frame 120 now has the most remaining outliers. [All frame measurements](sequence.json)

| Frame | Previous pixels over 16 | Corrected pixels over 16 |
| ---: | ---: | ---: |
| 1 | 0 | 0 |
| 30 | 5 | 0 |
| 39 | 141 | 0 |
| 60 | 0 | 0 |
| 69 | 1 | 0 |
| 90 | 6 | 1 |
| 120 | 41 | 92 |

A first-corner interpolation experiment cleared the original frame-39 positions but introduced a new outlier and 17 outliers at frame 60. It also moved *Flexi – mindblob 2.0* outside the collection threshold at frames 90 and 120. The shipping renderer passes all five *mindblob* checkpoints. [Rejected candidate and paired native control](rejected-first-corner/mindblob.json) · [CPU controls](CPU-CONTROL.md) · [Independent raster orientation controls](raster-models.json)

Four additional off-center and per-pixel transform cases reduced their mean coordinate error in landscape and portrait. An odd-size resize, suspended canvas, reset, failed import and session close exercised the new attachment on hardware. All 12 textures and four buffers allocated during that lifecycle were released. [Independent geometry and lifecycle holdouts](HOLDOUTS.md)

## Compatibility ledger

The shared warp changed all 311 importable originals. Each ran in native projectM and hardware WebGPU against the same signal at frames 1, 30, 60, 90 and 120. All **1,555** checkpoints produced measurements. Of those, 1,087 passed the published image criteria and 468 diverged. Every checkpoint retained its previous classification. Mean RGB error improved at 759 checkpoints, increased at 376 and held steady at 420. Across 552 pinned originals the ledger records **163 matched, 148 visually divergent and 241 import errors**. [Complete ledger](corpus.json) · [Scope, native diagnostics and comparison counts](impact.json) · [Threshold transitions](transition-controls.json)

The source used for the corpus sweep and the final source produced identical render graphs for all 311 imports and identical uniform and storage bytes at every tick through frame 120. [Source hashes and 37,320-frame comparison](final-source-equivalence.json)

Native projectM logged GL error 0x0500 at setup and before readback in each corpus run, plus 42 texture-unit warnings. The captures completed, and the independent plain and instrumented target references agreed byte for byte across all 120 frames. The TypeScript, lint, formatting, dead-code and build checks passed alongside 385 unit tests and 45 hardware browser tests with zero skips. [Verification results](checks.json)

Frame 120 is the next bounded investigation for this original. Its 92 remaining outliers form the largest divergence in the corrected sequence. Repeating the draw substitutions there would establish whether they share an earlier source.

## Reproduction

Use baseline `184c5a1` and the corrected checkout, the upstream preset revision and macOS build instructions in the [collection report](../RESULTS.md), and a fresh native executable. Set `preset` to the original whose SHA-256 is `0feb561573fa97f3172ed715e98efe729fa2bfb7f65a658bdbac2521ddfb6ae1`. Set `ev` to this evidence directory and `out` to a scratch directory. Capture the native preset with `WIDMO_ALL_FRAMES=1 WIDMO_CAPTURE_ONLY=1`; use its manifest for each ordinary browser build, with `WIDMO_ALL_FRAMES=1 WIDMO_RGB_MASK=1 WIDMO_MILK_CORPUS="$manifest"`. Pass each Playwright run’s `comparison` directory to the sequence extractor.

```sh
bun "$ev/sequence.mjs" "$manifest" "$beforeComparison" "$afterComparison" "$out"
```

To reproduce the composite and fixed-coordinate sampler measurements, use the baseline and the plain native executable. Prepare the historical stage images using [the native](NATIVE.md) and [browser intervention](BROWSER.md) instructions. The composite coordinate generator enables its diagnostic output at frame 39. The sampler generator constructs small independent presets from the three measured four-texel neighborhoods.

```sh
python3 "$ev/../tiling-six-pixels/coordinates.py" "$preset" "$out/coordinates" 39
python3 "$ev/sampler-controls.py" "$out/sampler"
cp "$ev/values.spec.ts" apps/playground/browser/
mkdir -p "$out/native-scratch"
for family in coordinates sampler; do
  mkdir -p "$out/$family-webgpu"
  for fixture in "$out/$family"/*.milk; do
    name=$(basename "$fixture" .milk)
    mkdir -p "$out/$family-native/$name"
    WIDMO_ALL_FRAMES=1 WIDMO_TRACE="$out/native-scratch/signals.f32" \
      "$plain" "$fixture" "$out/native-scratch"
    cp "$out/native-scratch/39.ppm" "$out/$family-native/$name/39.ppm"
  done
  WIDMO_TAP_PROBES="$out/$family" WIDMO_TAP_OUT="$out/$family-webgpu" \
    bunx playwright test -c apps/playground/playwright.config.ts values.spec.ts
done
bun "$ev/trace.mjs" "$out/native" "$out/browser-history" \
  "$out/coordinates-native" "$out/coordinates-webgpu" "$out/composite-footprints.json"
bun "$ev/measure-sampler.mjs" "$out/sampler-native" "$out/sampler-webgpu" > "$out/sampler-results.json"
```
