# Frame 120 of *martin – tiling the tube*

At 640 × 400 on the reference M4 Pro, all **92** frame-120 pixels that exceeded 16 RGB levels now fall within tolerance. Peak channel error fell from **122 to 14**, mean absolute RGB error from **0.033174 to 0.000960**, and the number of pixels differing by any amount from **2,015 to 144**. Frames 39 and 60 also have zero pixels over 16. Two ordinary hardware WebGPU runs reproduced the sequence against native projectM 4.1.3. [Native frame](native-120.png) · [Previous Mleko](before-120.png) · [Corrected Mleko](mleko-120.png) · [All 92 positions and histograms](frame-120.json)

## The first differing draws

The frame-120 composite amplified 52 unequal red texels into five clusters. Reconstructing the composite from its measured inputs predicted the screen colors within one channel level for both engines at every outlier. Replacing each of the 119 preceding frames of history in independent runs split the pixels into two disjoint sets. Following their sample footprints backward through the native warp identified one origin per set. Coordinates start at the top left. [Composite footprints](composite-footprints.json) · [Trace through previous frames](ancestry.json)

| First causal draw | Warp texel | Previous Mleko red | Native and corrected red | Frame-120 positions restored by changing that byte alone |
| --- | --- | ---: | ---: | ---: |
| Frame 50 warp | (148, 372) | 152 | 151 | 41 |
| Frame 96 warp | (560, 351) | 90 | 91 | 51 |

Injecting the two bytes sequentially into ordinary feedback cleared all 92 outliers. Replacing only the blur cleared zero. At both origins, a difference in the vertical sampling coordinate crossed a linear-filter boundary. Given identical coordinates, both engines agreed across all 256 sampling controls. Instrumented native RGB matched the plain reference byte for byte on all 120 frames. [240 browser interventions](BROWSER.md) · [Independent sampler controls](SAMPLER.md) · [Native readbacks](NATIVE.md)

## Correction and protected frames

The warp and motion-map vertex shader now evaluates inverse zoom on the GPU. The CPU supplies independently rounded mesh rows, aspect values and half-texel centers. Across 120 frames, the device inverse matched the closest fit to projectM's native mesh in every frame. A candidate that recomputed the grid and frame constants in WGSL fixed frame 120 but introduced nine outliers at frame 39. The chosen implementation passes the five sampling regressions through the ordinary importer. All six vertex coordinates of each causal triangle match projectM exactly. [Zoom model](zoom-model.json) · [Rejected control](rounding-controls.json) · [Fixture](../../fixtures/warp-filter-boundaries.milk) · [Independent geometry holdouts](HOLDOUTS.md) · [ADR and storage cost](../../../docs/adr/0003-programmable-milk.md#evaluate-inverse-warp-zoom-in-the-vertex-shader)

| Frame | Previous pixels over 16 | Corrected pixels over 16 |
| ---: | ---: | ---: |
| 1 | 0 | 0 |
| 30 | 0 | 0 |
| 39 | 0 | 0 |
| 60 | 0 | 0 |
| 90 | 1 | 0 |
| 120 | 92 | 0 |

All 120 frames meet the published image criteria. Across the sequence, outlier observations fell from **510 to 195**, and frames with no outliers increased from **39 to 58**. The worst remaining frame is 15, with 15 pixels over 16 levels. These measurements cover the fixed signal, viewport and reference GPU. [All frame measurements](sequence.json)

## Corpus and remaining work

Across the 552 pinned originals, **169** now meet all five checkpoint criteria, **142** render and diverge, and **241** stop in the importer. The shared warp change affected all 311 importable originals. All 1,555 checkpoints produced measurements. Passing checkpoints increased from 1,087 to **1,107 of 1,555**, including six new complete preset matches. No previously passing checkpoint crossed into failure. Mean RGB error decreased at 599 checkpoints, increased at 350 and held steady at 606. One browser file-load timeout was retried and produced all five frames. Native projectM emitted GL error 0x0500 at setup and before readback for each corpus run. [Updated ledger](corpus.json) · [Impact and threshold transitions](impact.json) · [Paired checkpoint controls](transition-controls.json)

*Brakefreak-bitcore tweak*, *CAT Scan (Nirvana flux)*, *Acid UFO*, *Cerebral Parasites (Attack Mix)*, *Xtal* and *phat_2C-B6* each recovered a complete five-checkpoint match. The previous renderer independently reproduced their failures on the same native captures. *Tumbler Demon Mix* also recovered frames 60 and 90 and still diverges at frame 30. [Partial recovery](partial-checkpoint-controls.json) The corrected source and the build used for the corpus replay produced identical render graphs for all 311 imports and identical uniform and storage bytes for all 37,320 logical frames. [Source equivalence](final-source-equivalence.json) · [Quality checks](checks.json)

For this original, the next measurable target is the first draw responsible for the 15 outliers at frame 15. For broader coverage, 18 files first stop at the nested shader block or initializer diagnostic. A separate holdout still shows a 3.67-texel discrepancy when per-pixel EEL overwrites `rad`. [Original sequence](sequence.json) · [Import diagnostics](corpus.json) · [Radius holdout](HOLDOUTS.md)

The clean checkout passed 385 unit tests, 45 hardware browser tests, type checking, linting, formatting, dead-code checks and the production build. One earlier browser teardown timed out. The complete rerun passed with the same timeout and zero skips or retries. [Check results](checks.json)

An authored preset with `zoom=-1`, unit zoom exponent and no warp previously produced a finite mirrored mesh in Mleko. The native M4 Pro reference emitted non-finite UVs for that input. The corrected renderer reproduced all 256,000 final pixels of the fixture on this device. Negative-zoom output on other devices remains unverified.

## Reproduction

Use the [pinned collection and native runner](../RESULTS.md) and the original with SHA-256 `0feb561573fa97f3172ed715e98efe729fa2bfb7f65a658bdbac2521ddfb6ae1`. Capture all frames in a fresh native process with `MLEKO_CAPTURE_ONLY=1 MLEKO_ALL_FRAMES=1`. Supply its manifest to baseline `042712c6fcea53de3d118ab7b253429f001aba09` and to the corrected checkout. Run each with a distinct output directory on a hardware WebGPU browser.

```sh
bun run build
MLEKO_ALL_FRAMES=1 MLEKO_RGB_MASK=1 MLEKO_MILK_CORPUS="$manifest" \
  bunx playwright test -c apps/playground/playwright.config.ts programmable.spec.ts \
  -g 'native comparison' --output "$output"
```

The measurement script checks the preset digest, all 120 measurements, the baseline count of 92, and the zero-outlier gates at 39, 60 and 120. Supply both Playwright `comparison` directories. The native and browser procedures above generate the history substitutions, stage captures and sampled UVs used by the ancestry verifier.

```sh
ev=verification/classic/tiling-frame-120
mkdir -p "$evidence"
bun "$ev/measure.mjs" "$manifest" "$beforeComparison" "$afterComparison" "$evidence"
python3 verification/native/batch.py "$presetDirectory" "$nativeRunner" "$freshOutput" \
  --full --baseline verification/classic/tiling-frame-39/corpus.json
```

To regenerate the composite footprints and their ancestry, set `ev` to this evidence directory's absolute path in the corrected checkout. Work in a disposable baseline checkout with its dependencies installed. Set `plain` to the native runner, `preset` to the original, and `captures` to the output root from the [native](NATIVE.md) and [browser](BROWSER.md) procedures. Those procedures supply the ordinary stage images, per-fragment sample coordinates and 119 history substitutions.

```sh
python3 "$ev/../tiling-six-pixels/coordinates.py" "$preset" "$evidence/coordinates" 120
cp "$ev/../tiling-frame-39/values.spec.ts" apps/playground/browser/
mkdir -p "$evidence/coordinate-webgpu" "$evidence/native-scratch"
for fixture in "$evidence/coordinates"/*.milk; do
  dest="$evidence/coordinate-native/$(basename "$fixture" .milk)"
  mkdir -p "$dest"
  MLEKO_ALL_FRAMES=1 MLEKO_TRACE="$evidence/native-scratch/signals.f32" \
    "$plain" "$fixture" "$evidence/native-scratch"
  cp "$evidence/native-scratch/120.ppm" "$dest/120.ppm"
done
bun run build
MLEKO_TAP_FRAME=120 MLEKO_TAP_PROBES="$evidence/coordinates" MLEKO_TAP_OUT="$evidence/coordinate-webgpu" \
  bunx playwright test -c apps/playground/playwright.config.ts values.spec.ts
bun "$ev/../tiling-frame-39/trace.mjs" "$captures/native" "$captures/browser-history" \
  "$evidence/coordinate-native" "$evidence/coordinate-webgpu" "$evidence/composite-footprints.json" 120 92
cmp "$ev/composite-footprints.json" "$evidence/composite-footprints.json"
python3 "$ev/ancestry.py" "$captures" "$evidence/composite-footprints.json" > "$evidence/ancestry.json"
cmp "$ev/ancestry.json" "$evidence/ancestry.json"
```
