# Moving one endpoint across a rounding boundary

Eight of the nine held-out failures localize to one coordinate at the original start endpoint. In each, moving only that coordinate to the adjacent float32 value changed the native coverage preference and brought the staged WebGPU rule within one alpha level across the entire tile. Six of these native switches occur between inputs with **identical float32 viewport products**, before the viewport origin is added. A rule that receives only that rounded product cannot distinguish those inputs.

| Original sheet / tile | Coordinate at the original placement | Peak alpha error after moving it one float32 step |
| --- | --- | ---: |
| 515 / 24 | Start X | 1 |
| 515 / 37 | Start Y | 1 |
| 515 / 235 | Start Y | 1 |
| 517 / 238 | Start X | 1 |
| 519 / 227 | Start Y | 0 |
| 521 / 170 | Start Y | 0 |
| 523 / 123 | Start X | 1 |
| 525 / 29 | Start Y | 1 |
| 523 / 51 | No decisive native axis switch in the sampled range | — |

“Start” identifies the physical vertex in the original fixture. Reversing traversal previously produced identical native coverage. For the six collapsed-product cases (tiles 37, 235, 238, 227, 170 and 29), both staged inputs to final grid rounding were also identical. For tiles 24 and 123 the products differed. This diagnoses information loss in the staged calculation; projectM’s internal rasterizer arithmetic remains unobserved. [Per-case products, adjacent endpoints and readbacks](observations.json)

## Measured switches

We moved start X, start Y, end X and end Y in separate sweeps. Each sweep changed exactly one projected coordinate from −24 through +24 steps of 1/2048 framebuffer pixel around its original value, with the other three components preserved. Positive Y steps move up the display. The M4 Pro native smooth-line draw and the two forced WebGPU axes used the same float32 endpoints and original screen positions.

For eight segments all four sweeps crossed a boundary with one compatible axis on each side. Native bisection used the two observed coarse tiles as anchors, then independent WebGPU readbacks verified the axis on both neighboring representable inputs. In the eight localized components the staged and native switch positions differed by one float32 input step. In the other 24 sweeps they differed by approximately one full 1/256-pixel cell. This distinction identifies the sensitive component in each segment without attributing all four shifted thresholds to four separate defects. [All 32 native and predicted thresholds](brackets.csv)

For sheet 523, tile 51, the principal outlier is pixel (368, 80), next to the original start at (368.483, 80.498). Its native alpha stayed between 247 and 253 across all 196 placements. Horizontal coverage stayed within 16 levels throughout every tile. Vertical coverage also passed at 17 start-Y placements, leaving the axis indeterminate there. At the original placement native and horizontal alpha were both 250; vertical alpha was zero. This case warrants a separate test of endpoint coverage near pixel centers.

All nine zero-offset native tiles matched the historical captures byte-for-byte. The 196 coarse and 12 fine native sheets reproduced byte-for-byte, and both hardware WebGPU runs completed. The conditional corpus replay requires a validated renderer change. Production remains at **431 matches, 54 visual divergences and 67 import failures**.

## Reproduce

Use the [instrumented projectM setup](../outline-axis-sweep/RESULTS.md#reproduction), the original girlie affairs preset, and a disposable Widmo checkout at 20708b7 with this study available. Export REFERENCE and EDGE_PRESET as absolute paths. Set scratch to a fresh absolute directory. The reader uses complete 32 × 32 alpha tiles and a 16-level tolerance.

```sh
study=verification/classic/outline-endpoint-thresholds
parent=verification/classic/outline-axis-transitions
export REFERENCE EDGE_PRESET
cp "$parent/sweep.spec.js.in" apps/playground/browser/outline-endpoints.spec.js
bun run build
python3 "$study/fixtures.py" "$scratch/coarse"
"$study/native.sh" "$scratch/coarse"
OUTLINE_STUDY="$scratch/coarse" bunx playwright test -c apps/playground/playwright.config.ts outline-endpoints
python3 "$parent/readback.py" "$scratch/coarse"
python3 "$study/refine.py" "$scratch" "$study/native.sh"
"$study/native.sh" "$scratch/fine"
OUTLINE_STUDY="$scratch/fine" bunx playwright test -c apps/playground/playwright.config.ts outline-endpoints
python3 "$parent/readback.py" "$scratch/fine"
python3 "$study/report.py" "$scratch" "$scratch"
cmp "$scratch/brackets.csv" "$study/brackets.csv"
cmp "$scratch/observations.json" "$study/observations.json"
```

Pass the prior translation study’s native capture directory as a third argument to report.py to check the zero-offset native tiles.
