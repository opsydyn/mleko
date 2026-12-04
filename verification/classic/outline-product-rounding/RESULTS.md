# Rounding the viewport product before adding the origin

| Field | Finding |
| --- | --- |
| Result | complete |
| Claim | Rounding the product to float32 recovered both native switch positions for six of the eight previous shift misses. It lost one previous shift match. |
| Evidence | The arithmetic prediction agreed with hardware Chrome on all 1,188 alpha tiles. Rescoring the retained projectM captures reproduced the prior threshold CSV, tile observations and attachment hashes. |
| Remaining uncertainty | This is a retrospective comparison on the same 18 segments and two origins. It does not establish native arithmetic or corpus parity. |
| Next | At the seven remaining incorrect absolute positions, test segments with the same rounded product and opposite discarded-product residuals. Measure whether the native switch tracks the residual across both signs. |

The model rounds each endpoint's viewport product to float32, adds the translated half-extent in float32, snaps to the nearest 1/256 pixel with half steps rounded up, then compares the endpoint spans. The controls materialize the rounded products in a float32 storage buffer so shader contraction cannot undo the first round. Y origins are 0 and +1. A switch position is the first input selecting vertical coverage in the 33-input scan. [Per-segment predictions and native thresholds](comparison.csv)

| Framebuffer Y | Signed shift, final round only → staged | Both absolute positions, final round only → staged |
| ---: | ---: | ---: |
| 64 | 5/6 → 6/6 | 0/6 → 4/6 |
| 128 | 2/6 → 3/6 | 1/6 → 3/6 |
| 256 | 3/6 → 6/6 | 2/6 → 6/6 |
| **Total** | **10/18 → 15/18** | **3/18 → 13/18** |

Of the eight original misses, the unresolved two are Y = 128, slots 0 and 3. Each native threshold moved down two float32 inputs. Both models predicted one. At the same boundary, slot 1 regressed from a correct shift of −1 to a prediction of −2. Its upper-origin absolute position improved while its lower-origin position was still one input too high. All three previously correct absolute pairs were preserved.

Across both origins, the staged model located 29 of 36 absolute switches exactly. At all seven remaining positions its switch occurred one float32 input later than projectM's. This includes four positions at Y = 64 where the predicted shift itself was correct. Recommendation: hold renderer changes. Production remains at 431 matches, 54 visual divergences and 67 import failures.

## Reproduce

Use the [blind capture study](../outline-blind-y/RESULTS.md) for the frozen fixtures and native capture instructions. The native evidence for this comparison was reused from those two repeated projectM runs. In a disposable checkout, export OUTLINE_STUDY to a fresh absolute scratch path, and run the following commands with hardware Chrome available.

```sh
study=verification/classic/outline-product-rounding
python3 verification/classic/outline-blind-y/predict.py "$OUTLINE_STUDY"
spec=apps/playground/browser/product-rounding.spec.js
cp verification/classic/outline-axis-transitions/sweep.spec.js.in "$spec"
patch "$spec" < "$study/control.patch"
bun run build
bunx playwright test -c apps/playground/playwright.config.ts product-rounding
python3 "$study/score.py" "$OUTLINE_STUDY"
cmp "$OUTLINE_STUDY/comparison.csv" "$study/comparison.csv"
```
