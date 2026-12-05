# Pastel Primer, frame 2, segment 842

Segment 842 now covers all 103 native cells in both measured thickness copies (0 and 3). Before the change the first copy covered (291,173) where projectM covers (291,172). Moving only the X coordinate did not change that result. The regression compares the digest of the entire sorted cell list for each edge, so substituting another cell with the same pixel count fails.

The changed shader resolves a Y tie on the 1/256-pixel grid in the bottom-up viewport. It maps clip-space Y to a unit coordinate before scaling to framebuffer height. A fused viewport transform fixed copy 0 but missed copy 3. The change applies only to enabled thick custom line strips.

With the viewport change alone, the wider test exposed a new difference on frame 2, segment 543. projectM computes the smooth midpoint as four ordered weighted terms. Accumulating the native float32 products with the measured fused multiply-add order reproduced all 3,066 inserted X and Y coordinates from frames 1–3. Preserving that order in the shader restored segment 543. The same 14-edge regression checks it alongside segment 842 and independent edges. [Native inputs and expected coverage](edges.json)

## Independent coverage checks

The sweep covered all 1,022 segments of copies 0 and 3 in each of frames 1–3, with the original viewport, input vertices and draw direction. Each segment was drawn independently with uniform color and blending disabled. Across 6,132 native masks, 6,079 matched before and 6,090 match after. Eleven gained a match, zero lost a match and 42 still differ. The compressed fixture contains the native source points and cell digests for every comparison. [Per-draw results and capture hashes](measurements.json) · [Full sweep fixture](native-edges.json.gz)

A separate flat-background draw used native unsmoothed vertices, the production shader and additive blending. With all four copies drawn, frame 2 dropped from 16 differing RGB pixels to nine, and from eleven outliers to five. On fresh frames 7–12 no outlier count increased. Frame 8 gained one differing pixel within tolerance. Reversing the framebuffer orientation in a diagnostic removed the full-draw RGB differences for frames 2–12 but introduced nine differing pixels on frame 1. That result applies to the controlled background. [Before and after by frame](measurements.json)

## Ordinary playback

All 101 hash-pinned originals with enabled thick custom lines were replayed at frames 1, 30, 60, 90 and 120 on Apple M4 Pro at 640 × 400 using the corpus synthetic audio. The cohort comes from the enabled, thick, non-dot waveform slots. [Cohort selector](../thick-custom-waves/select-cohort.py) · [Cohort membership](../thick-custom-waves/selected.json)

Of those 101 originals, 93 passed every checkpoint and eight still diverged. All 505 individual checkpoint classifications held. Mean RGB error decreased at 156 checkpoints, increased at 33 and stayed equal at 316. The outlier fraction decreased at 29, increased at seven and stayed equal at 469. The corpus remains at 501 matches, 40 visual divergences and eleven native-compatible original-byte rejections. [Checkpoint summary](checkpoint-summary.json) · [Updated parity ledger](corpus.json)

| Pastel Primer frame | Mean RGB error before → after | Pixels differing by more than 16 levels before → after |
| ---: | ---: | ---: |
| 1 | 0 → 0 | 0% → 0% |
| 30 | 22.28 → 18.64 | 61.86% → 53.66% |
| 60 | 37.89 → 36.36 | 65.42% → 64.01% |
| 90 | 21.40 → 20.63 | 66.72% → 61.80% |
| 120 | 15.41 → 14.02 | 54.85% → 39.12% |

## Reproduce the isolated draws

Build the playground, then run the regression from the Widmo root.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts custom-line.spec.ts
```

For the full strict audit, set `WIDMO_FULL_EDGE_SWEEP=1` on the same Playwright command. It compares every mask against projectM and reports the outstanding differences as failures. The ordinary regression selects the 14 verified edges.
