# Opposite residuals at the seven remaining native outline switches

| Field | Finding |
| --- | --- |
| Result | complete |
| Claim | All seven targeted placements switched from horizontal to vertical native coverage across adjacent inputs with bit-identical rounded viewport products. |
| Evidence | Fresh projectM draws covered 30 pairs at two origins in total. All 23 control pairs held their axis. Every native tile matched one hardware Chrome axis control within one alpha level; the alternative differed by at least 108. |
| Remaining uncertainty | The seven positions were selected from measured switches and represent five distinct segments. They establish information loss in the staged model; they do not reveal the arithmetic used internally by projectM or the driver. |
| Next | Test alternative viewport operation orders against these seven splits and 23 stable controls, requiring both absolute switch positions to hold on the broader 18-segment study before promotion. |

The moving endpoint was the only input changed within a pair. Its two clip-space Y values were adjacent float32 numbers. Multiplying by 200 (half the viewport height) gave exact dyadic products in binary64. In every pair the lower product was strictly below the rounded float32 value and the upper product strictly above it. Both rounded to the same 32-bit pattern. [Product bits, signed residuals and axis errors](results.csv)

| Framebuffer Y | Segment slot | Target viewport Y origins | Native axis, lower → upper | Staged axis, lower → upper |
| ---: | ---: | --- | --- | --- |
| 64 | 2 | 0, +1 | H → V | H → H |
| 64 | 3 | 0, +1 | H → V | H → H |
| 128 | 0 | +1 | H → V | H → H |
| 128 | 1 | 0 | H → V | H → H |
| 128 | 3 | +1 | H → V | H → H |

For each segment the nearest qualifying pair in a lower product bin stayed horizontal at both origins; the corresponding pair in a higher bin stayed vertical. Testing the three Y = 128 switch pairs at the alternate origin gave two horizontal pairs and one vertical pair. Opposite residual signs alone therefore cannot select the axis. Any calculation downstream of the identical rounded products sees identical inputs within each pair.

The M4 Pro native runner reproduced all 12 full RGBA attachments byte-for-byte on a second capture. The staged and forced-axis controls came from hardware Chrome at the same clip-space inputs. Comparison used aligned 32 × 32 alpha tiles with tolerance 16. The 30 pairs comprise 60 native placements across origins 0 and +1. [Capture hashes](hashes.txt)

## Reproduce

Use the [instrumented native runner and original preset](../outline-viewport-origin/RESULTS.md#measurement-and-reproduction) and hardware Chrome. In a disposable Mleko checkout, export REFERENCE, EDGE_PRESET and a fresh absolute scratch directory as OUTLINE_STUDY.

```sh
study=verification/classic/outline-residual-pairs
mkdir -p "$OUTLINE_STUDY"
python3 "$study/pairs.py" "$OUTLINE_STUDY"
spec=apps/playground/browser/residual-pairs.spec.js
cp verification/classic/outline-axis-transitions/sweep.spec.js.in "$spec"
patch "$spec" < verification/classic/outline-product-rounding/control.patch
bun run build
bunx playwright test -c apps/playground/playwright.config.ts residual-pairs
for dy in 0 1; do
  dir="$OUTLINE_STUDY/origin-$dy"
  mkdir -p "$dir"
  cp "$OUTLINE_STUDY/vertices.bin" "$dir/"
  OUTLINE_ORIGIN="0,$dy" sh verification/classic/outline-endpoint-thresholds/native.sh "$dir"
done
python3 "$study/score.py" "$OUTLINE_STUDY"
cmp "$OUTLINE_STUDY/results.csv" "$study/results.csv"
cmp "$OUTLINE_STUDY/hashes.txt" "$study/hashes.txt"
```

Recommendation: hold renderer changes. Production remains at 431 matches, 54 visual divergences and 67 import failures.
