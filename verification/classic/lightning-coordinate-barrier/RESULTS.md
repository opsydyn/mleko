# Lightning: a product held rounded in a texture coordinate

_martin - lightning [Goody tunnel artifact tweak]_ failed from frame 90. The [earlier trace of its frame-14 sample](../lightning-sample-coordinate/RESULTS.md) found that the warp's sample `tex2D(sampler_main, uv-zz*.02)` differed at single pixels while its inputs matched. Fusing the coordinate helped _lightning_ but hurt _martin - volcano_, so nothing changed. That trace measured the coordinate only through arithmetic projectM's compiler could fold into it. This round measured it exactly.

projectM computes the coordinate as `uv - round(zz*.02)`, which is the form Mleko already emitted, as `uv - roundedTerm2(zz*.02)`. But Metal contracted that subtraction through `roundedTerm` at a few hundred pixels per lane, so Mleko's coordinate was the fused `fma(-zz, .02, uv)` there. Mleko now writes a product added to or subtracted from a texture coordinate as `fma(x, y, 0)`. That rounds the product exactly as `roundedTerm` intends, and Metal cannot fold it back into the sum.

**_lightning_ now matches at all five checkpoints**, and its history copy matches projectM byte for byte at all 120 frames instead of differing from frame 14. Replaying the 139 importable originals whose shaders change:

- gained 2 passing checkpoints and lost none;
- byte-identical checkpoints rose from 907 to 908, and none was lost;
- mean RGB error over the corpus fell from 0.107497 to 0.103112.

The ledger now records **534 matches, 7 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 90 of lightning: projectM, Mleko and the pixels that differ, before and after](original-frame-90.png)

_Frame 90 of martin - lightning [Goody tunnel artifact tweak]. Left: projectM. Middle: Mleko. Right: the pixels that differ, grey by 1 to 3 levels, red by more, each drawn three pixels wide. Top: before, with 87,561 pixels differing. Bottom: after, with 595, all by 1 to 3 levels._

## Measuring the coordinate

Copies whose warp wrote one value at frame 14 read it exactly. Each wrote `floor(frac(abs(v)*s*float3(q27,q28,q29))*256)/255` at `s` = 1 and `s` = 256, with q27, q28 and q29 holding 1, 256 and 65536. A third copy wrote the sign. Together they give a value's fractional bits from 2^-1 to 2^-32. Scales that are powers of two are exact, so even if the compiler folds them into the arithmetic they cannot change its result. A first attempt that read the exponent through `log2` failed for `zz`, and Mleko does not translate `log2`.

| Value at frame 14           | Pixels where Mleko differs from projectM |
| --------------------------- | ---------------------------------------: |
| `uv.x`, `uv.y`              |                                     0, 0 |
| `zz.x`, `zz.y`              |                                     0, 0 |
| `(uv - zz*.02).x`, `.y`     |                                 472, 545 |
| the sample at `uv`          |                                        0 |
| the sample at `uv - zz*.02` |               2, at (216,26) and (21,43) |

Evaluated in float32 from the exact inputs, `uv - round(zz*.02)` matched projectM's coordinate at 254,965 and 254,812 of 256,000 pixels per lane; the fused form matched at 254,204 and 254,014. The misses of both are at the right edge, where the readout loses bits. At (21,43) the two forms differ, and projectM's value is the rounded one. Mleko's coordinate matched the rounded form at 471 fewer pixels in x and 537 fewer in y; at the pixels examined, it equalled the fused form.

Written as `uv - fma(zz, .02, 0)`, Mleko's coordinate matched projectM's at every pixel in both lanes. Wrapping the product in `roundedTerm` per lane, or twice, still left all 472 and 545.

## Fixture

The [fixture](../../fixtures/displaced-sample-coordinate.milk) is _lightning_ with a composite that shows the history, so every frame compares the warp's feedback. [Fixture measurements](fixture-metrics.json)

| Rule                           | Frames differing of 120 | Pixels differing | First differing frame |
| ------------------------------ | ----------------------: | ---------------: | --------------------: |
| Held in the coordinate, as now |                       0 |                0 |                     — |
| `roundedTerm`, as before       |                     107 |        6,466,353 |                    14 |

The comparison requires byte identity at all five checkpoints.

## Production change

[shader-width.ts](../../../packages/mleko/src/shader-width.ts) rounds a varying product before it is added to or subtracted from another varying term, as `mult0` does. Inside a texture-sample call, a product whose two factors are known at the sum's width is now written `fma(x, y, 0)` instead of `roundedTerm(x * y)`. Both give +0 for a product of −0, so they agree wherever `roundedTerm` held.

The same form for every rounded product changed 222 originals. It also made _lightning_ match, but it lost 15 byte-identical checkpoints and raised _martin - volcano_'s error at frame 60 from 0.115 to 0.377. Elsewhere, then, `roundedTerm`'s weakness gives projectM's result, and those sums need their own measurements. Keeping the change to texture coordinates lost none.

A unit test checks that a product added to or subtracted from a sample's coordinate is held with `fma(x, y, 0)`, and that the same sum outside the call keeps `roundedTerm`. It fails without the change.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Translating every original with and without the change found 139 importable originals whose shaders change. They were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 6 of them. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      533 |      534 |
| Passing checkpoints gained or lost                         |        — |   +2, −0 |
| Byte-identical checkpoints of all 541 importable originals |      907 |      908 |
| Mean RGB error over all 2,705 checkpoints                  | 0.107497 | 0.103112 |
| Mean RGB error over the 695 replayed checkpoints           | 0.358154 | 0.341088 |

Mean RGB error fell at 11 checkpoints and rose at 5, by at most 0.000041, at frame 120 of _martin - Geiss - Psychotic Roulette_. _martin - hardcore mix 1_ became byte-identical at frame 90.

| _lightning_, frame | Before | After |
| -----------------: | -----: | ----: |
|                 30 |  0.005 | 0.001 |
|                 60 |  0.295 | 0.001 |
|                 90 |  2.776 | 0.001 |
|                120 |  8.788 | 0.001 |

The 553 to 595 pixels that still differ at each checkpoint come from the composite, since the history matches. None differs by more than 3 levels.

## What remains

Seven originals still diverge: three first fail at frame 60 and four at frame 90. `roundedTerm` can still be folded through outside texture coordinates, and the 222-original replay shows that there it sometimes gives projectM's result. Which of those sums projectM fuses would have to be measured one at a time.

## Next difference

_shifter - liquid circuitry_'s frame-4 warp was traced next, with the same exact readouts. [A product fused into a sampled variable](../liquid-sampled-compound/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/drain-literal-grouping/corpus.json --select …
python3 verification/native/closeout.py verification/classic/drain-literal-grouping/corpus.json "$BATCH"
```
