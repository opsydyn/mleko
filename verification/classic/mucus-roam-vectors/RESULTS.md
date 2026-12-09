# Mucus cervix: roaming vectors computed on the CPU, and a stored sum held

After [a noise term fused into the sampled gradient](../mucus-sampled-noise/RESULTS.md), _martin - mucus cervix_ matched projectM 4.1.3 at all five checkpoints, but its history copy still differed from frame 16, through `color = .9+.1*roam_cos`. projectM computes `roam_cos`, `roam_sin`, `slow_roam_cos` and `slow_roam_sin` on the CPU each frame and passes them as uniforms:

```cpp
m_shader.SetUniformFloat4("_c8", {0.5f + 0.5f * cosf(floatTime * 0.329f + 1.2f),
                                  0.5f + 0.5f * cosf(floatTime * 1.293f + 3.9f), …
```

Widmo evaluated the same formula in the shader, and the GPU's cosine missed projectM's in the last bits at about one frame in five. Widmo now computes the sixteen values on the CPU, in float32, with the angle fused as the reference build fuses it, and with the sine and cosine of macOS's `__sincosf_stret`, which Widmo already models bit for bit.

With exact roaming vectors, _mucus cervix_'s history copy differed from frame 1. Its `.05*color` term differed at every pixel: Metal folded the literal into `color`'s stored sum, as `.045 + .005*roam_cos`, where projectM keeps `color` rounded. Widmo now also holds a stored sum of uniforms and literals that has a literal term before a literal scales it. Last round's trial hold on `.1*roam_cos` had only offset the inexact cosine against this fold.

**_mucus cervix_ is now byte-identical to projectM at frames 30, 60 and 90, and differs at one pixel, by one level, at frames 1 and 120.** Its history copy first differs at frame 101, at 11 pixels over 120 frames. Two [fixtures](#fixtures) match projectM byte for byte at all 120 frames. Replaying the 23 importable originals whose shaders read the roaming vectors:

- gained and lost no passing checkpoints;
- byte-identical checkpoints rose from 1007 to 1011: six gained, and _Goody - The Shakes_ lost frames 1 and 30 by one pixel each;
- mean RGB error fell at 10 checkpoints and rose at 2;
- mean RGB error over the corpus fell from 0.029672 to 0.029664.

The ledger still records **538 matches, 3 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 120 of mucus cervix: projectM, Widmo and the pixels that differ, before and after](original-frame-120.png)

_Frame 120 of martin - mucus cervix. Left: projectM. Middle: Widmo. Right: the pixels that differ, grey by 1 to 3 levels, red by more, each drawn three pixels wide. Top: before, with 1,112 pixels differing, 331 of them by more than three levels. Bottom: after, with one._

## Measuring the roaming vectors

A warp that wrote bits 2^-10 to 2^-25 of `roam_cos.y` matched projectM's bits 2^-10 to 2^-17 at every frame, and differed in bits 2^-18 to 2^-25 at 11 of the first 60 frames, by one or two units. At capture frame _f_, both renderers' time is (_f_ + 1)/60 in float32. Against those 60 frames, `0.5f + 0.5f*cosf(fma(t, 1.293f, 3.9f))` gave projectM's bits at all 60, and the same with the angle rounded before the sum at 55. The GPU's own cosine gave 49. The reference build's compiler contracts the angle into a fused multiply-add, and computes each sine and cosine pair of one angle with one `__sincosf_stret` call; the two cosines agreed at all 60 frames.

## Measuring the stored sum

With the roaming vectors exact, copies of the history copy read values exactly at frame 1. `roam_cos.y`, `color.y` and `crisp` matched projectM at every pixel, and `.05*color - length(zz)*.3` differed at every pixel. Last round, at frame 15, the `.05*color` implied by Widmo's colour term had been `.045 + .005*roam_cos` at nearly every pixel, and projectM's `round(.05*color)`. Holding `color` before `.05` scales it moved the history copy's first difference from frame 1 to frame 101.

## Fixtures

The [roaming-vector fixture](../../fixtures/roam-vectors.milk) writes bits 2^-18 to 2^-25 of three lanes from its warp and three from its composite. The [stored-sum fixture](../../fixtures/stored-constant-sum.milk) stores `color = .9+.1*roam_cos` and writes the low bits of `.05*color`; its "before" computes the roaming vectors on the CPU without holding the sum. [Fixture measurements](fixture-metrics.json)

| Fixture and rule                              | Frames differing of 120 | Pixels differing | First differing frame |
| --------------------------------------------- | ----------------------: | ---------------: | --------------------: |
| Roaming vectors on the CPU, as now            |                       0 |                0 |                     — |
| Roaming vectors in the shader, as before      |                     111 |       20,352,000 |                     1 |
| Stored sum held, as now                       |                       0 |                0 |                     — |
| Stored sum folded with the literal, as before |                      42 |       10,752,000 |                     9 |

The comparison requires byte identity at all five checkpoints.

| _mucus cervix_ history copy      | Frames differing of 120 | Pixels differing | First differing frame |
| -------------------------------- | ----------------------: | ---------------: | --------------------: |
| Before                           |                      90 |            3,179 |                    16 |
| Roaming vectors on the CPU alone |                     120 |       13,980,921 |                     1 |
| After, with the stored sum held  |                       7 |               11 |                   101 |

## Production change

[shader-inputs.ts](../../../packages/widmo/src/shader-inputs.ts) computes the four roaming vectors from the frame's float32 time, with `fma32` and `sincosf` from [float32.ts](../../../packages/widmo/src/float32.ts). [legacy.ts](../../../packages/widmo/src/legacy.ts) reserves sixteen slots of the frame data when a warp or composite shader reads one of them and fills them each frame, and [legacy-gpu.ts](../../../packages/widmo/src/legacy-gpu.ts) reads them there instead of evaluating the formula.

[milk-shader.ts](../../../packages/widmo/src/milk-shader.ts) marks a top-level local assigned a sum of uniforms and literals with a literal term, and [shader-width.ts](../../../packages/widmo/src/shader-width.ts) observes it before a literal scales it. A sum without a literal term, a varying sum and a varying scale are left as written.

One unit test checks the slots, the shader's reads of them and `roam_cos.y`'s measured bits at four frames where the shader's cosine missed. It fails without the change. Another checks the held sum in _mucus cervix_'s form and a scalar one, and that the three other forms are left alone. It fails without the change.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Comparing every original's translated stages and frame-data size with and without the change found 23 importable originals whose output changes: all those whose shaders read a roaming vector. The stored-sum hold changes none beyond them. They were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 7 of them. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      538 |      538 |
| Passing checkpoints gained or lost                         |        — |   +0, −0 |
| Byte-identical checkpoints of all 541 importable originals |     1007 |     1011 |
| Mean RGB error over all 2,705 checkpoints                  | 0.029672 | 0.029664 |

These checkpoints became byte-identical: _mucus cervix_ at frames 30 and 60, _martin - ghost city_ at 30, _martin - organic light_ at 30 and 90, and _Stahlregen & Eo.S + Geiss + ORB + Phat - Fruitsticks_ at 90.

The first replay computed the roaming vectors on the CPU without the stored-sum hold. It lost 3 passing checkpoints, all _mucus cervix_'s, which then differed from frame 1.

## What remains

Three originals still diverge, all first failing at frame 90: _ORB - Inferno_, _ORB - Quicksand_ and _martin - gentle happiness_.

_Goody - The Shakes_ differs at one pixel at frames 1 and 30, by two levels and one. It reads `roam_cos` in a noise coordinate, `uv_orig*aspect.xy*.25+.1*roam_cos+.1*time`, and in `0.5-roam_cos.xy*0.15`. _mucus cervix_'s history copy next differs at frame 101, and its composite at one pixel at frame 1, which this round did not change.

## Next difference

_martin - gentle happiness_ was retraced next: its classic wave crossed a row midway between two pixel centres, where projectM's flipped rows light the other column, and centered-spiro lines now draw flipped. It matches at all five checkpoints. [Centered-spiro lines drawn in projectM's flipped frame](../gentle-spiro-rows/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/mucus-sampled-noise/corpus.json --select …
python3 verification/native/closeout.py verification/classic/mucus-sampled-noise/corpus.json "$BATCH"
```
