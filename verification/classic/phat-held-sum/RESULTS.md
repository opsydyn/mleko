# What to do: a held coordinate, rounded before its offsets

_Flexi + bdrv - what to do [Phat edit]_ passed against projectM 4.1.3 on the Apple M4 Pro, with the second most error of any original: 0.168 at frame 120, where 94,758 pixels differed. Its warp holds a coordinate in a variable and samples around it:

```
float2 uv_y = 0.5 + (lerp(uv_orig,uv,0.02)-0.5)*0.99;
float2 d = texsize.zw*12;
float1 dx = ( GetBlur3(uv_y + float2(1,0)*d) - GetBlur3(uv_y-float2(1,0)*d) ).y;
float1 dy = ( GetBlur3(uv_y + float2(0,1)*d) - GetBlur3(uv_y-float2(0,1)*d) ).y;
float2 my_uv = uv_y + float2(dx,dy)*texsize.zw*48;
```

Two things differed, both in how the sums on `uv_y` are grouped.

1. projectM rounds `uv_y` to float32 before anything is added to it. Its `0.5` fuses with the product, as `fma(e, 0.99, 0.5)`, and that is the value every later sum starts from. In Mleko, Metal folded the `0.5` into the next term instead: `uv_y + d` was `fma(e, 0.99, 0.5 + d)`.
2. projectM adds the scaled offset of `my_uv` one lane at a time. The first lane is `uv_y.x + round(p.x*48)`; the second is `fma(p.y, 48, uv_y.y)`, where `p` is the rounded `float2(dx,dy)*texsize.zw`. Mleko rounded the scaled product in both lanes.

Mleko's translator now does both.

**The original's stored image now matches projectM at every pixel of all 120 frames.** On screen, 13 pixels of frame 120 differ, each by one level, in place of 94,758; those come from the composite shader. All 552 originals still match, and mean RGB error over the corpus fell from 0.001145 to 0.001053. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json) · [Measurements](measurements.json)

![Frame 120 of what to do [Phat edit]: projectM, Mleko and the pixels that differ, before and after](frame-120-differences.png)

_Frame 120 of what to do [Phat edit]. Left: projectM. Middle: Mleko. Right: pixels that differ, grey where up to three levels apart and red where more. Top: before, with 94,758 pixels differing. Bottom: after, with 13._

## Where the difference starts

The screen first differed at frame 2, by one pixel, and that is the composite's own arithmetic. A copy of the original that shows its stored image, point sampled, first differed at frame 8, at two texels, and at 146,983 by frame 120. So the growing error was in the feedback, and the warp makes it. With the shape turned off the stored image still differed from frame 8.

Showing the stored image needs `tex2D(sampler_pw_main, uv-0.5*texsize.zw)`. A plain `tex2D(sampler_main, uv)` in the composite averages each texel with its neighbour, in both renderers alike.

Copies of the original with the shape off then wrote one value of the warp shader as a colour at frame 8, 24 bits at a time, as in the [literal-fold round](../inferno-literal-fold/RESULTS.md). The noise term was equal in both renderers at every pixel. `|dx|` differed at 5 pixels, `|dy|` at 19 and the main sample at 7. So the blur was being sampled at coordinates a float32 step apart, and the hardware's filter, whose result moves in steps of 1/64 of a level, landed on another step at a few pixels.

## The held coordinate

[lanes.ts](lanes.ts) computes each grouping exactly from the inputs [read out of projectM](readout) at frame 15 and compares it with the value projectM gave. Write `e` for `lerp(uv_orig,uv,0.02) - 0.5`, where the `lerp` is `fma(uv, 0.02, fma(-uv_orig, 0.02, uv_orig))`. Over the 178,158 interior pixels whose `uv` is not negative:

| `uv_y.x + d.x` in projectM           | Equal at |
| ------------------------------------ | -------: |
| `round(fma(e, 0.99, 0.5)) + d.x`     |  178,158 |
| `fma(e, 0.99, 0.5 + d.x)`, one round |  152,690 |

`uv_y.x` itself is `fma(e, 0.99, 0.5)` at all 178,158.

The same readout from Mleko, before the change and at frame 8, fitted the second row at all 170,596 pixels compared and the first at 144,099. So Metal had moved the `0.5` across the statement and into the term added later.

## The two lanes of the offset

With the first rule alone the stored image matched except at a single texel in 2 frames of 120, or 5 with the shape off. At frame 15 the fraction of `my_uv` was then equal in x at every pixel and one float32 step apart in y at 1,480. Over the 190,400 interior pixels, with `p` the rounded product `float2(dx,dy)*texsize.zw`:

| Lane      | `uv_y + round(p*48)` equals projectM's | `fma(p, 48, uv_y)` equals it |
| --------- | -------------------------------------: | ---------------------------: |
| `my_uv.x` |                                190,400 |                      190,230 |
| `my_uv.y` |                                188,939 |                      190,400 |

Why projectM's compiler treats the lanes differently is not known. Two variants of the fixture, each compared with projectM over 120 frames, show what it depends on:

| Variant of the `my_uv` line               | Second lane fused | Both lanes rounded |
| ----------------------------------------- | ----------------- | ------------------ |
| As written                                | No frame differs  | 5 frames, 1 texel  |
| The scalars taken from a `float3`'s lanes | No frame differs  | 5 frames, 1 texel  |
| `uv_orig +` in place of `uv_y +`          | Differs from 82   | No frame differs   |

So the second lane fuses when the offset is added to the held sum, and not when it is added to a plain coordinate. The first replay of this round applied the split wherever the offset appears, and _Flexi - infused with the spiral_, whose `uv + float2(dy.z,-dx.z)*texsize.zw*60` has a plain coordinate, went from an error of 0.0001 at frame 120 to 31.6. With the rule limited to a held sum it is as it was.

## Production change

Both rules are in [shader-width.ts](../../../packages/mleko/src/shader-width.ts).

- A literal added before a product that has a literal factor, as in `0.5 + (… - 0.5)*0.99`, now counts as a sum ending with a literal. The translator already rounds such a sum, or a variable holding one, before a term without a literal is added to or taken from it.
- A two-lane sum of a held literal sum and `float2(a,b)*v*literal` is emitted lane by lane: the first lane adds the rounded scaled product, the second is an `fma`. The result's bits are observed, so Metal cannot take the fused lane apart where a later statement subtracts from it.

For the original:

```
var m_my_uv:vec2f = vec2f(roundedUvOffset(vec2f(
  (roundedUvOffset(m_uv_y)).x + roundedTerm1((p).x * 48),
  fma((p).y, 48, (roundedUvOffset(m_uv_y)).y))));
```

Two unit tests cover the rules and the forms they leave alone. Both fail without the change.

## Fixture

The [fixture](../../fixtures/held-sum-lanes.milk) is the original with a composite that shows its stored image. A browser test requires frames 8, 35 and 120 to equal [projectM's](fixture) at every pixel.

| Frame | Without either rule | With the first only | With both |
| ----: | ------------------: | ------------------: | --------: |
|     8 |                   2 |                   1 |         0 |
|    35 |              14,497 |                   1 |         0 |
|   120 |             146,983 |                   0 |         0 |

## Corpus replay

Translating all 552 originals with and without the change altered the shaders of 18. All were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 7: error fell at 22 of their checkpoints and rose at one, frame 60 of _va ultramix #148_, from 0.000060 to 0.000073. [Replayed originals](affected.json)

The second rule applies in five of the 18. Four of them scale the offset by 4 or 256, where a rounded and a fused product are the same number.

| Measure                                    |       Before |        After |
| ------------------------------------------ | -----------: | -----------: |
| Originals matching at all five checkpoints |          552 |          552 |
| Passing checkpoints gained or lost         |            — |       +0, −0 |
| Byte-identical checkpoints                 | 1193 of 2760 | 1194 of 2760 |
| Mean RGB error over all checkpoints        |     0.001145 |     0.001053 |

| Original                                                                          | Worst checkpoint before |   After |
| --------------------------------------------------------------------------------- | ----------------------: | ------: |
| _Flexi + bdrv - what to do [Phat edit]_                                           |                   0.168 | 0.00002 |
| _Aderrasi + Flexi - Airhandler (Last Breath - Calm) [moebius morbid vision edit]_ |                 0.00362 | 0.00360 |
| _Rovastar - Ritual Halostar_                                                      |                 0.00257 | 0.00245 |
| _Flexi + bdrv - va ultramix #148 [infinity mix]_                                  |                 0.00013 | 0.00012 |
| _Flexi - fractal jellyfish [moebius mix]_                                         |                 0.00013 | 0.00009 |
| _Rovastar + Flexi - Hurricane Nightmare (Moebius Mix)_                            |                 0.00008 | 0.00007 |
| _Flexi + fiShbRaiN - operation fatcap II_                                         |                0.000001 |       0 |

| _what to do [Phat edit]_, pixels differing | Before | After |
| ------------------------------------------ | -----: | ----: |
| Frame 30                                   |  1,091 |     4 |
| Frame 60                                   |  8,634 |     1 |
| Frame 90                                   | 48,982 |     4 |
| Frame 120                                  | 94,758 |    13 |

## What remains

- **The composite.** 109 of the original's 120 frames still differ on screen, at 382 pixels in all and never more than 13, each by one level. The stored image is equal, so these come from the composite shader, which combines three blurs with `sin(time + tex2D(sampler_main, uv))`. Not traced.
- **Why the lanes differ.** The rule for the second lane is what three shaders measured, not a reading of projectM's compiled code. A difference, a longer sum, a scale that is not a literal and an offset not built from two scalars were not measured and keep both lanes rounded.
- **A sum with the literal last.** A held `x*k + 0.5` takes the second rule too, since the translator treats it as the same kind of sum. Only the literal-first form was measured.
- **Readouts that read `uv`.** A copy that reads `uv`, or a value computed from it without a texture in between, a second time changed Mleko's picture from frame 1, at 702 pixels in its outer rows, and projectM's not at all. The fits above use projectM's values and interior pixels only. The cause was not traced.
- **The highest error left.** _stahlregen + flexi - what's on a moebius beasts mind_, at 0.283, which an [earlier round](../moebius-libm/RESULTS.md) traced to macOS libm's double-precision functions. Next are _shifter - robotopia_ at 0.162 and _Flexi - the distant point between_ at 0.139.

## Reproduce the comparison

```sh
bun verification/classic/phat-held-sum/lanes.ts

python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/inferno-blur-range/corpus.json --select "$CHANGED_ORIGINALS"
python3 verification/native/closeout.py verification/classic/inferno-blur-range/corpus.json "$BATCH"
```

`$CHANGED_ORIGINALS` is a pattern matching the names in [affected.json](affected.json).

For a readout, take the [fixture](../../fixtures/held-sum-lanes.milk), set `shapecode_0_enabled=0`, add `q20 = equal(frame,14); q21 = 16777216;` to its last per-frame line, and end its warp shader with `float v = (VALUE)*1.0; ret = lerp(ret, floor(frac(v*float3(1,256,65536))*256)/255, q20);` for the upper 24 bits, or `(VALUE)*q21` for the lower. Capture frame 15 in both renderers. The values in [readout](readout) are `uv.x`, `(floor(uv.x)+2)/8`, `uv_orig.x`, `uv_y.x`, `uv_y.y`, `(uv_y + float2(1,0)*d).x`, `my_uv.x`, `my_uv.y`, `abs(dx)`, `abs(dy)` and `step(0,dx)*0.5+step(0,dy)*0.25`.
