# Mucus cervix: a noise term fused into the sampled gradient

After [a stored product held before a constant scales it](../mucus-stored-factor/RESULTS.md), _martin - mucus cervix_ failed only at frame 120 against projectM 4.1.3 on the Apple M4 Pro. A copy whose composite shows the history first differed at frame 16, at two pixels where `ret` lands on a half-level tie and the two renderers round to different sides. The warp builds its displacement `zz` from two luminance gradients, each with a noise term added:

```hlsl
dx = lum(GetPixel(uv3+hor) - GetPixel(uv3-hor));
dy = lum(GetPixel(uv3+ver) - GetPixel(uv3-ver));
dx *=1; dy *= 1;;
float f1 = .15+.1*q28;
dx += f1*(tex2D(sampler_noise_hq,uv4).x-.5);
dy += f1*(tex2D(sampler_noise_hq,uv4).y-.5);
```

projectM fuses each noise term into the gradient as one multiply-add. Widmo already fused a product into a scalar that holds a sampled value, but not when a factor is itself a sum, as `noise - .5` is, so it rounded the product first. It now fuses such a product when neither factor is a literal, which is how projectM's translation tells its products apart.

**_mucus cervix_ now matches projectM at all five checkpoints**, byte for byte at frame 90, and its error at frame 120 fell from 7.393 to 0.018. A [fixture](../../fixtures/sampled-noise-color.milk) matches projectM byte for byte at all 120 frames. Only _mucus cervix_'s import changes, and replaying it:

- gained 1 passing checkpoint and lost none;
- byte-identical checkpoints rose from 1006 to 1007;
- mean RGB error over the corpus fell from 0.032463 to 0.029672.

The ledger now records **538 matches, 3 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 90 of mucus cervix: projectM, Widmo and the pixels that differ, before and after](original-frame-90.png)

_Frame 90 of martin - mucus cervix. Left: projectM. Middle: Widmo. Right: the pixels that differ, grey by 1 to 3 levels, red by more, each drawn three pixels wide. Top: before, with 13,775 pixels differing, 2,725 of them by more than three levels. Bottom: after, with none._

## Measuring the gradient

Copies of the history copy read values exactly, as earlier rounds did. Each wrote bits 2^-1 to 2^-32 of a value's magnitude, and its sign, at frame 15. The final `ret` and `ret1` differed in their last bits at about 60,000 pixels. `crisp`'s two samples, their mean and `color` matched projectM at every pixel. `length(zz)` differed at 53,395 pixels, and `zz.x` and `zz.y` at 71,336 and 65,992.

Each part of `dx` matched: the three lanes of the sample difference, their `lum`, the noise sample and `f1`. Over the 136,958 pixels whose values read exactly, `fma(f1, noise - .5, lum)` gave projectM's `dx` at 133,561 and Widmo's at 97,204, and `lum + round(f1*(noise - .5))` gave Widmo's at 133,599 and projectM's at 97,227. With both noise terms fused, `zz` and `length(zz)` matched projectM at every pixel at frame 15.

An [earlier round](../mucus-uniform-products/RESULTS.md) had found the same fusion, but then the displacement still differed from frame 7 and the noise terms changed nothing visible. The [sampled compound sum](../liquid-sampled-compound/RESULTS.md) had excluded factors that are sums, because fusing them in originals such as _Flexi - predator-prey-spirals_' `ret += (noise - 0.5)*0.04` made some originals better and others worse. Those products carry a literal factor, which projectM's translation does not keep behind `mult0`'s zero test; `f1*(noise - .5)` carries none.

## Fixture

The [fixture](../../fixtures/sampled-noise-color.milk) is _mucus cervix_ with its final `ret` replaced, every frame, by bits 2^-25 to 2^-32 of `zz.x` and `zz.y` and bits 2^-17 to 2^-24 of `color.y`, and a composite that shows the history. Its `color` reads `.9+.1*_qd`, with `q13` to `q16` set each frame to the cosines that `roam_cos` holds, for the reason given under [What remains](#what-remains). [Fixture measurements](fixture-metrics.json)

| Rule                          | Frames differing of 120 | Pixels differing | First differing frame |
| ----------------------------- | ----------------------: | ---------------: | --------------------: |
| Noise term fused, as now      |                       0 |                0 |                     — |
| Noise term rounded, as before |                     119 |       29,825,278 |                     2 |

The comparison requires byte identity at all five checkpoints.

| _mucus cervix_ history copy | Frames differing of 120 | Pixels differing | First differing frame |
| --------------------------- | ----------------------: | ---------------: | --------------------: |
| Before                      |                     105 |        3,114,212 |                    16 |
| After                       |                      90 |            3,179 |                    16 |

Neither differs anywhere by more than three levels.

## Production change

In [milk-shader.ts](../../../packages/widmo/src/milk-shader.ts), a compound sum or difference of a varying product into a scalar lane that holds a sampled value is written `v = fma(x, y, v)` when one factor is a sum, provided neither factor is a literal. A product with a literal factor keeps its rounded form, as before.

A unit test checks the fused sum and difference in _mucus cervix_'s form. It checks that a product with a literal factor, and a variable holding no sampled value, keep the product rounded. It fails without the change.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Comparing every original's import with and without the change, with the asset paths equal, found one whose output changes: _mucus cervix_. It was replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      537 |      538 |
| Passing checkpoints gained or lost                         |        — |   +1, −0 |
| Byte-identical checkpoints of all 541 importable originals |     1006 |     1007 |
| Mean RGB error over all 2,705 checkpoints                  | 0.032463 | 0.029672 |

| _mucus cervix_, frame | Before | After |
| --------------------: | -----: | ----: |
|                    30 |  0.002 | 0.002 |
|                    60 |  0.019 | 0.000 |
|                    90 |  0.156 |     0 |
|                   120 |  7.393 | 0.018 |

## What remains

Three originals still diverge, all first failing at frame 90: _ORB - Inferno_, _ORB - Quicksand_ and _martin - gentle happiness_.

_mucus cervix_'s history copy still differs at two pixels at frame 16, through `color = .9+.1*roam_cos`. projectM computes `roam_cos` on the CPU and passes it as a uniform; Widmo computes it in the shader. Written to the image, its bits 2^-18 to 2^-25 differed from projectM's at 11 of the first 60 frames, by one or two units, while bits 2^-10 to 2^-17 matched. Holding `.1*roam_cos` before adding `.9` happened to cancel that and moved the copy's first difference to frame 101. With `q13` to `q16` in place of `roam_cos`, projectM fused `.9+.1*_qd` at every frame from 2 to 20, so the hold was dropped.

## Next difference

The roaming vectors were computed on the CPU next, as projectM does, with `color`'s stored sum held before `.05` scales it; _mucus cervix_'s history copy then first differed at frame 101. [Roaming vectors computed on the CPU, and a stored sum held](../mucus-roam-vectors/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/mucus-stored-factor/corpus.json --select …
python3 verification/native/closeout.py verification/classic/mucus-stored-factor/corpus.json "$BATCH"
```
