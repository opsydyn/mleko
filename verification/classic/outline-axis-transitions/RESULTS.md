# Subpixel transitions in three near-diagonal outlines

A revised viewport calculation predicted every measured horizontal/vertical choice for the three previously failing segments. The best hardware implementation still made nine contradicted choices on fresh placements. The shipping outline and the five-checkpoint corpus ledger retain their previous qualification.

## Translation traces

On the Apple M4 Pro at 640 × 400, the pinned projectM 4.1.3 probe drew each original segment with unit alpha and smooth one-pixel OpenGL lines. We translated both endpoints by the same representable float32 offset along one clip-space axis at a time. All 1,542 observations preserved the original endpoint differences exactly. Each axis had 257 placements including the starting position. Neighboring placements were 0.000076294 framebuffer pixels apart horizontally and 0.000047684 pixels apart vertically. Positive vertical steps move up the displayed image.

For each native 32 × 32 tile, exactly one forced WebGPU axis kept every pixel within 16 alpha levels. On the horizontal sweep of the original sheet-12 segment, projectM switched to vertical coverage between steps −1 and 0, then back to horizontal between steps 19 and 20. The earlier shader switched at steps 1 and 21. On the vertical sweep of the same segment the earlier shader stayed horizontal while projectM switched six times. These are measured transition brackets at the stated spacing. [Every interval, including both endpoints’ coordinates at the first sampled step](transition-runs.csv)

## Arithmetic and fresh validation

The trace-only search varied viewport calculation order, coordinate signs, subpixel quantization and ties. Its best prediction used the same calculation for both axes. Multiply the clip coordinate by half the viewport extent and round the product to float32. Add the half extent in float32 using native bottom-up coordinates. Multiply by 256, add 0.5 and take the floor. Compare the two absolute snapped spans, choosing horizontal at equality. Only the choice of extrusion axis changes. Geometry and the coverage gradient use the original endpoints.

We checked two hardware implementations. The first put the full expression inside WGSL. The second uploaded the separately rounded products as float32 storage values before the vertex shader performed the remaining operations. The second reproduced the CPU rule’s aggregate coverage scores. These results establish sensitivity to the intermediate rounding; the experiment did not inspect compiled driver instructions.

| Axis selection | Original translations: wrong choices / outlier pixels | Fresh placements: wrong choices / outlier pixels |
| --- | ---: | ---: |
| Shipping | 529 / 1,058 | 753 / 1,510 |
| Earlier 1/256-pixel candidate | 531 / 1,062 | 97 / 204 |
| Revised expression in one shader | 307 / 614 | 30 / 71 |
| Revised with separately rounded products | **0 / 0** | **9 / 29** |
| Better forced axis chosen per measured segment | 0 / 0 | 0 / 12 |

A wrong choice means the selected axis had an outlier while its alternative had none. An outlier exceeds 16 levels of pre-blend alpha. The held-out set used 2,880 independently generated lengths, rotations and placements across four diagonal directions. Half the sheets deliberately placed starts near a half-grid boundary; the other half used uniform subpixel phases. The positions were generated before calibration and excluded from fitting. The three original traces include two observations of each untranslated segment, one in each axis sweep.

Across the original traces, the staged calculation’s largest alpha error was one level. On fresh sheet 515, tile 24, its chosen axis missed native coverage by 176 levels. The alternative axis kept that entire tile within tolerance. Even selecting the better forced axis per tile left 12 held-out outlier pixels. [Totals and all nine counterexamples](scores.json) · [Per-segment endpoints and six hardware scores](per-segment.json.gz)

All 526 native sheets repeated byte-for-byte. A second hardware WebGPU replay reproduced the score table and every transition bracket. The candidate failed the rotation gate, so the affected-original replay was not triggered. Production parity remains **431 matched, 54 visually divergent and 67 import failures**. A bounded follow-up is to draw each of the nine held-out lines in both endpoint orders at the same location. That would test whether traversal direction affects the observed native preference independently of the snapped spans.

## Reproduction

Start from the [preceding sweep’s native build](../outline-axis-sweep/RESULTS.md#reproduction), including its native patch, and a disposable Widmo checkout at f82213b. Set OUTLINE_STUDY to a fresh absolute output directory, EDGE_PRESET to the original girlie affairs preset and reference to the seeded native runner. The score triples in the per-segment archive contain outlier count, summed absolute alpha error and peak error, in that order.

```sh
study=verification/classic/outline-axis-transitions
python3 "$study/fixtures.py" "$OUTLINE_STUDY"
mkdir -p "$OUTLINE_STUDY/native"
OUTLINE_SWEEP="$OUTLINE_STUDY/vertices.bin" ORB_FRAME=30 WIDMO_ORB_DRAWS="$OUTLINE_STUDY/native" WIDMO_TRACE="$OUTLINE_STUDY/native/signals" WIDMO_TEXTURE_DIR="$PWD/packages/widmo/assets" "$reference" "$EDGE_PRESET" "$OUTLINE_STUDY/native"
cp "$study/sweep.spec.js.in" apps/playground/browser/axis-transitions.spec.js
export OUTLINE_STUDY
bun run build
bunx playwright test -c apps/playground/playwright.config.ts axis-transitions
python3 "$study/readback.py" "$OUTLINE_STUDY"
python3 "$study/fit.py" "$OUTLINE_STUDY"
python3 "$study/summarize.py" "$OUTLINE_STUDY" "$OUTLINE_STUDY"
cmp "$OUTLINE_STUDY/scores.json" "$study/scores.json"
cmp "$OUTLINE_STUDY/transition-runs.csv" "$study/transition-runs.csv"
```
