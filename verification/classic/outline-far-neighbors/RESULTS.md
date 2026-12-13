# Far-endpoint transitions across three adjacent cells

| Field | Finding |
| --- | --- |
| Result | complete |
| Claim | A single uniform endpoint grid phase reproduced both native transitions for Y = 64, slot 2, origin zero. The same range reproduced both absolute thresholds on at most five of the 17 other archived segments. |
| Evidence | Two projectM runs produced identical RGBA tiles for 1,970 draws. Each draw had a unique matching hardware WebGPU axis control. All 658 overlapping observations reproduced the prior study. |
| Remaining uncertainty | Axis classifications constrain a local snapping rule. They do not expose projectM's internal coordinates. |
| Next | Use the archived scans to find two individually feasible but disjoint phase intervals and check whether changing only the viewport origin produces the conflict on the same segment. |

Only start Y varied. The two fixed end-Y values and every other coordinate came from the [original paired-input fixture](../outline-far-cell/RESULTS.md). The scan covered every representable float32 start Y in staged cells 14763–14765, with one external control at either end. Each input switched exactly once as start Y increased.

| Fixed end-Y input | Last vertical offset | First horizontal offset | Last vertical start Y | First horizontal start Y |
| --- | ---: | ---: | ---: | ---: |
| Lower | −166 | −165 | −0.7116504907608032 | −0.7116504311561584 |
| Upper | +162 | +163 | −0.7116309404373169 | −0.7116308808326721 |

Offsets count float32 input steps from the original start Y. The lower switch was inside staged cell 14763; the upper switch was at the entrance to cell 14765. All nine previous calculations predicted a single common switch at −164. Over the full scan, the matching hardware control stayed within one alpha level and the alternate missed by at least 136. [All observations](observations.csv) · [Model switch comparisons](analysis.json)

## Can one snapping rule explain both boundaries?

Using exact viewport arithmetic, snap every X and Y coordinate independently with floor(256 × window + phase), then choose horizontal when the snapped X span equals or exceeds the Y span. One common phase applies to both endpoints, axes and fixed inputs. Exhausting all 990 intervals where this calculation can differ identified one passing range, **[0.5025634765625, 0.504150390625)**, in grid units. Standard nearest rounding has phase 0.5.

Every phase in the fitted interval reproduced the 1,970 local axis decisions. Keeping that interval fixed and checking every distinct outcome on the earlier 18-segment scan gave 14–22 errors across 1,188 classifications and both absolute positions correct on 5–6 segments, including the fitted segment. The staged model previously matched both positions on 13. These observations support a local fit and reject this fixed phase as a general correction on the measured data. [Transfer results](transfer.json)

## Reproduce

Use the [previous native instrumentation and hardware Chrome setup](../outline-far-cell/RESULTS.md#reproduce) at viewport origin zero, including its crop patch. Export REFERENCE, EDGE_PRESET and a fresh absolute OUTLINE_STUDY scratch directory in a disposable Mleko checkout.

```sh
study=verification/classic/outline-far-neighbors
mkdir -p "$OUTLINE_STUDY"
python3 "$study/fixtures.py" "$OUTLINE_STUDY"
spec=apps/playground/browser/far-neighbors.spec.js
cp verification/classic/outline-axis-transitions/sweep.spec.js.in "$spec"
patch "$spec" < verification/classic/outline-product-rounding/control.patch
bun run build
bunx playwright test -c apps/playground/playwright.config.ts far-neighbors
sh verification/classic/outline-endpoint-thresholds/native.sh "$OUTLINE_STUDY"
python3 verification/classic/outline-far-cell/score.py "$OUTLINE_STUDY"
python3 "$study/analyze.py" "$OUTLINE_STUDY"
for file in analysis.json transfer.json observations.csv hash.txt; do cmp "$OUTLINE_STUDY/$file" "$study/$file"; done
```

Recommendation: hold renderer changes. Production remains at 431 matches, 54 visual divergences and 67 import failures.
