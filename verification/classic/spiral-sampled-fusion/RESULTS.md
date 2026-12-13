# Spiral: a product fused into a texture sample

_Flexi - infused with the spiral_ failed at frame 120 against projectM 4.1.3 on the Apple M4 Pro, after the [product-chain change](../spiral-product-chain/RESULTS.md). Without its shape, the blue line of its warp first differed at frame 64:

```hlsl
ret.z = (GetPixel(uv_dz).z + (GetPixel(uv).z - GetBlur1(uv).z)*200*length(uv_dz-uv))*0.96 - 0.02;
```

projectM's translation wraps the product in `mult0`, which returns zero when either factor is zero. When a factor is a numeric literal the zero test can go, and the product stays rounded before a sum reads it, which Mleko already reproduced. Here neither factor is a literal, and added to a texture sample the product is fused into the sum: projectM computes `fma(x, y, GetPixel(uv_dz).z)`. Mleko rounded the product first. The translator now emits that `fma` for a product without a literal factor added to, or subtracted from, a bare texture sample.

_spiral_ now matches projectM at all five checkpoints. A [fixture](../../fixtures/sampled-product-fusion.milk) matches byte for byte at all 120 frames. Replaying the 8 importable originals whose translated shaders change gained 1 checkpoint and lost none:

- byte-identical checkpoints stayed at 898;
- mean RGB error over the corpus fell from 0.128219 to 0.123059.

The ledger now records **532 matches, 9 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 120 of the sampled-product fixture: projectM, Mleko and the pixels that differ, before and after](fixture-frame-120.png)

_Frame 120 of the [sampled-product fixture](../../fixtures/sampled-product-fusion.milk). Left: projectM. Middle: Mleko. Right: the pixels that differ, grey by 1 to 3 levels, red by more. Top: before, with 8,309 pixels differing. Bottom: after, with none._

## Where the frames diverged

A copy without the shape, whose composite shows the history and whose warp keeps only the blue line, differed at one pixel at frame 64, matched again, and differed from frame 86 on. Copies that wrote one intermediate of the line at frame 86 showed:

- `uv_dz`, `length(uv_dz-uv)`, the product and the sample `GetPixel(uv_dz).z` matched;
- the low bits of their sum differed at 23,432 pixels.

Both operands matched and their sum did not, so the two renderers evaluated the sum differently. projectM's translated shader is:

```glsl
(ret).z = (mult0(((texture(sampler_main, uv_dz)).xyz).z
  + mult0(mult0(… - …, float(200)), length((uv_dz - (_uv).xy))), float(0.96)) - float(0.02));
```

with `float mult0(float x, float y) { if (x == 0.0 || y == 0.0) { return 0.0; } else { return (x * y); } }`.

Further copies wrote the low bits of sums of different forms at frame 86. With the product kept rounded, as before, and with it fused through `fma`:

| Sum                                                 | Kept rounded | Fused |
| --------------------------------------------------- | -----------: | ----: |
| `GetPixel(uv_dz).z + (A*200)*length(d)`             |       23,432 |     0 |
| `GetPixel(uv_dz).z + A*length(d)`                   |      168,205 |     0 |
| `GetPixel(uv_dz).z + A*200`                         |            0 |     — |
| `GetPixel(uv_dz).z + A*texsize.x`                   |       16,606 |     0 |
| `GetPixel(uv_dz).z + GetPixel(uv).y*GetBlur1(uv).z` |          602 |     0 |
| `GetPixel(uv_dz).z + uv.x*GetPixel(uv).y`           |            — |     0 |
| `GetPixel(uv_dz).z + uv.x*uv.y`                     |            — |     0 |
| `uv.y + A*length(d)`                                |            — |   695 |
| `uv.y + GetPixel(uv).y*GetBlur1(uv).z`              |            — | 1,177 |

Here `A` is `GetPixel(uv).z - GetBlur1(uv).z` and `d` is `uv_dz-uv`, and each count is the pixels whose low bits differ from projectM's. A product with a literal factor stays rounded. A product without one fuses into a texture sample and stays rounded beside an interpolated value such as `uv.y`, as the [product-sums fixture](../ouboros-product-sums/RESULTS.md) also measured.

## Production change

[shader-width.ts](../../../packages/mleko/src/shader-width.ts) records each product's two factors and whether one is a numeric literal or a vector built from literals. A sum or difference of such a product without a literal factor and a bare texture sample, at the same width, becomes `fma(x, y, sample)` or `fma(-(x), y, sample)`. Every other product in a varying sum keeps the existing rounding.

The first version fused into any term containing a sample, and counted only scalar literals. Replaying it raised mean RGB error at 27 checkpoints and cost three their byte identity, in sums such as `c.w*GetBlur3(uv) + (c.z*GetBlur2(uv) + …)` and `GetPixel(uv).z*float3(-0.6,1,2)`. Restricting the rule to a bare sample and to literal vectors left those shaders as they were.

A unit test checks the fused forms, the subtraction and a vector product, and that a literal factor, a literal vector, a term that is not a sample and a sum containing samples keep the rounding. It fails without the change, and with either restriction removed.

## Regression fixture

The [fixture](../../fixtures/sampled-product-fusion.milk) is _spiral_ with its shape disabled, its composite showing the history through point sampling, and its warp keeping only the blue line. [Fixture measurements](fixture-metrics.json)

| Rule                            | Frames differing of 120 | Pixels differing | Over 3 levels |
| ------------------------------- | ----------------------: | ---------------: | ------------: |
| Product fused into the sample   |                       0 |                0 |             0 |
| Product kept rounded, as before |                      36 |           37,180 |        25,216 |

Without the change it first differs at frame 64. With it, the fixture matches projectM byte for byte at all 120 frames, and the comparison requires byte identity.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Translating every original with and without the rule found 8 importable originals whose shaders change. They were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 3 of them. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      531 |      532 |
| Passing checkpoints gained or lost                         |        — |   +1, −0 |
| Byte-identical checkpoints of all 541 importable originals |      898 |      898 |
| Mean RGB error over all 2,705 checkpoints                  | 0.128219 | 0.123059 |
| Mean RGB error over the 40 replayed checkpoints            | 0.358565 | 0.009647 |

Mean RGB error fell at 4 checkpoints and rose at 3, by at most 0.000004, at frame 30 of _Flexi + bdrv - what to do [Phat edit]_. _spiral_'s frame 90 fell from 0.445 to 0.0001 and its frame 120 from 13.512 to 0.00005.

## What remains

_spiral_ still differs from projectM at about a hundred pixels per frame by one level, in its composite's `emboss`, which does not feed back. Nine originals still diverge: five first fail at frame 60 and four at frame 90.

## Next difference

_martin - mucus cervix_, whose error rose most in the product-chain replay, was traced next. [A vector less a widened scalar in a compound sum](../mucus-widened-difference/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/spiral-product-chain/corpus.json --select …
python3 verification/native/closeout.py verification/classic/spiral-product-chain/corpus.json "$BATCH"
```
