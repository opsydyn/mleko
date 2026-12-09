# Liquid circuitry: a running sum kept in source order

After [untextured shapes moved to projectM's rows](../liquid-shape-rows/RESULTS.md), _shifter - liquid circuitry_'s history copy matched projectM through frame 21. At frame 22, two cells of its green layer, at (190,397) and (221,397), lit in projectM and stayed dark in Widmo. The warp lights an empty cell whose neighbours outweigh its red:

```hlsl
float1 conway = tex2D( sampler_pw_main, uv_orig + float2(-1,-1)*pixelsize).y;
       conway += tex2D( sampler_pw_main, uv_orig + float2(0,-1)*pixelsize).y;
       … six more neighbours …
conway -= tex2D( sampler_pw_main, uv_orig).x;
if (conway > 0) { if (saturate(ret.y) == 0) { ret.y = floor(test*1.8)*q1; } }
```

At those two cells the neighbours and the centre cancel exactly, and only rounding decides the sign. projectM adds the terms in source order and leaves `conway` at 2^-25. Metal reassociated Widmo's chain and subtracted the centre first, which left exactly 0. Widmo now reads a scalar local through `roundedScalar` before each further compound sum of a term that is not a product, so Metal keeps the source order.

**_liquid circuitry_ now matches projectM at all five checkpoints**, and its history copy matches byte for byte at all 120 frames. Replaying it, the one importable original whose shaders change:

- gained 2 passing checkpoints and lost none;
- byte-identical checkpoints stayed at 949;
- mean RGB error over the corpus fell from 0.101760 to 0.097728.

The ledger now records **535 matches, 6 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 90 of liquid circuitry: projectM, Widmo and the pixels that differ, before and after](original-frame-90.png)

_Frame 90 of shifter - liquid circuitry. Left: projectM. Middle: Widmo. Right: the pixels that differ, grey by 1 to 3 levels, red by more, each drawn three pixels wide. Top: before, with 159,245 pixels differing. Bottom: after, with 80._

## Measuring the sum

Copies whose warp wrote `conway/16` at frame 22 read it exactly, as earlier rounds read values: bits 2^-1 to 2^-32 of its magnitude in red and green, and its sign. Widmo's `conway` differed from projectM's at 21,633 pixels by one unit in the last place, and at both cells projectM's was 2^-25 where Widmo's was 0. `ret.x` and the history up to frame 21 matched. `test*1.8` matched at both cells; elsewhere it differed by one unit in the last place at 67,308 pixels, which the history copy, matching after the change, shows has no visible effect.

The history matches through frame 21, so the frame-21 image gives every texel the sum reads. Evaluated in float32 from those texels, at all 256,000 pixels:

| Order of the sum                         | Matches projectM | Matches Widmo, before |
| ---------------------------------------- | ---------------: | --------------------: |
| Source order, the centre subtracted last |          213,643 |               206,755 |
| The centre subtracted first              |          206,756 |               213,658 |

The remaining pixels are ones where the evaluation itself misses, for both renderers alike. projectM follows the source order and Metal had moved the subtraction to the front. With `roundedScalar` holding the running sum before the subtraction, Widmo's `conway` matched projectM's at every pixel.

## Fixture

The [fixture](../../fixtures/accumulated-neighbour-sum.milk) is _liquid circuitry_ with a composite that shows the history, so every frame compares the warp's feedback, its cellular layer included. [Fixture measurements](fixture-metrics.json)

| Rule                    | Frames differing of 120 | Pixels differing | First differing frame |
| ----------------------- | ----------------------: | ---------------: | --------------------: |
| Source order, as now    |                       0 |                0 |                     — |
| Reassociated, as before |                      99 |        1,629,183 |                    22 |

The comparison requires byte identity at all five checkpoints.

## Production change

[milk-shader.ts](../../../packages/widmo/src/milk-shader.ts) records top-level scalar locals whose last assignment was a compound sum or difference. A further compound sum or difference into one, of a term that is not a product, is written `v = roundedScalar(v) ± (t)`. An assignment restarts the chain, and inside a branch or loop the sum is left as written.

The first version also held chains of products. It changed the shaders of six of ORB's presets, whose noise octaves are summed as `final_noise += (1.0/pow(2,n))*(tex3D(…)*2-1)`. It raised their error slightly at 12 checkpoints and cost _ORB - Acid Lamp_ its byte identity at frame 60, so projectM does not keep that order, and such chains stay as written.

A unit test checks the held sum and difference after the first compound step. It also checks that a reassigned local, a sum inside a branch, a vector and a chain of products are left as written. It fails without the change, and when products are held.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Comparing every original's import with and without the change, with the checkouts' asset paths made equal, found one importable original whose output changes. It was replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      534 |      535 |
| Passing checkpoints gained or lost                         |        — |   +2, −0 |
| Byte-identical checkpoints of all 541 importable originals |      949 |      949 |
| Mean RGB error over all 2,705 checkpoints                  | 0.101760 | 0.097728 |

| _liquid circuitry_, frame | Before | After |
| ------------------------: | -----: | ----: |
|                        30 |  0.001 | 0.000 |
|                        60 |  0.162 | 0.000 |
|                        90 |  3.196 | 0.001 |
|                       120 |  7.552 | 0.001 |

The 7 to 80 pixels that still differ at each checkpoint come from the composite, since the history matches. Over 120 frames the original differs at 2,269 pixels, from frame 6.

## What remains

Six originals still diverge: three first fail at frame 60 and three at frame 90. They are _ORB - Inferno_, _ORB - Quicksand_, _martin - Geiss - Psychotic Roulette_, _martin - gentle happiness_, _martin - mucus cervix_ and _yin - 300 - Daydreamer_.

## Next difference

_martin - Geiss - Psychotic Roulette_, which no round had traced, was traced next: a literal product's sum fuses only in its third lane, and a product divided by a literal in its noise coordinate is rounded first. [A literal product's third lane, and a held noise coordinate](../roulette-literal-lanes/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/liquid-shape-rows/corpus.json --select …
python3 verification/native/closeout.py verification/classic/liquid-shape-rows/corpus.json "$BATCH"
```
