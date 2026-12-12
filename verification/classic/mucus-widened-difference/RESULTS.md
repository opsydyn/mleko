# Mucus cervix: a vector less a widened scalar in a compound sum

_martin - mucus cervix_ fails from frame 60 against projectM 4.1.3 on the Apple M4 Pro. A copy whose composite shows the history first differed at frame 7, at 3 pixels by one level, from its warp. Most of that difference came from one line:

```hlsl
crisp += .05*color - length(zz)*.3;
```

projectM's translation writes the scalar term as a vector, and its compiler adds the whole difference to `crisp`:

```glsl
(crisp += (mult0(vec3 (float(0.05)),color) - vec3 (mult0(length(zz),float(0.3)))));
```

Widmo translated the line as `crisp += a - b`, and Metal added `a` to `crisp` before subtracting `b`. The translator now emits `crisp = crisp + roundedRgb(a - b)` for a compound sum whose value is a vector less a widened scalar, so the difference is computed first.

_mucus cervix_ still fails from frame 60, from two further differences in its warp described below. _martin - lightning [Goody tunnel artifact tweak]_, whose `crisp += noiseVal*.12 - 0.01*pow(abs(1-rad),4)` has the same form, now passes at frame 60 and first fails at frame 90. Replaying the 2 importable originals whose translated shaders change gained 1 checkpoint and lost none:

- byte-identical checkpoints stayed at 898;
- mean RGB error over the corpus fell from 0.123059 to 0.121508.

The ledger still records **532 matches, 9 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 90 of the widened-difference fixture: projectM, Widmo and the pixels that differ, before and after](fixture-frame-90.png)

_Frame 90 of the [widened-difference fixture](../../fixtures/widened-difference-sum.milk). Left: projectM. Middle: Widmo. Right: the pixels that differ, grey by 1 to 3 levels, red by more, each drawn three pixels wide. Top: before, with 85 pixels differing. Bottom: after, with none._

## Where the frames diverged

The history copy differed at frame 7, while its composite differed at single pixels at frames 1 and 2 that do not feed back. Copies that wrote one intermediate of the frame-7 warp showed:

- the noise sample, the luminance differences, `color` and `(crisp + crisp2)*.5` matched;
- the low bits of `dx` and `dy` differed at 70,806 pixels, and `length(zz)` with them;
- the warp coordinate after its displacement `uv.xy -= float2(h1,h2)*texsize.zw*(8+6*q11)` differed at 690 pixels.

`dx` and `dy` matched once the compound sum `dx += f1*(tex2D(sampler_noise_hq,uv4).x-.5)` was fused into one multiply-add. With that fusion in place, computing the crisp line's difference before adding it fixed the history at frame 7. The history copy then first differed at frame 8, at one pixel. Written out as `(crisp + a) - b`, the line left the low bits of `crisp` different at 44,000 pixels at frame 7, and with the difference first at 15,730, which this round did not trace further.

| Original, frame 30 | Mean RGB error | Pixels changed |
| ------------------ | -------------: | -------------: |
| Before             |          1.012 |         1.287% |
| Difference first   |          0.539 |         0.689% |

## Rules not adopted

Fusing every compound sum with a product that reads a texture and has no literal factor, as `dx`'s is, changed 10 originals. Their mean RGB error rose at 11 checkpoints, two lost byte identity, and _mucus cervix_ moved by less than 0.001. `dive`'s `uv -= (…)*(lum(GetPixel(uv))-0.4)` and _FractalDrop (Triple Mix)_'s `ret += (tex2D(…)-0.5)/256.0*12*saturate(…)` match projectM better with the product rounded.

Computing the difference first in every compound sum of two terms changed 27 originals. It helped _mucus cervix_ and _lightning_, but it raised error in _martin - axon3_ (`crisp += .015 - length(zz)*blur/2`), _martin - deep blue_ (`crisp += .08*mus - length(zz)*blur`, two vectors) and _Flexi - mindblob 2.0_ (`my_uv += uv - (…)*0.03`), which lost byte identity at frame 120. Only the two presets that subtract a widened scalar improved, so the rule keeps to that form.

## Production change

[shader-width.ts](../../../packages/widmo/src/shader-width.ts) marks a vector less a scalar that is not a literal. [milk-shader.ts](../../../packages/widmo/src/milk-shader.ts) adds or subtracts such a value as a whole in a compound sum, observed through its bits so Metal cannot regroup it.

A unit test checks the grouped forms for `+=` and `-=`. It also checks that terms of one width, a literal first term, a sum and a single lane keep the compound sum. It fails without the change.

## Regression fixture

The [fixture](../../fixtures/widened-difference-sum.milk) is _mucus cervix_ without its displacement line and its two noise sums, with a composite that shows the history. [Fixture measurements](fixture-metrics.json)

| Rule                               | Frames differing of 120 | Pixels differing | Over 3 levels | Checkpoints differing |
| ---------------------------------- | ----------------------: | ---------------: | ------------: | --------------------: |
| Difference first, as projectM      |                       6 |                7 |             0 |                  none |
| Vector term added first, as before |                     101 |            5,271 |             0 |            30, 60, 90 |

With the change, the fixture still differs at one or two pixels, by at most 3 levels, at frames 15 and 68 to 72, and matches at the next frame each time. It matches projectM byte for byte at all five checkpoints, and the comparison requires byte identity there.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Translating every original with and without the rule found 2 importable originals whose shaders change. They were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for both. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      532 |      532 |
| Passing checkpoints gained or lost                         |        — |   +1, −0 |
| Byte-identical checkpoints of all 541 importable originals |      898 |      898 |
| Mean RGB error over all 2,705 checkpoints                  | 0.123059 | 0.121508 |
| Mean RGB error over the 10 replayed checkpoints            | 5.725730 | 5.306131 |

Mean RGB error fell at all 8 changed checkpoints.

| Checkpoint | _lightning_, before |  After | _mucus cervix_, before | After |
| ---------: | ------------------: | -----: | ---------------------: | ----: |
|         30 |               0.075 |  0.057 |                  1.012 | 0.539 |
|         60 |               2.561 |  2.003 |                  4.924 | 4.890 |
|         90 |              13.952 | 11.958 |                  4.773 | 4.742 |
|        120 |              22.220 | 21.159 |                  7.741 | 7.713 |

## What remains

_mucus cervix_ still fails from frame 60. Its warp still differs in two places: in `dx` and `dy`, which projectM fuses into one multiply-add where a general rule made other originals worse, and in its displacement through `h1 = cos(zz.y*q1)*sin(-zz.y)`, at 690 pixels at frame 7. Nine originals still diverge: four first fail at frame 60 and five at frame 90.

## Next difference

The displacement through `h1` and the noise sums were traced next. [q variables as uniforms in product chains](../mucus-uniform-products/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/spiral-sampled-fusion/corpus.json --select …
python3 verification/native/closeout.py verification/classic/spiral-sampled-fusion/corpus.json "$BATCH"
```
