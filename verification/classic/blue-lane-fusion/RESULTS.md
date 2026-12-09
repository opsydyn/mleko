# The noise product fused into blue

_Flexi - predator-prey-spirals [stahlregens gelatine finish]_ passed against projectM 4.1.3, but it carried the most error of any passing original after _Goody - Vertigo_: 0.567 at frames 90 and 120. Its warp adds dithering noise to the colour, as `ret += (tex2D(sampler_noise_lq, dither_uv).xyz-0.5)*0.04`, and the next statement, `ret -= ret.yzx*0.1 - 0.04`, reads the colour again. projectM rounds that noise product before adding it in red and green, and fuses it into the sum in blue. Widmo rounded it in all three. Widmo now does as projectM does, in a three-lane sum that a later statement reads.

**The stored image of _predator-prey-spirals [stahlregens gelatine finish]_ now matches projectM byte for byte at all 120 frames, and its error at frame 90 fell from 0.567 to 0.00001.** _Flexi - predator-prey-spirals_, which has the same warp, is now byte-identical at four of five checkpoints. Byte-identical checkpoints across the corpus rose from 1043 to 1046, and mean RGB error over the corpus fell from 0.010973 to 0.010420.

The ledger still records **539 matches, 2 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json) · [Measurements](measurements.json)

![Frame 60 of predator-prey-spirals: projectM, Widmo and the pixels that differ, before and after](frame-60-differences.png)

_Frame 60 of Flexi - predator-prey-spirals [stahlregens gelatine finish]. Left: projectM. Middle: Widmo. Right: pixels that differ, red where Widmo is brighter and blue where it is darker, at full colour from four levels. Top: before, with 61,831 pixels differing. Bottom: after, with 5 differing, each by one level, all in the composite._

## The first difference

The original differs from frame 1, at 7 pixels. Its composite draws relief from gradients of the image and its blurs, so a copy whose composite shows the stored image at its texel centres was traced instead. That copy first differs at frame 2, at 5 pixels, each one level apart in blue, and the warp's feedback spreads them to 23,265 pixels by frame 60.

## Reading the warp

Copies of that copy wrote values from the warp bit-exactly from frame 2, each read at two scales for 32 fractional bits. At frame 2, of 256,000 pixels:

| Value                                  | Pixels differing |
| -------------------------------------- | ---------------: |
| `GetPixel(uv_z).z`, `GetBlur3(uv_z).z` |                0 |
| `tex2D(sampler_noise_lq, dither_uv).z` |                0 |
| `ret.x` before the last statement      |                0 |
| `ret.z` before the last statement      |           21,024 |
| `ret.z` after the last statement       |            9,093 |

Every input to blue agreed, and so did red. Blue differed after the noise sum.

## The grouping

With `a` the sampled image, `b` the blur and `n` the noise, blue before the last statement fitted these float32 forms at 62,964 interior pixels:

| Form                                                                        | projectM | Widmo before |
| --------------------------------------------------------------------------- | -------: | -----------: |
| `round(a − round((a − b)·0.02)) + round((n − 0.5)·0.04)`, as Widmo wrote it |   57,578 |       62,800 |
| `fma(n − 0.5, 0.04, round(a − round((a − b)·0.02)))`                        |   62,799 |       57,579 |
| `fma(n − 0.5, 0.04, fma(−(a − b), 0.02, a))`                                |   62,670 |       57,462 |

projectM fuses the noise product into blue. Fusing it in all three lanes made blue exact, but red and green then differed at 20,905 and 20,702 pixels, where they had matched. Fusing it in blue alone made every lane exact before and after the last statement, and the stored image byte-identical at all 120 frames.

## Where it applies

The rule as first written fused blue in every three-lane sum of a sampled colour and a product of a sum and a literal. Replaying the 16 originals it changed gained 3 byte-identical checkpoints and lost 3. In both _Flexi + fiShbRaiN - witchcraft_ originals the same noise sum is the warp's last write, and their error rose from about 0 to 0.014; there projectM rounds all three lanes. Requiring a later statement to read the colour left 14 originals. Of those, _Geiss - Skin Dots Multi-layer 3_ lost 2 byte-identical checkpoints through `ret += (ret - GetBlur2(uv))*0.3`, whose factor reads the colour itself, a form the scalar rule also leaves unmeasured. Excluding it left the 9 originals replayed below, none worse.

## Production change

In [milk-shader.ts](../../../packages/widmo/src/milk-shader.ts), a compound sum into a three-lane variable that holds sampled lanes, whose product has a literal factor and a factor that is a sum, neither reading the variable, and which a later statement reads, now adds the rounded product in red and green and fuses it in blue. Two- and four-lane sums are unmeasured and keep the rounded product.

Unit tests check the emitted lanes, and that the last write, a factor reading the colour, and two- and four-lane sums keep the rounded product. Removing either exclusion fails them.

## Fixture

The [fixture](../../fixtures/blue-lane-fusion.milk) is _predator-prey-spirals [stahlregens gelatine finish]_ with its composite replaced by `ret = tex2D(sampler_main, uv - 0.5*texsize.zw).xyz`. A browser test compares Widmo's frame 30 with [projectM's](fixture/30.png) and requires every pixel to be equal. It passes with the change and fails without it, at 1,724 pixels. [Fixture measurements](fixture-metrics.json)

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. The 9 importable originals whose translation changes were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Six were unchanged. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      539 |      539 |
| Passing checkpoints gained or lost                         |        — |   +0, −0 |
| Byte-identical checkpoints of all 541 importable originals |     1043 |     1046 |
| Mean RGB error over all 2,705 checkpoints                  | 0.010973 | 0.010420 |

| Original                                                      | Worst checkpoint before |    After |
| ------------------------------------------------------------- | ----------------------: | -------: |
| _Flexi - predator-prey-spirals [stahlregens gelatine finish]_ |                   0.567 |  0.00001 |
| _Flexi - predator-prey-spirals_                               |                   0.076 | 0.000001 |
| _Rovastar + Geiss - Snapshot Of Space (LSB mix)_              |                   0.026 |    0.026 |

_Snapshot Of Space_'s error at frame 30 fell from 0.00925 to 0.00919.

## What remains

The composite of _[stahlregens gelatine finish]_ still differs at 1 to 16 pixels a frame, none by more than three levels, over a stored image that matches. Why projectM's compiler fuses only blue, and only when the colour is read again, was not found; the rule follows the measurements and leaves other shapes as they were.

## Next difference

_Eo.S.+Phat Speak with the orb_rotation_mix_time_mod_, the passing original with the next most remaining error, was traced next. projectM divides by the warp's stretch in its vertex shader, where Widmo multiplied by a rounded reciprocal, and its `max`, `min` and `sign` turn a NaN into a finite value, where Widmo's kept it. Widmo now does both, and 75 originals that set a stretch came closer to projectM. [NaN in max and sign, and the stretch divided](../orb-nan-stretch/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/init-clock/corpus.json --select '/(?:Flexi - predator-prey-spirals|…)\.milk$'
python3 verification/native/closeout.py verification/classic/init-clock/corpus.json "$BATCH"
```

A warp readout copy adds `q20=above(frame,0.5); q12=1; q13=256; q14=65536;` to the frame equations and ends the warp with `ret = lerp(ret, floor(frac((v)*float3(q12,q13,q14))*256)/255, q20);`.
