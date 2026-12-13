# Speak with the orb: NaN in max and sign, and the stretch divided

_Eo.S.+Phat Speak with the orb_rotation_mix_time_mod_ passed against projectM 4.1.3, but after _Goody - Vertigo_ it carried the most error of any passing original: 0.757 at frame 30, with 6,017 pixels more than three levels apart. Two differences in how Mleko computes the warp caused it. Its per-pixel equations set the stretch from `log(sqrt(2) - rd)`, which is NaN at a corner, and projectM's `max` and `sign` turn that NaN into a finite stretch where Mleko's kept it. And projectM divides by the stretch in its vertex shader, where Mleko multiplied by a reciprocal it had rounded on the CPU. Mleko now does both as projectM does.

**The error of _Speak with the orb_ at frame 30 fell from 0.757 to 0.0006, with no pixel more than one level apart.** Without its motion vectors, its stored image matches projectM byte for byte at all 120 frames. Replaying every importable original changed 75, all of them originals that set a stretch, and lowered the total error of every one. Byte-identical checkpoints rose from 1046 to 1107, and mean RGB error over the corpus fell from 0.010420 to 0.009825.

The ledger still records **539 matches, 2 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json) · [Measurements](measurements.json)

![Frame 30 of Speak with the orb: projectM, Mleko and the pixels that differ, before and after](frame-30-differences.png)

_Frame 30 of Eo.S.+Phat Speak with the orb_rotation_mix_time_mod. Left: projectM. Middle: Mleko. Right: pixels that differ, red where Mleko is brighter and blue where it is darker, at full colour from four levels. Top: before, with 19,440 pixels differing, by up to 193 levels. Bottom: after, with 481 differing, each by one level, along the motion vectors._

## The preset

The preset has no shaders. Its per-pixel equations compute `rd`, an elliptical distance from a moving centre, then `zm = -5.5*log(sqrt(2) - rd) - 0.24`, `zm = max(abs(zm), .99)*sign(zm)` and `sx = sy = zm`. It draws a 100-sided shape, a textured square, an inner border and motion vectors. Frame 1 is identical, and frame 2 differs at 2,508 pixels by one or two levels.

## The stretch

Copies of the preset with a warp shader wrote `uv` bit-exactly, at two scales, with shapes, border and motion vectors off and a composite showing the stored image at its texel centres. A copy needs `MILKDROP_PRESET_VERSION=201` before its first line, or projectM ignores its shaders. At frame 1, `uv.x` differed at 5,531 pixels and `uv.y` at 9,801, each by about 2⁻²⁴, one unit in the last place, over 78 whole cells of the 32×24 mesh. Setting the rotation to 0 left them; setting `sx = sy = 1` removed every one.

projectM's warp vertex shader computes `u = (u - cx)/sx + cx`. Mleko uploaded `1/sx`, rounded to float32 on the CPU, and multiplied by it, which rounds twice. With the division in Mleko's vertex shader as well, `uv` matched at every pixel of frames 1 to 7.

## The NaN

At frame 8, `uv` still differed at 166 pixels, which Mleko left black in every channel: one triangle of the top-left mesh cell was not drawn. There `rd` passes √2, so `log` sees a negative number. Mleko's `max` and `sign` kept the NaN, and the vertex's stretch was NaN.

The frame equations of another copy computed each function of a NaN into a `q` variable, and its composite showed each value in its own band. In projectM:

| Expression                       | projectM | Mleko before |
| -------------------------------- | -------: | -----------: |
| `max(NaN, .75)`, `max(.75, NaN)` |      .75 |          NaN |
| `min(NaN, .25)`, `min(.25, NaN)` |      .25 |          NaN |
| `sign(NaN)` of either sign       |       −1 |          NaN |
| `sign(0)`, `sign(-0.5)`          |    0, −1 |        0, −1 |
| `above(NaN, 0)`, `above(0, NaN)` |     0, 0 |         0, 0 |

So `zm` is `.99·(−1)` where `log` fails. projectm-eval's C source reads `max` as `a > b ? a : b` and `sign(NaN)` as 1; the compiled evaluator returns the other operand and −1, as an earlier round found for `below`.

## Bisecting the drawing

With the division in place, the original without motion vectors first differed at frame 8. Its stored image differed at three pixels just inside the inner border's corner, lit in projectM and black in Mleko. Without shapes it matched at every frame; with only the 100-sided shape it differed from frame 8. That shape is drawn over the warped image, whose corner Mleko had left undrawn.

## Production change

In [eel.ts](../../../packages/mleko/src/eel.ts), `max` and `min` return the other operand when one is NaN, and `sign` returns −1 for a NaN. In [legacy.ts](../../../packages/mleko/src/legacy.ts), the mesh holds each vertex's float32 stretch, and the warp vertex shader in [legacy-gpu.ts](../../../packages/mleko/src/legacy-gpu.ts) divides by it. Unit tests check the functions of a NaN and the stretch the mesh holds, and fail without each change.

## Fixture

The [fixture](../../fixtures/orb-nan-stretch.milk) is _Speak with the orb_ with its motion vectors off, its warp `ret = tex2D(sampler_main, uv).xyz` and its composite showing the stored image at its texel centres. A browser test compares Mleko's frame 30 with [projectM's](fixture/30.png) and requires every pixel to be equal. It passes with both changes. It fails at 1,899 pixels without either, at 1,894 without the NaN rule, and at 5 without the division. [Fixture measurements](fixture-metrics.json)

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. All 541 importable originals were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. 75 changed. Every one sets a stretch, and 34 of them also call `max`, `min` or `sign`; none changed through those functions alone. Every one has a lower total error over its five checkpoints, and none lost a byte-identical checkpoint. Two single checkpoints rose: _Flexi - intensive shader fractal_ at frame 120, from 0.0027 to 0.0052, and _Flexi + bdrv - what to do [Phat edit]_ at frame 90, by 0.00001. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      539 |      539 |
| Passing checkpoints gained or lost                         |        — |   +0, −0 |
| Byte-identical checkpoints of all 541 importable originals |     1046 |     1107 |
| Mean RGB error over all 2,705 checkpoints                  | 0.010420 | 0.009825 |

| Original                                                              | Worst checkpoint before |  After |
| --------------------------------------------------------------------- | ----------------------: | -----: |
| _Eo.S.+Phat Speak with the orb_rotation_mix_time_mod_                 |                   0.757 | 0.0018 |
| _Flexi, Phat, Zylot + Eo.S - work with lines of code_                 |                   0.367 |  0.261 |
| _Eo.S. + Phat - vacuum deity watching you_                            |                   0.215 | 0.0002 |
| _Goody - Ego Decontructor_                                            |                   0.155 | 0.0011 |
| _Eo.S.+Phat - detached centerpoint_                                   |                   0.096 |      0 |
| _Aderrasi + Geiss - Airhandler (Kali Mix) - Painterly Kaleidoscope 2_ |                   0.023 |      0 |

Fourteen originals became byte-identical at all five checkpoints.

## What remains

_Speak with the orb_ still differs where its motion vectors are drawn. A copy that leaves the image in place lets each frame's lines accumulate unwarped. At frame 2 it differs at 2,491 of 111,537 lit pixels, each by one level, in either direction, at partial coverage and where lines overlap. That is the smooth-line coverage along the line that [_Inferno_'s rounds](../inferno-interpolation/RESULTS.md) could not reproduce.

## Next difference

_Hexcollie, Flexi, ORB, Eo.S. n DaNOnE - Pineal Massage_, the passing original with the next most remaining error, was traced next. Its warp's blue subtracts a literal after a product, and projectM's compiler subtracts it from the sampled term first. Mleko now groups it the same way, and 12 originals came closer to projectM. [A literal subtracted from the sampled term first](../literal-first/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/blue-lane-fusion/corpus.json --full
python3 verification/native/closeout.py verification/classic/blue-lane-fusion/corpus.json "$BATCH"
```

A warp readout copy starts with `MILKDROP_PRESET_VERSION=201` and the three `PSVERSION` lines, adds `q12=1; q13=256; q14=65536;` to the frame equations, and writes `ret = floor(frac((v)*float3(q12,q13,q14))*256)/255;` in its warp.
