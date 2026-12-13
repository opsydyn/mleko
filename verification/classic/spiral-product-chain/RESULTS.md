# Spiral: each product of a chain rounded in order

_Flexi - infused with the spiral_ failed from frame 60 against projectM 4.1.3 on the Apple M4 Pro, after the [textured-row change](../vertigo-textured-rows/RESULTS.md). A copy whose composite shows its history first differed at frame 5. The difference came from its warp's offsets:

```hlsl
float2 uv_dz = uv + float2(dy.z,-dx.z)*texsize.zw*60;
float2 uv_dy = uv_orig + float2(dx.y,dy.y)*texsize.zw*6;
```

projectM's translation wraps every product in `mult0`, so `(v*texsize.zw)*60` rounds `v*texsize.zw` before the literal scales it. Metal could instead multiply the uniform `texsize.zw` by the literal first, which leaves the offset one float32 step away at some pixels. The translator now rounds a varying product before a literal or a uniform multiplies it again.

_spiral_ now passes at frames 30, 60 and 90 and fails only at frame 120. A [fixture](../../fixtures/product-chain-order.milk) matches projectM byte for byte at all 120 frames. Replaying the 144 importable originals whose translated shaders change gained 2 checkpoints and lost none:

- byte-identical checkpoints rose from 870 to 898;
- mean RGB error over the corpus fell from 0.148091 to 0.128219.

The ledger still records **531 matches, 10 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 120 of the product-chain fixture: projectM, Mleko and the pixels that differ, before and after](fixture-frame-120.png)

_Frame 120 of the [product-chain fixture](../../fixtures/product-chain-order.milk). Left: projectM. Middle: Mleko. Right: the pixels that differ, grey by 1 to 3 levels, red by more. Top: before, with 30,004 pixels differing. Bottom: after, with none._

## Where the frames diverged

- The original's composite differed from frame 3 at about 100 pixels by one level, while its history still matched. Those are rounding ties in the composite's `emboss`, and the composite does not feed back.
- A copy that shows the history through point sampling first differed at frame 5, at one pixel of blue. projectM's readback probe showed its textured shape setting that texel to 153 from a warp value of 204; Mleko's 154 needs a warp value of 205 there.
- Hiding the shape from frame 3 left a warp difference at frame 5, again in blue, which the warp writes as `ret.z`.

Copies that wrote one intermediate of the warp at frame 5 showed:

- the blur samples and their differences `dx` and `dy` matched;
- the low bits of `uv_dz` differed at 694 pixels;
- forms of `length(uv_dz-uv)` that fused or rounded its squares, or used `dot`, rendered the same frames, so `length` did not cause the difference.

Rounding `float2(dy.z,-dx.z)*texsize.zw` before the multiplication by 60, and the same in `uv_dy`, made `uv_dz` match at every pixel. The history copy then differed at one pixel at a few frames before frame 60, instead of from frame 5 on.

| History copy                | First differing frame | Differing pixels at frame 17 |
| --------------------------- | --------------------: | ---------------------------: |
| Product chain fused, before |                     5 |                        1,251 |
| Each product rounded        |                    10 |                            0 |

## Production change

[shader-width.ts](../../../packages/mleko/src/shader-width.ts) marks an identifier the shader does not declare, such as `texsize` or `q1`, as a uniform, and keeps the mark through a swizzle. `uv_orig` varies per pixel and is not marked. A product whose operand is a varying product and whose other operand is a literal or a uniform now rounds that operand with the existing `roundedTerm` observation. A product of varying factors, or of constants alone, is left to the compiler.

The rule also rounds `uv_orig*texsize.xy` in `uv_orig*texsize.xy*texsize_noise_lq.zw + rand_frame.xy`, the coordinate from _Geiss - Explosion 3_. Its fixture still matches projectM byte for byte.

A unit test checks the spiral's chain, the mirrored order `60*(uv.x*q1)`, and that the two left alone stay unrounded. It fails without the change. Two expectations of an existing test now include the inner rounding.

## Regression fixture

The [fixture](../../fixtures/product-chain-order.milk) is _spiral_ with its shape disabled, its composite showing the history through point sampling, and its warp keeping only the green line, which reads `uv_dy`. [Fixture measurements](fixture-metrics.json)

| Rule                              | Frames differing of 120 | Pixels differing | Over 3 levels |
| --------------------------------- | ----------------------: | ---------------: | ------------: |
| Each product rounded, as projectM |                       0 |                0 |             0 |
| Product chain fused, as before    |                     113 |          822,062 |       168,124 |

Without the change it first differs at frame 8. With it, the fixture matches projectM byte for byte at all 120 frames, and the comparison requires byte identity.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Translating every original with and without the rule found 144 importable originals whose shaders change. They were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 63 of them. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      531 |      531 |
| Passing checkpoints gained or lost                         |        — |   +2, −0 |
| Byte-identical checkpoints of all 541 importable originals |      870 |      898 |
| Mean RGB error over all 2,705 checkpoints                  | 0.148091 | 0.128219 |
| Mean RGB error over the 720 replayed checkpoints           | 0.472775 | 0.398115 |

Mean RGB error fell at 190 checkpoints and rose at 21, by more than 0.011 only at frame 120 of _martin - mucus cervix_, which already fails, by 0.087. Twenty-nine checkpoints became byte-identical, among them all four later checkpoints of _Flexi - predator-prey-spirals [geiss' laplacian finish]_. One lost byte identity: frame 120 of _martin - this beautiful planet_, by a mean RGB error of 0.00001.

| _spiral_, frame | Before |  After |
| --------------: | -----: | -----: |
|              30 |  0.633 | 0.0001 |
|              60 |  6.728 | 0.0001 |
|              90 | 24.045 |  0.445 |
|             120 | 30.864 | 13.512 |

## What remains

_spiral_ fails only at frame 120. Without its shape, the blue line of its warp, which reads `uv_dz` and `length(uv_dz-uv)`, still first differs at frame 64, and the composite's one-level `emboss` ties remain. Ten originals still diverge: five first fail at frame 60, four at frame 90 and one at frame 120.

## Next difference

The blue line's frame-64 difference was traced next. [A product fused into a texture sample](../spiral-sampled-fusion/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/vertigo-textured-rows/corpus.json --select …
python3 verification/native/closeout.py verification/classic/vertigo-textured-rows/corpus.json "$BATCH"
```
