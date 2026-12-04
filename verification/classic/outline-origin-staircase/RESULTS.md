# Native start-Y and end-Y thresholds across 17 viewport origins

| Field | Finding |
| --- | --- |
| Result | complete |
| Claim | Both thresholds moved by exactly one representable float32 input as the moving endpoint crossed framebuffer Y = 128. |
| Evidence | 578 native placements, 34 adjacent switch pairs, and two byte-identical native runs. The matching hardware control was within one alpha level at every placement. |
| Remaining uncertainty | Both endpoints belong to one segment. The experiment cannot identify which native arithmetic operation produces the shift. |
| Next | Predict the direction and size of the shift for fresh segments crossing framebuffer coordinates 64, 128 and 256, then test those predictions before changing the renderer. |

| Viewport Y range | Start-Y threshold, V → H | End-Y threshold, H → V |
| --- | ---: | ---: |
| −8 to −7 | baseline | +1 float32 step |
| −6 to 0 | baseline | baseline |
| +1 to +8 | −1 float32 step | baseline |

For both inputs, one float32 step is 2⁻²⁵ in clip space, about 0.00000596 framebuffer pixels at this viewport height. The start threshold at origin zero maps to framebuffer Y ≈ 127.998. Increasing the origin to +1 takes it above 128. The end threshold maps to Y ≈ 134.416 at zero, so it crosses 128 between origins −7 and −6. Float32 spacing doubles at 128. The alignment makes final viewport rounding a testable hypothesis. The production ledger records 431 matches, 54 visual divergences and 67 import failures. Recommendation: hold renderer changes until the hypothesis predicts independent placements.

## Measurement

On the M4 Pro, the native projectM 4.1.3 probe drew sheet 521, tile 170 at 640 × 400 with viewport X fixed at zero. For each endpoint, it varied only the selected clip-space Y coordinate, walking every representable float32 input from eight steps below to eight above the previously measured upper boundary. Integer viewport Y moved from −8 through +8. The reader compensated for the viewport translation before comparing all 1,024 alpha samples in the tile.

Hardware Chrome rendered forced horizontal and vertical coverage at each exact input. The reader required exactly one axis to match within 16 alpha levels at each placement, exactly one switch per scan, and the original adjacent pair at viewport origin zero. The CSV reports the lower and upper inputs, both axis labels, and peak errors for both forced axes on each side. A positive offset in the CSV means the first input on the new side moved toward a more positive clip-space coordinate. [34 adjacent input pairs](thresholds.csv)

## Reproduce

Use the [native viewport-origin setup](../outline-viewport-origin/RESULTS.md#measurement-and-reproduction), including both instrumentation patches, and export REFERENCE and EDGE_PRESET. In a disposable Widmo checkout, set OUTLINE_STUDY to a fresh absolute scratch directory.

```sh
study=verification/classic/outline-origin-staircase
python3 "$study/measure.py" prepare "$OUTLINE_STUDY"
cp verification/classic/outline-axis-transitions/sweep.spec.js.in apps/playground/browser/origin-staircase.spec.js
bun run build
bunx playwright test -c apps/playground/playwright.config.ts origin-staircase
python3 "$study/measure.py" measure "$OUTLINE_STUDY"
cmp "$OUTLINE_STUDY/thresholds.csv" "$study/thresholds.csv"
cmp "$OUTLINE_STUDY/hashes.txt" "$study/hashes.txt"
```

Each hash covers all 34 full RGBA attachments for that origin in input order. The runner reuses scratch attachments between origins. [Repeat-capture hashes](hashes.txt)
