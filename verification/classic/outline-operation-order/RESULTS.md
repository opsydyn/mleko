# Viewport operation order at the native outline switches

| Field | Finding |
| --- | --- |
| Result | complete |
| Claim | None of the nine calculations reproduced the seven targeted native switches and kept all 23 control pairs correct. The staged product still matched the most absolute switch positions. |
| Evidence | Each calculation was compared with both sides of each pair and the 33-input scans for all 18 segments at both origins. Rescoring the stored projectM attachments reproduced the published tile observations, thresholds and hashes. |
| Remaining uncertainty | These results describe one 640 × 400 viewport on the M4 Pro. The calculations all snap each endpoint separately before comparing spans. Native coverage does not expose internal vertex coordinates. |
| Next | Hold one failing moving-endpoint pair fixed and vary only the far endpoint within one predicted grid cell. Test whether the native switch moves while the snapped far endpoint and the staged axis prediction stay fixed. |

The only calculation that reproduced a targeted horizontal-to-vertical switch was the 25-significant-bit product. At Y = 128, slot 1, it reproduced the switch at origin 0. At origin +1 it predicted the same switch; projectM selected vertical for both inputs. Across the broader 18 segments it matched both absolute positions for four segments. The staged float32 product matched both for 13. [Individual pair decisions](pairs.csv) · [Absolute switch offsets at both origins](thresholds.csv)

| Viewport calculation | Target pairs / 7 | Controls / 23 | Absolute positions / 36 | Both positions / 18 |
| --- | ---: | ---: | ---: | ---: |
| Full precision through grid snap | 0 | 22 | 0 | 0 |
| Round the final multiply-add | 0 | 22 | 14 | 3 |
| Round the product, then add the translated center | 0 | 23 | 29 | 13 |
| Round the centered multiply-add, then add the origin | 0 | 23 | 14 | 3 |
| Round the product, add the center, then add the origin separately | 0 | 23 | 27 | 11 |
| Add one in clip space, then multiply-add the origin | 0 | 22 | 6 | 0 |
| Add one in clip space, multiply, then add the origin separately | 0 | 22 | 8 | 0 |
| Fold the origin into the clip-space translation before scaling | 0 | 22 | 6 | 0 |
| Keep 25 significant bits in the product, then add the translated center | 1 | 22 | 17 | 4 |

The 23 control scores require the correct axis for both inputs. The 18-segment scan includes the cases used to select the seven failures. The counts therefore measure different aspects of overlapping data. All calculations used the same half-up 1/256-pixel grid snap and horizontal tie rule. Intermediate float32 conversions used round-to-nearest, ties-to-even. The scorer checks the final-round and staged calculations against every previously recorded model threshold before reporting results. [All scores, including signed shifts](summary.csv) · [Explicit formulas](compare.py)

## Reproduce

From the repository root, use a scratch directory for the generated CSV files.

```sh
study=verification/classic/outline-operation-order
python3 "$study/compare.py" "$scratch"
for file in summary.csv thresholds.csv pairs.csv; do cmp "$scratch/$file" "$study/$file"; done
```

The comparison uses the [18-segment native scans](../outline-blind-y/RESULTS.md) and the [paired native captures](../outline-residual-pairs/RESULTS.md). This run re-read both sets of attachments and their hardware WebGPU axis controls with the respective score scripts and verified the committed hashes and CSVs. The alternative formulas were evaluated numerically. Recommendation: hold renderer changes. The production ledger retains 431 matches, 54 visual divergences and 67 import failures.
