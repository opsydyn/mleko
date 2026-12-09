# Psychotic Roulette: a literal product's third lane, and a held noise coordinate

_martin - Geiss - Psychotic Roulette_ fails from frame 60 against projectM 4.1.3 on the Apple M4 Pro, and no earlier round had traced it. A copy whose composite shows the history first differed at frame 2, at (628,36), by one level of blue. Its warp is:

```hlsl
float3 noise = (tex2D(sampler_noise_lq,corr*uv/2+q23)+1);
float3 ret1 = GetBlur1 (uv)-.3;
float3 crisp = tex2D(sampler_main, uv+ret1*.01 ) + noise*0.1;
float3 blur = GetBlur1 (uv/4+.4*float2(.3*ret1.x,ret1.y)) - noise*.1;
ret = -.4*blur + crisp;
```

Two sums differed. First, `crisp` and `ret` add a product with a literal factor to a plain term. The [third-lane round](../lightning-third-lane/RESULTS.md) found that projectM's compiler evaluates a three-lane sum of two products as two lanes and one, and fuses only in the one. It does the same here: in red and green it keeps the product rounded, and in blue it fuses the product into the other term. Widmo kept it rounded in all three lanes. Second, at frame 11 a beat sets `q23` to 1. projectM rounds `corr*uv` before adding `q23` to the noise coordinate, and Metal fused the two in Widmo.

Widmo now emits the same split for a literal product added to a plain term, and holds a product divided by a literal before a sum in a texture coordinate. Roulette's history copy first differs at frame 4, at one pixel, and differs by at most three pixels a frame through frame 10. At frame 11 the custom wave the beat draws lands one row away, and the preset still fails from frame 60. _martin - volcano_, whose warp ends `ret = -blur*.1+ crisp`, fell from 0.309 to 0.002 at frame 90. A [fixture](../../fixtures/literal-product-third-lane.milk) matches projectM byte for byte at all 120 frames. Replaying the 14 importable originals whose shaders change:

- gained no passing checkpoints and lost none;
- byte-identical checkpoints stayed at 949;
- mean RGB error fell at 7 checkpoints and rose at one, Roulette's frame 120, where the preset has already diverged;
- that rise lifted mean RGB error over the corpus from 0.097728 to 0.101518.

The ledger still records **535 matches, 6 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 90 of volcano: projectM, Widmo and the pixels that differ, before and after](original-frame-90.png)

_Frame 90 of martin - volcano. Left: projectM. Middle: Widmo. Right: the pixels that differ, grey by 1 to 3 levels, red by more, each drawn three pixels wide. Top: before, with 27,297 pixels differing. Bottom: after, with 580._

## Measuring the lanes

Copies of the history copy read values exactly, as earlier rounds did. Each wrote bits 2^-1 to 2^-32 of a value's magnitude, and its sign, at one frame. `uv`, `noise`, both blurs and the sample inside `crisp` matched projectM in every lane. From those exact inputs, evaluated in float32:

| Value                           | Matches projectM, product rounded | Matches projectM, product fused |
| ------------------------------- | --------------------------------: | ------------------------------: |
| `crisp.z`, frame 2              |                           196,572 |                         256,000 |
| `crisp.x`, frame 4              |                           256,000 |                         198,005 |
| `(-.4*blur + crisp).z`, frame 4 |                           236,916 |                         256,000 |

So projectM fuses the blue lane and rounds the red. A first change that fused every lane matched blue but moved the difference to red. With only the blue lane fused, as for two products, the history copy matched projectM at every pixel through frame 3.

## Measuring the coordinate

At frame 11 the history differed at 103 pixels. `uv` matched, but `noise` differed at 610 pixels. The noise coordinate `corr*uv/2+q23`, read at the same frame, differed at 32,908 pixels. `corr` was 2.5 and `q23` was 1, its first nonzero value, so the sum is no longer exact. Evaluated from the exact `uv`, rounding `corr*uv` before the sum matched projectM at 254,443 pixels and fusing it at 221,680. Widmo's coordinate matched the fused form at 254,443. The remaining pixels are where the readout itself loses bits. Written as `fma(corr, uv, 0) / 2 + q23`, the history copy's frame-11 difference fell from 103 pixels to 25, and the 22 of those that differ by more than three levels are the wave's.

## Fixture

The [fixture](../../fixtures/literal-product-third-lane.milk) keeps Roulette's warp up to `ret = -.4*blur + crisp` and then writes bits 2^-9 to 2^-16 of each lane. Its composite shows the history. The readout feeds back every frame, so a lane that rounds differently changes the image. It has no wave and no shape. [Fixture measurements](fixture-metrics.json)

| Rule                         | Frames differing of 120 | Pixels differing | First differing frame |
| ---------------------------- | ----------------------: | ---------------: | --------------------: |
| Both rules, as now           |                       0 |                0 |                     — |
| As before                    |                     120 |       29,583,208 |                     1 |
| Without the third-lane split |                     120 |       29,475,134 |                     1 |
| Without the held coordinate  |                     110 |       27,685,667 |                    11 |

The comparison requires byte identity at all five checkpoints.

## Production change

[shader-width.ts](../../../packages/widmo/src/shader-width.ts) already wrote a three-lane sum of exactly two products as `vec3f((a + b).xy, fma(x, y, a).z)`. It now does the same for a product with a scalar literal factor, negated or not, added to a plain three-lane term that varies. The red and green lanes keep the product rounded, and the blue lane fuses it into the term. A difference, a scalar, a longer sum, a literal term and a literal vector factor are left as written; none of them was measured.

In a texture-sample call, a varying product divided by a literal and followed by a sum or difference is now written `fma(x, y, 0) / c`. That rounds the product before the sum, as the [coordinate barrier](../lightning-coordinate-barrier/RESULTS.md) does for a product added directly.

A unit test checks the split for a sample plus a literal product and for a negated literal product plus a local. It checks that a difference, a scalar, a longer sum and a literal term keep every lane rounded. Another checks the held quotient in a coordinate, and that a quotient that ends the coordinate is left as written. Each fails without its change.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Comparing every original's import with and without the change, with the checkouts' asset paths made equal, found 14 importable originals whose output changes. They were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 2 of them. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      535 |      535 |
| Passing checkpoints gained or lost                         |        — |   +0, −0 |
| Byte-identical checkpoints of all 541 importable originals |      949 |      949 |
| Mean RGB error over all 2,705 checkpoints                  | 0.097728 | 0.101518 |

| Frame | _Psychotic Roulette_, before |   After | _volcano_, before |  After |
| ----: | ---------------------------: | ------: | ----------------: | -----: |
|    30 |                        0.757 |   0.334 |            0.0004 | 0.0001 |
|    60 |                        6.508 |   5.209 |             0.115 |  0.012 |
|    90 |                       50.919 |  32.919 |             0.309 |  0.002 |
|   120 |                       94.740 | 125.138 |             0.122 |  0.108 |

Roulette's error at frame 120 rose because, once its beat wave diverges at frame 11, its feedback is chaotic and any change moves it; the corpus mean rose with it. Its error fell at frames 30 to 90.

## What remains

Six originals still diverge: three first fail at frame 60 and three at frame 90. Roulette's history copy differs at frame 11 where its custom wave, drawn when the beat raises `q22`, lands on row 149 in Widmo and row 150 in projectM. That wave is a 512-sample additive line with smoothing 0.82. Without it, the copy still differs by one level of blue at a few pixels a frame. At (119,191) in frame 4, every value of the warp read exactly matches projectM, including the final blue, the float32 just above 102.5/255. projectM stores 102 and Widmo 103. Exact rounding matches projectM's conversion at every other pixel of that frame, so the unprobed shader probably differs by one unit in the last place there.

## Next difference

The beat wave was traced next: thin custom-wave lines were drawn on Widmo's own rows, and on projectM's rows _Psychotic Roulette_ matches at all five checkpoints. [Thin custom lines on projectM's rows](../roulette-beat-wave-rows/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/liquid-accumulated-sum/corpus.json --select …
python3 verification/native/closeout.py verification/classic/liquid-accumulated-sum/corpus.json "$BATCH"
```
