# Blind predictions at framebuffer Y = 64, 128 and 256

| Field | Finding |
| --- | --- |
| Result | complete |
| Claim | A single float32 round after the viewport multiply and add predicted the signed threshold shift for 10 of 18 fresh segments. Both absolute switch positions matched for 3 of 18. |
| Evidence | Predictions and geometry were committed at 6653da6 before projectM capture. All 36 native switches were bracketed by adjacent float32 inputs. All 66 native attachments repeated byte-for-byte. |
| Remaining uncertainty | These fixtures use a single viewport size and device. They test near-diagonal segments crossing each boundary upward by a one-pixel viewport translation. |
| Next | On the eight misses, compare rounding the product before adding the viewport origin with rounding only the final sum. Use both absolute threshold positions to distinguish hypotheses before another blind test. |

A shift is the change in the first vertical-axis input when the OpenGL viewport origin moves from (0, 0) to (0, 1). Negative means the switch occurs at a smaller clip-space Y input. Units below are adjacent representable float32 inputs at that segment. Slots appear in frozen order.

| Framebuffer Y crossed | Predicted shifts | Observed shifts | Exact matches |
| ---: | --- | --- | ---: |
| 64 | 0, −1, 0, 0, 0, 0 | 0, 0, 0, 0, 0, 0 | 5/6 |
| 128 | −1, −1, −1, −1, 0, 0 | −2, −1, −1, −2, −1, −1 | 2/6 |
| 256 | −2, −2, −2, −1, −1, −1 | −1, −1, −1, −1, −1, −1 | 3/6 |

The model got direction (including zero) right for 15 of 18. At 64, even the five correct zero-shift predictions placed both absolute switches one input too high. The absolute positions and shift scores can be checked separately. [Per-segment scores](scores.csv) · [Frozen coordinates and predictions](predictions.json)

## Controls and reproduction

On the M4 Pro, projectM 4.1.3 drew each segment at 33 consecutive float32 values of the moving endpoint at each origin. There are three start-Y and three end-Y probes per boundary, with distinct lengths and subpixel placements. Fixture selection used only model predictions. The scan accepted a switch only when the entire sequence had a unique horizontal-to-vertical change. For each of the 1,188 placements, one hardware Chrome axis control matched the translation-aligned 32 × 32 native alpha tile within one level. The other axis missed by at least 94 levels. The acceptance tolerance was 16. [Tile measurements](observations.csv) · [Native capture hashes](hashes.txt)

Use the [instrumented native runner](../outline-viewport-origin/RESULTS.md#measurement-and-reproduction), hardware Chrome and a disposable Widmo checkout. Export REFERENCE, EDGE_PRESET and a fresh absolute OUTLINE_STUDY directory. The hashes concatenate the 33 full RGBA attachments per origin in numeric order.

```sh
study=verification/classic/outline-blind-y
python3 "$study/predict.py" "$OUTLINE_STUDY"
cmp "$OUTLINE_STUDY/predictions.json" "$study/predictions.json"
cp verification/classic/outline-axis-transitions/sweep.spec.js.in apps/playground/browser/blind-y.spec.js
bun run build
bunx playwright test -c apps/playground/playwright.config.ts blind-y
for dy in 0 1; do
  dir="$OUTLINE_STUDY/origin-$dy"
  mkdir -p "$dir"
  cp "$OUTLINE_STUDY/vertices.bin" "$dir/"
  OUTLINE_ORIGIN="0,$dy" sh verification/classic/outline-endpoint-thresholds/native.sh "$dir"
done
python3 "$study/score.py" "$OUTLINE_STUDY"
for result in scores.csv observations.csv hashes.txt; do
  cmp "$OUTLINE_STUDY/$result" "$study/$result"
done
```

Recommendation: hold renderer changes. The production ledger records 431 matches, 54 visual divergences and 67 import failures.
