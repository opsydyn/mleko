# Lightning: the third lane of a sum of two products

_martin - lightning [Goody tunnel artifact tweak]_ first fails at frame 90 against projectM 4.1.3 on the Apple M4 Pro. A copy whose composite shows the history first differed at frame 3, at one pixel by one level of blue. The difference came from its warp shader:

```hlsl
ret1 = -blur*.1+ crisp*1.1;
```

Mleko rounds each product before the sum, as projectM's `mult0` keeps them. That matched projectM's red and green lanes but not its blue lane, which projectM computes as `fma(crisp, 1.1, -blur*.1)`: the second product fused into the first. projectM's compiler evaluates the three-lane sum as two lanes and one, and fuses only in the one. Mleko now emits the same split for a three-lane sum of exactly two products.

The history copy now first differs at frame 10 instead of frame 3. _lightning_'s error fell at every checkpoint, by about half at frames 30 to 90, but it still fails from frame 90. A [fixture](../../fixtures/third-lane-fusion.milk) matches projectM byte for byte at all five checkpoints. Replaying the 35 importable originals whose translated shaders change gained no checkpoints and lost none:

- byte-identical checkpoints stayed at 898;
- mean RGB error over the corpus fell from 0.121544 to 0.116442.

The ledger still records **532 matches, 9 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 30 of the third-lane fixture: projectM, Mleko and the pixels that differ, before and after](fixture-frame-30.png)

_Frame 30 of the [third-lane fixture](../../fixtures/third-lane-fusion.milk), whose composite writes the low bits of `-blur*.1 + crisp*1.1`. Left: projectM. Middle: Mleko. Right: the pixels that differ, grey by 1 to 3 levels, red by more, each drawn three pixels wide. Top: before, with 129 pixels differing. Bottom: after, with none._

## Where the frames diverged

The history copy differed at one pixel at frame 3 and at one to six pixels in each frame after it, each by one level and mostly in blue. Copies that wrote one intermediate of the warp at frame 3 showed:

- `crisp`, `blur`, the displaced sample `tex2D(sampler_main, uv-zz*.02)`, `noiseVal` and `zz` matched;
- the low bits of `ret1` differed at 10,374 pixels, in the blue lane only.

Copies that evaluated `ret1` in other ways at frame 3:

| `ret1`                                                  | Pixels differing | Lanes that match projectM |
| ------------------------------------------------------- | ---------------: | ------------------------- |
| Both products rounded, then summed, as before           |           10,374 | red, green                |
| `crisp*1.1 - blur*.1`, both rounded                     |           10,374 | red, green                |
| `fma(-blur, .1, crisp*1.1)`                             |           10,498 | red, green                |
| `fma(crisp, 1.1, -blur*.1)`                             |           10,374 | blue                      |
| `-blur*.1 + crisp*1.1` with the order left to Metal     |           10,374 | blue                      |
| Red and green rounded, blue `fma(crisp, 1.1, -blur*.1)` |                0 | all                       |

## Production change

[shader-width.ts](../../../packages/mleko/src/shader-width.ts) emits `vec3f((a + b).xy, fma(x, y, a).z)` for a three-lane sum `a + x*y` in which `a` and `x*y` are both products rounded by the existing rule, and the sum is the whole of its expression or parenthesis. Every other sum keeps its rounding.

The first version split any such sum, also the first two terms of a longer one. Replaying it cost _Geiss - Blur Mix 3_ its byte identity at four checkpoints, in `tex2D(sampler_main, uv).xyz*1 + GetBlur1(uv)*3 + GetBlur2(uv)*0 + GetBlur3(uv)*0`. Restricting the split to a sum of exactly two products left that shader as it was.

A unit test checks the split, and that a longer sum, a difference and a two-lane sum keep every lane rounded. It fails without the change, and when longer sums are split.

## Regression fixture

The [fixture](../../fixtures/third-lane-fusion.milk) keeps _lightning_'s waves and per-frame equations. Its warp mixes the blur and the image as `-blur*.1 + crisp*1.1`, and its composite writes the low bits of the same mix. [Fixture measurements](fixture-metrics.json)

| Rule                          | Frames differing of 120 | Pixels differing | Over 3 levels | Checkpoints differing |
| ----------------------------- | ----------------------: | ---------------: | ------------: | --------------------: |
| Third lane fused, as projectM |                       3 |               16 |            16 |                  none |
| Every lane rounded, as before |                      56 |           10,470 |         1,442 |                30, 90 |

With the change, the fixture differs only at frames 83 to 85. A copy whose composite shows its history differs from projectM at frames 83 and 85 too, under both rules, so those pixels come from the warp's history, not from this sum. It matches projectM byte for byte at all five checkpoints, and the comparison requires byte identity there.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Translating every original with and without the rule found 35 importable originals whose shaders change. They were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 7 of them. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      532 |      532 |
| Passing checkpoints gained or lost                         |        — |   +0, −0 |
| Byte-identical checkpoints of all 541 importable originals |      898 |      898 |
| Mean RGB error over all 2,705 checkpoints                  | 0.121544 | 0.116442 |
| Mean RGB error over the 175 replayed checkpoints           | 0.206635 | 0.127783 |

Mean RGB error fell at 13 checkpoints and rose at one, by 0.000001, at frame 60 of _martin - starfield sectors_. _ORB - Acid Cycle Gas Giant_ fell at all four changed checkpoints, at frame 120 from 0.000184 to 0.000066.

| _lightning_, frame | Before |  After |
| -----------------: | -----: | -----: |
|                 30 |  0.057 |  0.029 |
|                 60 |  2.003 |  0.890 |
|                 90 | 11.958 |  6.263 |
|                120 | 21.159 | 14.197 |

## What remains

_lightning_ still fails from frame 90. Its history copy first differs at frame 10, and its composite still differs at single pixels from frame 1, as the [composite-polar round](../lightning-composite-polar/RESULTS.md) described. Nine originals still diverge: four first fail at frame 60 and five at frame 90.

## Next difference

The history copy's frame-10 difference was traced next. It came from the darkened centre, not the warp. [The darkened centre as projectM's triangle fan](../lightning-darkened-centre/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/mucus-uniform-products/corpus.json --select …
python3 verification/native/closeout.py verification/classic/mucus-uniform-products/corpus.json "$BATCH"
```
