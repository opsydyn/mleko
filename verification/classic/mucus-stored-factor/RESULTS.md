# Mucus cervix: a stored product held before a constant scales it

_martin - mucus cervix_ failed from frame 60 against projectM 4.1.3 on the Apple M4 Pro. The [uniform-products round](../mucus-uniform-products/RESULTS.md) had left its warp's displaced coordinate differing at frame 13. A copy whose composite shows the history now first differed at frame 8, at one pixel. The warp displaces `uv` by two stored products:

```hlsl
float h1 = (cos(zz.y*q1) * sin(-zz.y));
float h2 = (sin(zz.x) * cos(zz.y*q2));
uv.xy -= float2(h1,h2)*texsize.zw * (8+6*q11);
uv2 = uv/2*q27/4;
dx = lum(GetPixel(uv3+hor) - GetPixel(uv3-hor));
dy = lum(GetPixel(uv3+ver) - GetPixel(uv3-ver));
```

Read exactly at frame 7, `h1`, `q11` and `uv` before the displacement matched projectM at every pixel, and so did `uv.y` after it. `uv.x` after it differed by one unit in the last place at 1,641 pixels. projectM's translation wraps every product in `mult0`, so `h1` stays rounded before `texsize.z` scales it; Metal regrouped Mleko's `cos*sin` with `texsize.z`. Through `uv3`, the one-unit difference moved the `dy` gradient's samples across a step of the bilinear filter, and from there the coordinate of `crisp`.

Mleko already held an inline product before a literal or uniform scaled it, and a stored product before a varying sum read it. It now also holds a stored product, alone or in a vector constructor, before a literal or uniform scales it. **_mucus cervix_ now passes at frames 30, 60 and 90 and fails only at frame 120**, where its error fell from 7.739 to 7.393. Its history copy first differs at frame 16 and by at most three levels through frame 120. A [fixture](../../fixtures/stored-product-factor.milk) matches projectM byte for byte at all 120 frames. Replaying the 62 importable originals whose shaders change:

- gained 2 passing checkpoints and lost none;
- byte-identical checkpoints fell from 1007 to 1006: _martin - hardcore mix 2_ lost frame 1 by one pixel;
- mean RGB error fell at 41 checkpoints and rose at 5, by at most 0.0007;
- mean RGB error over the corpus fell from 0.037856 to 0.032463.

The ledger still records **537 matches, 4 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 90 of mucus cervix: projectM, Mleko and the pixels that differ, before and after](original-frame-90.png)

_Frame 90 of martin - mucus cervix. Left: projectM. Middle: Mleko. Right: the pixels that differ, grey by 1 to 3 levels, red by more, each drawn three pixels wide. Top: before, with 221,885 pixels differing, 68,454 of them by more than three levels. Bottom: after, with 13,775, 2,725 by more than three._

## Measuring the displacement

Copies of the history copy read values exactly, as earlier rounds did. Each wrote bits 2^-1 to 2^-32 of a value's magnitude, and its sign, at frame 7. The final `ret` differed beyond its last bits at a few scattered pixels, by up to 1.5×10⁻⁴, which is how a sample a hair across a filter step shows. `dy` differed at (142,352) by 1.2×10⁻⁴, and `uv.x` after the displacement by one unit in the last place there and at 1,640 other pixels.

`q11` was 0 at frame 7, so the scale was exactly 8. From the exact inputs, evaluated in float32 at the 239,616 pixels clear of the border, every order of the remaining products gives the same result: `uv.x - round(h1*texsize.z)*8`. projectM's `uv.x` matched it at all of them, and Mleko's at 238,326. With `h1` read through `roundedScalar` in the translated warp, the history copy's first difference moved from frame 8 to frame 16.

## Fixture

The [fixture](../../fixtures/stored-product-factor.milk) is _mucus cervix_ with its final `ret` replaced, every frame, by bits 2^-17 to 2^-24 of the displaced `uv.x` and `uv.y` and bits 2^-9 to 2^-16 of `uv.x`, and a composite that shows the history. A smaller warp that kept only the displacement matched projectM with and without the rule, so Metal regroups the product only in the full shader. [Fixture measurements](fixture-metrics.json)

| Rule                                | Frames differing of 120 | Pixels differing | First differing frame |
| ----------------------------------- | ----------------------: | ---------------: | --------------------: |
| Stored product held, as now         |                       0 |                0 |                     — |
| Stored product regrouped, as before |                     120 |          352,985 |                     1 |

The comparison requires byte identity at all five checkpoints.

| _mucus cervix_ history copy | Frames differing of 120 | Pixels differing | First differing frame |
| --------------------------- | ----------------------: | ---------------: | --------------------: |
| Before                      |                     113 |       14,012,246 |                     8 |
| After                       |                     105 |        3,114,212 |                    16 |

## Production change

In [shader-width.ts](../../../packages/mleko/src/shader-width.ts), a vector constructor with a scalar stored-product argument now counts as a stored product. A product whose other factor is a literal or a uniform rounds a stored-product factor first, with `roundedTerm`, as it already rounded an inline product. A local that holds no product, and a stored product scaled by a varying value, are left as written.

A unit test checks the held constructor in _mucus cervix_'s displacement and a held scalar scaled by a q. It checks that a local holding no product, a constructor of such locals and a stored product scaled by a varying value are left alone. It fails without the change.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Comparing every original's import with and without the change, with the checkouts' asset paths made equal, found 62 importable originals whose output changes. They were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 17 of them. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      537 |      537 |
| Passing checkpoints gained or lost                         |        — |   +2, −0 |
| Byte-identical checkpoints of all 541 importable originals |     1007 |     1006 |
| Mean RGB error over all 2,705 checkpoints                  | 0.037856 | 0.032463 |

| Frame | _mucus cervix_, before | After | _gentle happiness_, before |  After |
| ----: | ---------------------: | ----: | -------------------------: | -----: |
|    30 |                  0.535 | 0.002 |                      0.000 |  0.000 |
|    60 |                  4.913 | 0.019 |                      1.011 |  0.112 |
|    90 |                  4.790 | 0.156 |                      9.094 |  6.229 |
|   120 |                  7.739 | 7.393 |                     12.852 | 12.436 |

The largest rise was _Flexi - intensive shader fractal_ at frame 60, from 0.0033 to 0.0039. _martin - hardcore mix 2_ differs from projectM at single pixels in its composite, one frame at a time. The rule holds its `Kugel2` and `Kugel3` products, which added one pixel at frame 1. Over 120 frames it differs at 551 pixels with the rule and 711 without it; undoing only those two holds gave 695.

## What remains

Four originals still diverge: three first fail at frame 90 and one, _mucus cervix_, at frame 120. Its history copy next differs at frame 16, at two pixels.

## Next difference

_martin - mucus cervix_'s frame-16 difference was traced next: projectM fuses its noise terms into the sampled gradients, and it now matches at all five checkpoints. [A noise term fused into the sampled gradient](../mucus-sampled-noise/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/daydreamer-nan-registers/corpus.json --select …
python3 verification/native/closeout.py verification/classic/daydreamer-nan-registers/corpus.json "$BATCH"
```
