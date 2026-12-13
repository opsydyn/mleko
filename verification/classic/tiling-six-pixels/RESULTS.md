# Six frame-60 pixels in *tiling the tube*

| Field | Finding |
| --- | --- |
| Result | Fixed the first verified difference in the six pixels’ feedback history. |
| Claim | Rounding the warp mesh Y coordinate as projectM does reproduces the frame-43 source texel and two frame-60 output pixels exactly. |
| Evidence | All 25 measured native Y vertices agree with the corrected mesh. Applying the correction only on frame 43 restores both final pixels. Applying it on every other frame leaves both discrepancies intact. [Native mesh readback](native-grid.json) · [Browser interventions](BROWSER.md) · [Ordinary frame-60 RGB](frame-60.json) |
| Remaining uncertainty | Four final pixels exceed the 16-level threshold. Their source differences begin in the shape outline. At two source frames, sublevel coverage and blending remain unresolved. |
| Next | Replay the measured outline segments over controlled destination colors on the same GPU to distinguish coverage from blend precision before changing the renderer. [Coverage fixture](coverage-fixture.milk) · [Observed levels](outline-coverage.json) |

## How a one-level difference survived feedback

At 640 × 400 on Apple M4 Pro, the previous renderer reproduced the earlier [120-frame sequence](../composite-sampler-seam/sequence.json) exactly. The composite computes brightness from the reciprocal length of a red-channel gradient. Across the six outliers, a 0.625–1.000 level change in the sampled gradient produced a 17–31 level difference in the final RGB image. All 20 differing red texels in the composite’s main-texture footprints already differed at the output of that frame’s warp. Substituting just native incoming feedback at frame 60 restored five outputs exactly and the sixth within one level. Substituting either the prior or current blur alone left all six outputs unchanged. [Texture coordinates, filter footprints and reconstruction](TAPS.md) · [Measured intervention results](six-pixel-interventions.json)

We substituted the native post-overlay history on one frame at a time, restarting from the beginning for each candidate frame from 1 through 59. We then narrowed the first effective frame for each pixel to a stage, texel and channel. All coordinates below are top-left origin. The source red values are Mleko → projectM.

| Earliest effective frame | First differing draw at the causal texels | Source red | Affected frame-60 pixels | Maximum channel error before → after the mesh fix |
| ---: | --- | ---: | --- | --- |
| 43 | Warp at (305, 66) | 49 → 48 | (298, 203) and (296, 204) | 31 → 0 and 20 → 0 |
| 52 | Shape outline at (556, 4) | 53 → 52 | (342, 176) and (343, 177) | 17 → 17 and 20 → 20 |
| 57 | Shape outline at (564–566, 12) | 87 → 88 | (344, 180) | 21 → 21 |
| 58 | Shape outline at (584–585, 13) | 133 → 132 | (346, 183) | 20 → 20 |

The reference constructs each mesh Y vertex by dividing the row index by 24 in float32, then mapping to clip space and storing the float32 result. Mleko previously calculated `row / 12 - 1` in JavaScript double precision. Fourteen of the 25 rows differed after storing the old values as float32. Mleko now precomputes the 25 native row positions once and uses them for per-pixel equations and warp interpolation. The 32 horizontal intervals are exactly representable in binary. [Implementation](../../../packages/mleko/src/legacy.ts) · [Native capture procedure](NATIVE.md)

An authored preset branches on a threshold between the old and native Y coordinates on row 13. The old renderer moved the wrong row, with 14,205 pixels exceeding 16 levels. The corrected renderer has zero such pixels and mean absolute RGB error 0.000440 at each of the five checkpoints. The unit regression also failed on row 13 before the fix. [Preset](../../fixtures/warp-mesh-rows.milk) · [Native images](mesh-rows) · [Full fixture metrics](mesh-fixture.json) · [Unit regression](../../../packages/mleko/src/legacy.test.ts)

At frames 52, 57 and 58, the sampled source RGB agreed after shape fill, differed immediately after the outline and remained at those levels after the basic waveform. In a white-on-black outline control at frame 52, native coverage measured 24 and Mleko measured 25. At frames 57 and 58, this control produced identical quantized levels of 84 and 172. The original backgrounds still produced a one-level red difference at those texels. [Original draw readings](overlay-attribution.json) · [Isolated coverage readings](outline-coverage.json)

## Ordinary playback

All 120 frames passed all four collection tolerances both before and after this correction. The table counts pixels with any absolute RGB channel error above 16. The largest count after the fix was 141 of 256,000 at frame 39. [Full sequence](sequence.json) · [Native frame 60](../shader-polar/tiling-native-60.png) · [Corrected frame 60](mleko-60.png)

| Frame | Pixels over 16 before → after | Mean absolute RGB error before → after |
| ---: | ---: | ---: |
| 1 | 0 → 0 | 0.000020 → 0.000020 |
| 30 | 4 → 5 | 0.002616 → 0.002980 |
| 60 | 6 → 4 | 0.002004 → 0.001659 |
| 90 | 6 → 6 | 0.003230 → 0.003233 |
| 120 | 44 → 44 | 0.025600 → 0.025685 |

## Collection replay

We checked the SHA-256 and importer outcome of all 552 originals against the [preceding ledger](../composite-sampler-seam/corpus.json). For each playable original we advanced the previous and corrected CPU frame-input functions with identical dimensions, ticks and synthetic audio until a GPU-visible buffer changed, up to 120 frames. All 311 changed a storage value, 309 on frame 1 and the remaining two on frames 2 and 22. Every playable original therefore received a fresh native and browser comparison. The other 241 retained their measured import errors. [First changed storage value for each playable original](mesh-impact.json)

All 1,555 checkpoints retained their previous pass or fail outcome. 1,087 passed and 468 fell outside tolerance. The ledger remains at **163 matches, 148 visual divergences and 241 import errors**. [All 552 outcomes](corpus.json)

The corrected build passed strict TypeScript, lint, formatting and 385 unit tests. All 43 standard hardware browser cases and the external target case passed. The separate 120-frame hardware comparison also passed. The dead-code run on the build checkout preceded inclusion of the two standalone diagnostic scripts. The [outline follow-up](../tiling-outlines/RESULTS.md) registered and checked those commands in the integrated evidence tree. Every one of the 311 playable originals produced five measured checkpoints in the ledger. The completed runs recorded zero skipped cases. The native collateral captures logged 41 texture-unit warnings. Every requested checkpoint produced an image.

## Reproduction

Use the pinned reference build, original collection and channel thresholds from the [macOS collection protocol](../RESULTS.md#reproduce-the-collection-run-on-macos). The full batch compares each playable preset at frames 1, 30, 60, 90 and 120. Use a fresh output directory with space for its captures. The process returns a nonzero status for recorded divergences and import errors. Check the ledger for any missing measurements or infrastructure errors.

```sh
python3 verification/native/batch.py "$work/presets" "$native" "$work/mesh-full" \
  --baseline verification/classic/composite-sampler-seam/corpus.json --full
```

To verify the per-preset storage audit, run `bun verification/classic/tiling-six-pixels/verify-impact.mjs "$prior" "$PWD" "$work/presets"`. Set `prior` to a dependency-installed checkout at `1f5f32b`. The command checks the source digests, import outcomes and the first differing storage float against the retained record.

The [original’s full-sequence procedure](../tiling-the-tube/RESULTS.md#reproduction) runs all 120 frames. For the regression fixture run `bun run build` followed by `bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison warp-mesh-rows'`. For stage-level reproduction, capture the [native draw outputs](NATIVE.md), run the [browser interventions](BROWSER.md) and compare the [texture samples](TAPS.md).
