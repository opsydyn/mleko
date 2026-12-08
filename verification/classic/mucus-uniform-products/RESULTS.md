# Mucus cervix: q variables as uniforms in product chains

_martin - mucus cervix_ fails from frame 60 against projectM 4.1.3 on the Apple M4 Pro. After the [widened-difference change](../mucus-widened-difference/RESULTS.md) its warp still differed in two places: in its noise sums, and in its displacement:

```hlsl
uv.xy -= float2(h1,h2)*texsize.zw * (8+6*q11);
```

projectM passes `q1` to `q32` to its shaders as uniforms, and its translation keeps each product behind `mult0`: `mult0(mult0(vec2(h1, h2), _c7.zw), vec2(8 + 6*_qc.z))`. Widmo already rounds a varying product before a literal or a uniform scales it again, as the [product-chain change](../spiral-product-chain/RESULTS.md) measured. But Widmo's translator declares the q variables and the shader vectors such as `roam_cos` as shader variables, so the rule saw `8+6*q11` as varying and left the order to Metal.

The translator now treats the q variables and shader vectors that a shader never assigns as uniforms, and treats an expression of uniforms and literals as one too. `float2(h1,h2)*texsize.zw` is then rounded before `8+6*q11` scales it. A [fixture](../../fixtures/uniform-product-order.milk) that writes the displaced coordinate's low bits now matches projectM at every frame except one pixel from frame 74, instead of differing at 7,000 to 13,000 pixels from frame 11.

_mucus cervix_ itself barely moved, and still fails from frame 60. Replaying the 24 importable originals whose translated shaders change gained no checkpoints and lost none:

- byte-identical checkpoints stayed at 898;
- mean RGB error over the corpus rose from 0.121508 to 0.121544, all of it at frames 60 to 120 of _mucus cervix_.

The ledger still records **532 matches, 9 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 30 of the uniform-product fixture: projectM, Widmo and the pixels that differ, before and after](fixture-frame-30.png)

_Frame 30 of the [uniform-product fixture](../../fixtures/uniform-product-order.milk). Left: projectM. Middle: Widmo. Right: the pixels that differ, grey by 1 to 3 levels, red by more, each drawn three pixels wide. Top: before, with 12,028 pixels differing. Bottom: after, with none._

## The noise sums

The previous round found that projectM fuses `dx += f1*(tex2D(sampler_noise_hq,uv4).x-.5)` into one multiply-add, while fusing every such sum made other originals worse. A copy whose composite shows the history first differed at frame 13. Fusing the two noise sums left that copy unchanged: it still first differed at frame 13, at 2 pixels as before, and _mucus cervix_ still failed from frame 60. Their low bits do not reach the image early enough to matter, so this round did not pursue a rule for them.

Copies that wrote intermediates at frame 13 showed that the warp's sample `(crisp + crisp2)*.5` still matched at all but 2 pixels, while the displaced coordinate differed at 15,125 with the order then in place, and at 3,173 in source order. The displacement was therefore traced instead.

## The displacement

In a copy that keeps the whole warp, `h1`, `h2`, their sines and cosines, `zz.y*q1` and `texsize.zw*(8+6*q11)` all matched projectM to their last bits at frame 7. The coordinate matched without the displacement line and differed with it. Each count below is pixels of the displaced coordinate's low bits that differ from projectM:

| Displacement, with `v = float2(h1,h2)` and `k = 8+6*q11` | Whole warp, frame 7 | Whole warp, frame 13 | Fixture, 120 frames |
| -------------------------------------------------------- | ------------------: | -------------------: | ------------------: |
| Order left to Metal, as before                           |               1,273 |                    — |           1,305,276 |
| `uv - ((v*texsize.zw)*k)`, each product rounded          |               1,273 |                3,173 |                   7 |
| `uv - ((v*k)*texsize.zw)`, each product rounded          |               **0** |               15,125 |           1,305,276 |
| `fma(-(v*texsize.zw), k, uv)`                            |                   — |                    — |           1,625,388 |
| `fma(-(v*k), texsize.zw, uv)`                            |               8,209 |                    — |           2,099,755 |

The source order, which `mult0` implies, matches the fixture at every frame but one pixel, and it is the closer of the two at frame 13 of the whole warp. Multiplying by `k` first matched frame 7 of the whole warp exactly, but no other measurement. An earlier version of this change adopted it on that frame alone and was withdrawn: the fixture showed it wrong at every frame from 11. Before frame 11 every order agreed in the fixture, probably because `q11 = min(peak,3)` is still 0 there, which makes `k` 8, a power of two; this round did not read `q11` to confirm it. In the fixture, Metal's own order matched `(v*k)*texsize.zw`, and in the whole warp it matched the source order, so the result depended on the shader around the line. Rounding each product in source order removes that dependence.

The whole warp still differs at frame 13 with the source order. The fixture's remaining pixel also differs without the displacement line from frame 74, so it comes from the warp mesh.

## Production change

[milk-shader.ts](../../../packages/widmo/src/milk-shader.ts) passes the q variables and shader vectors that the shader never assigns, directly, by a compound assignment or through a lane, as uniforms. [shader-width.ts](../../../packages/widmo/src/shader-width.ts) treats them as uniforms, and marks an expression of uniforms and literals as a uniform. The existing product-chain rule then rounds a varying product before such a value scales it.

A unit test checks the rounding before `(8+6*q11)`, `(q1*q2)`, `q11` and a product with `roam_cos`, and that a q the shader assigns or adds to is still a variable. It fails without the change, when an assigned q is still treated as a uniform, and when an expression of uniforms is not one.

## Regression fixture

The [fixture](../../fixtures/uniform-product-order.milk) keeps _mucus cervix_'s per-frame equations and waves. Its warp computes `h1` and `h2`, displaces the coordinate and writes the low bits of the result. [Fixture measurements](fixture-metrics.json)

| Rule                             | Frames differing of 120 | Pixels differing | Over 3 levels | First differing frame |
| -------------------------------- | ----------------------: | ---------------: | ------------: | --------------------: |
| Products rounded in source order |                       7 |                7 |             0 |                    74 |
| Order left to Metal, as before   |                     110 |        1,305,276 |     1,294,272 |                    11 |

The comparison allows at most one differing pixel at each checkpoint, for the warp mesh's pixel at frames 90 and 120.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Translating every original with and without the change found 24 importable originals whose shaders change. They were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 6 of them. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      532 |      532 |
| Passing checkpoints gained or lost                         |        — |   +0, −0 |
| Byte-identical checkpoints of all 541 importable originals |      898 |      898 |
| Mean RGB error over all 2,705 checkpoints                  | 0.121508 | 0.121544 |
| Mean RGB error over the 120 replayed checkpoints           | 1.427605 | 1.428410 |

Mean RGB error fell at 15 checkpoints and rose at 10. The three _ORB_ presets that changed, _Dark Omen_, _Magma Pool_ and _Temporal Rift_, fell at every checkpoint that changed, by up to two thirds. Apart from _mucus cervix_, no checkpoint rose by more than 0.00004.

| _mucus cervix_, frame | Before | After |
| --------------------: | -----: | ----: |
|                    30 |  0.539 | 0.535 |
|                    60 |  4.890 | 4.913 |
|                    90 |  4.742 | 4.789 |
|                   120 |  7.713 | 7.747 |

## What remains

_mucus cervix_ still fails from frame 60. A copy of its warp still differs at frame 13 in the displaced coordinate, at 3,173 pixels, with every input of the displacement matching at frame 7. Nine originals still diverge: four first fail at frame 60 and five at frame 90.

## Next difference

_martin - lightning [Goody tunnel artifact tweak]_, nearest of the nine to matching, was traced next. [The third lane of a sum of two products](../lightning-third-lane/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/mucus-widened-difference/corpus.json --select …
python3 verification/native/closeout.py verification/classic/mucus-widened-difference/corpus.json "$BATCH"
```
