# Pineal Massage: a literal subtracted from the sampled term first

_Hexcollie, Flexi, ORB, Eo.S. n DaNOnE - Pineal Massage [5 minute composite quickshot]_ passed against projectM 4.1.3, but after _Goody - Vertigo_ it carried the most error of any passing original: 0.711 at frame 90, with 15,015 pixels more than three levels apart. Its warp computes blue as `t − (t − b)·0.02 − 0.008`, plus noise, where `t` is the image and `b` the third blur at the same point. projectM's compiler evaluates that as `(t − 0.008) − (t − b)·0.02`, and Widmo kept the order as written. Widmo now groups it as projectM does.

**_Pineal Massage_'s error at frame 90 fell from 0.711 to 0.015, and no checkpoint is above 0.02.** Its warp's blue matches projectM byte for byte at frame 3, where it first differed. Replaying every importable original changed the translation of 14. Twelve came closer to projectM at every checkpoint where they changed, and none lost a byte-identical checkpoint. Byte-identical checkpoints rose from 1107 to 1126, and mean RGB error over the corpus fell from 0.009825 to 0.008288.

The ledger still records **539 matches, 2 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json) · [Measurements](measurements.json)

![Frame 90 of Pineal Massage: projectM, Widmo and the pixels that differ, before and after](frame-90-differences.png)

_Frame 90 of Hexcollie, Flexi, ORB, Eo.S. n DaNOnE - Pineal Massage. Left: projectM. Middle: Widmo. Right: pixels that differ, red where Widmo is brighter and blue where it is darker, at full colour from four levels. Top: before, with 113,568 pixels differing. Bottom: after, with 1,218._

## The first difference

The preset's warp writes each channel separately. Red is the image less its blur. Green samples the image at a Julia step, `u² + c`, of the centred coordinate. Blue samples the image at `uv_bg`, a coordinate nudged by the blur's gradient and by noise, then subtracts a fiftieth of the image less its third blur, subtracts 0.008 and adds noise. The composite displaces and recolours that image.

A copy whose composite shows the stored image at its texel centres first differed at frame 3, at 17 pixels by one level, in green and blue. Readouts of the warp at frame 3, each written bit-exactly at two scales, matched projectM at every pixel for `uv_bg`, the image and third-blur samples there, the noise sample and the Julia coordinate. Blue itself differed at 29,783 pixels.

## projectM's grouping

From the readouts of `t`, `b` and the noise `n`, each float32 grouping of blue's line was evaluated and compared with the readout of blue, at the 190,899 pixels whose inputs match in both renderers:

| Grouping                                    | Matches projectM at the 26,637 differing pixels |
| ------------------------------------------- | ----------------------------------------------: |
| `(t − 0.008) − round((t − b)·0.02)`         |                                          26,637 |
| `fma(b − t, 0.02, t − 0.008)`               |                                          25,999 |
| `fma(−(t − b), 0.02, t) − 0.008`            |                                           3,026 |
| `t − round((t − b)·0.02) − 0.008`, as Widmo |                                           2,740 |

The first reproduces projectM at all 190,899 pixels. projectM's compiler moves the literal to the sampled term before the product, as an earlier round found for `c + x·y + t` in _cope - the drain to heaven_.

## Production change

In [shader-width.ts](../../../packages/widmo/src/shader-width.ts), a scalar sampled term plus or less a rounded varying product, followed by a literal, is emitted as the term and the literal held together, less the product: `t − x·y − c` becomes `round(t − c) − round(x·y)`. A unit test checks the emitted grouping and that a literal ahead of the term keeps the sum as written. It failed without the change.

## Fixture

The [fixture](../../fixtures/literal-first.milk) is _Pineal Massage_ with the stored image shown at its texel centres and, from frame 3, blue written bit-exactly from its second byte. A browser test compares Widmo's frame 3 with [projectM's](fixture/3.png) and requires every pixel to be equal. It passes with the change and fails without it, at 30,035 pixels. [Fixture measurements](fixture-metrics.json)

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. All 541 importable originals were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. The change alters the translation of 14; 12 rendered differently, and _Flexi - infused with the spiral_ and _fiShbRaiN + Flexi - witchcraft unleashed_ rendered as before. Each of the 12 is lower or unchanged at every checkpoint. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      539 |      539 |
| Passing checkpoints gained or lost                         |        — |   +0, −0 |
| Byte-identical checkpoints of all 541 importable originals |     1107 |     1126 |
| Mean RGB error over all 2,705 checkpoints                  | 0.009825 | 0.008288 |

| Original                                                                                | Worst checkpoint before |    After |
| --------------------------------------------------------------------------------------- | ----------------------: | -------: |
| _Hexcollie, Flexi, ORB, Eo.S. n DaNOnE - Pineal Massage [5 minute composite quickshot]_ |                   0.711 |    0.019 |
| _Flexi, Stahlregen, Nitorami + Shifter - shader authoring motivation set_               |                   0.286 | 0.000005 |
| _Flexi, Phat, Zylot + Eo.S - work with lines of code_                                   |                   0.261 |   0.0012 |
| _Hexcollie + Flexi - Faceless Frog [rmx]_                                               |                   0.229 |        0 |
| _Stahlregen + Flexi - psychotic flower gelatine burst_                                  |                   0.226 |   0.0001 |
| _Flexi - the distant point between_                                                     |                   0.148 |    0.139 |
| _Flexi - gold plated maelstrom of chaos [mirrorized]_                                   |                   0.131 |   0.0004 |
| _Flexi - gold plated maelstrom of chaos_                                                |                   0.109 |        0 |

_Faceless Frog_, _gold plated maelstrom of chaos_ and _fiShbRaiN + Flexi - stitchcraft_ became byte-identical at all five checkpoints.

## What remains

_Pineal Massage_'s stored image still differs from frame 3 at 10 pixels, each by one level in green. Green samples the image at the Julia coordinate, which matches projectM at every pixel. Its readout differed at 46 pixels before this change, 21 of them sampling outside the texture, where the clamp applies. Rounding or fusing either part of the Julia step only raised that count. The difference lies in the filtered sample itself.

## Next difference

_Flexi - working with infinity_, the passing original with the next most remaining error, was traced next. It samples the blur around a Julia step offset by a constant, and projectM rounds the step's product lane before the offset while folding the offset into its plain lane's literal. Widmo now does the same, and the original's stored image matches projectM at all 120 frames. [The Julia step's lanes before an offset](../julia-lanes/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/orb-nan-stretch/corpus.json --full
python3 verification/native/closeout.py verification/classic/orb-nan-stretch/corpus.json "$BATCH"
```

A warp readout copy adds `q20=above(frame,1.5); q12=1; q13=256; q14=65536;` to the frame equations and ends the warp with `ret = lerp(ret, floor(frac((v)*float3(q12,q13,q14))*256)/255, q20);`, at scales 1 and 256.
