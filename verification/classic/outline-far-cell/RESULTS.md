# Far-endpoint motion inside one predicted outline grid cell

| Field | Finding |
| --- | --- |
| Result | complete |
| Claim | At framebuffer Y = 64, slot 2, origin zero, projectM preserved the horizontal/vertical split across all 327 representable far-Y values inside staged grid cell 14764. |
| Evidence | Both fixed inputs were drawn at each far-Y value and at the two immediately adjacent outside values. All 658 native RGBA tiles repeated byte-for-byte, and the two baseline tiles matched the preceding capture byte-for-byte. |
| Remaining uncertainty | This exhausts one coordinate of one far endpoint at one origin. The result is consistent with independent endpoint snapping here; the native coordinate transform is still unknown. |
| Next | Sweep the far endpoint across the two neighboring cells and bracket its switches for each fixed input. Check whether one quantized coordinate per endpoint can explain both observed boundaries. |

The selected pair uses adjacent clip-space end-Y values with identical rounded viewport products. Only start Y varies in this sweep. Each variant retains its baseline values for all four snapped coordinates under each of the nine previously tested formulas throughout the staged cell. The models can disagree with each other at baseline. Hardware Chrome also verified that the staged model selects horizontal for both inputs at every interior position.

| Far-Y float32 input offset from baseline | Staged far-Y grid index | Native axes, lower / upper fixed input | Staged axes |
| --- | ---: | --- | --- |
| −165 (immediately below) | 14763 | H / V | V / V |
| −164 through +162 inclusive | 14764 | H / V at every position | H / H |
| +163 (immediately above) | 14765 | H / H | H / H |

The upper input's native transition coincides with the upper staged cell edge. The lower input remains horizontal on both immediate outside controls. Across all placements the matching axis control differed from projectM by at most one alpha level; the alternate differed by at least 136. Comparison used all 1,024 pixels of each aligned alpha tile with tolerance 16. [Per-input measurements](observations.csv)

## Reproduce

Use the [native outline-axis setup](../outline-axis-sweep/RESULTS.md#reproduction) at viewport origin zero. Apply crop.patch after the axis-sweep patch, then rebuild and install the instrumented library. This patch writes only the 32 × 32 RGBA tile at top-left (64, 320) after native readback. Use hardware Chrome, a disposable Mleko checkout, exported REFERENCE and EDGE_PRESET, and a fresh absolute scratch directory for OUTLINE_STUDY.

```sh
study=verification/classic/outline-far-cell
mkdir -p "$OUTLINE_STUDY"
python3 "$study/fixtures.py" "$OUTLINE_STUDY"
spec=apps/playground/browser/far-cell.spec.js
cp verification/classic/outline-axis-transitions/sweep.spec.js.in "$spec"
patch "$spec" < verification/classic/outline-product-rounding/control.patch
bun run build
bunx playwright test -c apps/playground/playwright.config.ts far-cell
sh verification/classic/outline-endpoint-thresholds/native.sh "$OUTLINE_STUDY"
python3 "$study/score.py" "$OUTLINE_STUDY"
cmp "$OUTLINE_STUDY/hash.txt" "$study/hash.txt"
cmp "$OUTLINE_STUDY/observations.csv" "$study/observations.csv"
```

Pass the previous residual-pair study's origin-0/native directory as the optional second argument to score.py for the baseline RGBA comparison. Recommendation: hold renderer changes. Production remains at 431 matches, 54 visual divergences and 67 import failures.
