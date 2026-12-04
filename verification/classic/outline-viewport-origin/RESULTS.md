# Integer viewport origin and native outline coverage

| Field | Finding |
| --- | --- |
| Result | complete |
| Claim | At 640 × 400 on the M4 Pro, changing only the native viewport origin can switch which axis reproduces projectM outline coverage. |
| Evidence | Five of 640 shifted boundary-side comparisons switched from vertical to horizontal. All came from sheet 521, tile 170. All 11 origin captures reproduced byte-for-byte. |
| Remaining uncertainty | The observations constrain the effective rasterization rule. They do not identify the stage or precision of the arithmetic. |
| Next | Rebisect the start-Y and end-Y thresholds of this segment with viewport Y offsets from −8 through +8, keeping viewport X at zero. |

## Which placements changed?

The input to each draw was the same pair of float32 clip-space endpoints used in the [32 measured brackets](../outline-endpoint-thresholds/brackets.csv). Each bracket has two adjacent input values. The control origin reproduced all 64 baseline axis labels. Ten shifted origins gave 640 comparisons. Only the following inputs switched. Positive Y denotes the OpenGL viewport direction.

| Coordinate and value | Viewport origins (x, y) | Baseline → observed | Peak alpha error using the baseline axis | Peak using the observed axis |
| --- | --- | --- | ---: | ---: |
| Start Y, −0.3600098192691803 | (0, +1), (0, +8), (+8, +8) | V → H | 148 | 1 |
| End Y, −0.32791996002197266 | (0, −8), (−8, −8) | V → H | 149 | 1 |

At the listed origins, both sides of the former bracket now match horizontal coverage. The shifted transition location is still unmeasured. The other 30 brackets retained their axis on both sides at every origin. Across the four X-only offsets (±1 and ±8), all 256 sides retained their axis and every aligned pixel stayed within one alpha level. [All aligned tile measurements](observations.csv)

## Measurement and reproduction

The native probe sets glViewport immediately before the isolated outline draws, checks the incoming 640 × 400 viewport, and restores it afterward. The reader undoes the translation in framebuffer pixels, including the readback Y flip. It compares complete 32 × 32 alpha tiles with the previously captured horizontal and vertical hardware controls at tolerance 16. Pixels outside the attachment are checked for zero support in both controls and in the baseline. At each origin two runs produced identical hashes over the eight full RGBA attachments. [Capture hashes](hashes.txt)

Use the [viewport precision study](../outline-viewport-bits/RESULTS.md#reproduce) to generate the forced-axis controls in OUTLINE_STUDY. Apply this directory’s native.patch on top of the outline-axis-sweep instrumentation in the disposable projectM source, rebuild and install the instrumented library, and export the same REFERENCE and EDGE_PRESET. Set scratch to a fresh absolute directory. The runner reuses eight capture files to limit disk use.

```sh
study=verification/classic/outline-viewport-origin
python3 "$study/measure.py" "$OUTLINE_STUDY" "$scratch"
cmp "$scratch/observations.csv" "$study/observations.csv"
cmp "$scratch/hashes.txt" "$study/hashes.txt"
```

Recommendation: hold renderer changes pending a rule that predicts the two shifted thresholds and generalizes to fresh placements. The production ledger remains at 431 matches, 54 visual divergences and 67 import failures.
