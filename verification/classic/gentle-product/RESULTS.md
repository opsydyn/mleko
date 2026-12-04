# Chained tangent products in gentle happiness

With the same native incoming history and blur textures, all eight remaining frame-3 texels now match projectM. The complete 640 × 400 raw RGBA8 warp output matches byte-for-byte on Apple M4 Pro in Chrome. The captured red-channel argument matches at every fragment, including the 80,464 that previously differed. The corresponding tangent, attenuation and modulated luminance also match throughout the frame. [Eight witness coordinates, float32 words and full-frame hashes](held.json)

The reference multiplies the decoded blur by 20, rounds the result to float32, then multiplies by float32(1.58). At (481, 57), the first product was already correct at 0x3f6ee633. Preserving that intermediate changed the final argument from 0x3fbcbafa to the native 0x3fbcbafb. The resulting warp byte moved from 2 to 1 in each RGB lane. The importer now emits a width-specific WGSL helper on completed floating-point products that are multiplied again inside a tangent argument. The helper observes the intermediate with modf and recombines its whole and fractional parts before the next multiplication. Scalar products stay scalar even when the following operand is a vector.

The independent [gradient fixture](../../fixtures/tangent-product.milk) amplifies the low bits of the tangent output. At each checkpoint the baseline mean RGB error was 16.2125 levels with 15.9375% outliers. After the correction all five captured images matched the native reference exactly. [Before](fixture-before.json) · [After](fixture-after.json)

## Ordinary playback

| Frame | Mean RGB error before | After | Outliers before | After |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 0.00024 | 0.00024 | 0.0000% | 0.0000% |
| 30 | 5.30612 | 5.15265 | 10.0723% | 9.9344% |
| 60 | 13.76431 | 13.30224 | 23.3270% | 23.1344% |
| 90 | 13.25505 | 13.38757 | 25.8246% | 25.3332% |
| 120 | 13.45511 | 13.63510 | 26.1359% | 27.2523% |

Frame 1 passes. Frames 30, 60, 90 and 120 remain outside tolerance. The held-input comparison isolates one warp draw. In ordinary playback, feedback accumulates earlier differences, and the frame-120 outlier rate increased.

The shader helper occurs in [three originals](changed-shaders.json): gentle happiness, shiny tunnel and unholy amulet. The broader descriptor comparison [selected fourteen](affected.json). All fourteen were replayed at all five checkpoints. Thirteen passed every checkpoint, including shiny tunnel and unholy amulet. All 70 classifications held. [Per-original results](cohort-outcomes.json) · [Corpus ledger](corpus.json)

## Reproduction

Follow the [frame-3 raw texture procedure](../gentle-texels/RESULTS.md#reproducing-the-controlled-comparison) using the [paired shader expressions](terms.json). Supply the native incoming history and old level-one blur, verify both uploads by readback, then capture ordinary warp output and the float32 words. The before comparison uses the bounded blur renderer at 3fa5816 and the archived [native and browser captures](../gentle-tangent/trace-fixed.json).

For the independent ordinary replay use a fresh output directory, the pinned original pack and the seeded projectM executable.

```sh
BASE=verification/classic/gentle-tangent/corpus.json
SELECT=$(python3 -c 'import json,re;print("^(?:"+"|".join(map(re.escape,json.load(open("verification/classic/gentle-product/affected.json"))))+")$")')
python3 verification/native/batch.py "$PACK" "$REF" "$OUT" --baseline "$BASE" --select "$SELECT"
python3 verification/native/closeout.py "$BASE" "$OUT"
```
