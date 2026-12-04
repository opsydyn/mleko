# Viewport precision and outline endpoint coverage

On the M4 Pro at 640 × 400, preserving the full float32 significand through the viewport multiplication reproduced 3 of the 32 measured projectM axis transitions. The integer WGSL calculation and an independently computed binary64 oracle produced byte-identical alpha tiles throughout the study. That establishes the arithmetic on these fixtures. Native coverage depends on more than this rounding rule.

| Viewport calculation | Native boundaries matched / 32 | Wrong axis on fresh placements / 2,880 | Fresh alpha outlier pixels |
| --- | ---: | ---: | ---: |
| Shipping outline | 0 | 808 | 1,627 |
| Float32 product, then float32 sum | 0 | 8 | 32 |
| Full product and sum through grid rounding | 3 | 77 | 170 |
| Full product, float32 sum | 9 | 19 | 54 |
| 25-significant-bit product, float32 sum | 18 | 12 | 40 |
| Best forced axis per tile, selected using native output | — | — | 16 |

Each boundary requires both adjacent representable inputs to match over their entire 32 × 32 tiles within 16 alpha levels. The forced opposite axis failed on every boundary side. The fresh seed generated 1,440 uniform-phase and 1,440 near-half-grid placements with new rotations and lengths. A wrong axis means the candidate had an outlier and the alternate forced axis cleared the entire tile. The final row is a diagnostic lower bound. The extra product bit improved calibration while losing four fresh axis decisions relative to the staged float32 model. [Per-boundary peaks and fresh counterexamples](scores.json)

## Tile 51

At pixel (368, 80), the original and reversed segment both gave native alpha 250. Horizontal WebGPU coverage gave 250, vertical gave zero. Extending the near endpoint one pixel along the same line gave 250 in all three draws. In a second control, extending only the WebGPU quad caps by one pixel while holding the fragment coverage equation and axis fixed restored vertical alpha to 250. This isolates end-cap coverage as sufficient to explain the missing sample for this placement.

Moving the endpoint along three parallel lines in 1/128-pixel steps exposed a limit to that correction. The table shows the placement at zero longitudinal distance from the center on each line. The two offset cases would both acquire a false positive with expanded caps. On the unshifted line native alpha fell from 255 at the center to zero one step beyond it. Native coverage at offset −0.03 also returned to 244 one step beyond its zero, so a single monotonic distance cutoff cannot reproduce that scan. [All 51 placements and three controls](endpoint.csv)

| Perpendicular offset (px) | Native | Horizontal | Vertical | Expanded horizontal | Expanded vertical |
| ---: | ---: | ---: | ---: | ---: | ---: |
| −0.03 | 0 | 244 | 0 | 244 | 244 |
| 0 | 255 | 255 | 0 | 255 | 255 |
| +0.03 | 0 | 0 | 244 | 244 | 244 |

The 74 native attachments reproduced byte-for-byte on a second capture. Both precision and cap changes stay in the diagnostic. The production ledger retains 431 matches, 54 visual divergences and 67 import failures. A next experiment can translate the same clip-space endpoints by an integer viewport origin while compensating in the readback. This tests whether the native switch depends on where rounding occurs when the viewport origin is added.

## Reproduce

Use the [instrumented projectM setup](../outline-axis-sweep/RESULTS.md#reproduction), a disposable Widmo checkout based on 5797930, and hardware Chrome. Export REFERENCE (native runner), EDGE_PRESET (original girlie affairs file), and OUTLINE_STUDY (fresh absolute scratch directory).

```sh
study=verification/classic/outline-viewport-bits
python3 "$study/fixtures.py" "$OUTLINE_STUDY"
sh verification/classic/outline-endpoint-thresholds/native.sh "$OUTLINE_STUDY"
cp "$study/sweep.spec.js.in" apps/playground/browser/viewport-lowbits.spec.js
bun run build
bunx playwright test -c apps/playground/playwright.config.ts viewport-lowbits
python3 "$study/score.py" "$OUTLINE_STUDY" "$OUTLINE_STUDY"
cmp "$OUTLINE_STUDY/scores.json" "$study/scores.json"
cmp "$OUTLINE_STUDY/endpoint.csv" "$study/endpoint.csv"
```
