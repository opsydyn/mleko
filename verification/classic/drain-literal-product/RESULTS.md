# Drain to heaven: a literal added to the next term before a product

_cope - the drain to heaven_ fails from frame 60 against projectM 4.1.3 on the Apple M4 Pro, and no earlier round had traced it. A copy whose composite shows the history first differed at frame 5, at one pixel by one level, from two lines of its warp:

```hlsl
float2 ruv = 0.5 + (uv-0.5)*(1+(rc.y*0.03));
ruv = frac(float2(ruv.x+pow(rc.x,0), ruv.y+pow(rc.x, 0.005)));
```

projectM's compiler does not evaluate `ruv.y + pow(rc.x, 0.005)` as written. It adds the literal `0.5` to the `pow` term first and fuses the product into that sum, as `fma(uv.y - 0.5, s, 0.5 + pow(rc.x, 0.005))`, also across the two statements. Widmo now emits that form for a literal plus a varying product followed by another varying term, in one expression or through a local, when the product has no literal factor.

The rule accounts for most of the difference but not all of it: fixtures that isolate the sum differ from projectM at about half as many pixels as before, not at none. _drain to heaven_'s history copy now first differs at frame 7 instead of 5, and its error at frame 30 fell from 0.204 to 0.076, but it still fails from frame 60. Replaying the 6 importable originals whose translated shaders change gained no passing checkpoints and lost none:

- byte-identical checkpoints stayed at 903;
- mean RGB error over the corpus fell from 0.112915 to 0.112303.

The ledger still records **532 matches, 9 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 30 of drain to heaven: projectM, Widmo and the pixels that differ, before and after](original-frame-30.png)

_Frame 30 of cope - the drain to heaven. Left: projectM. Middle: Widmo. Right: the pixels that differ, grey by 1 to 3 levels, red by more, each drawn three pixels wide. Top: before, with 22,275 pixels differing. Bottom: after, with 12,457._

## Where the frames diverged

Copies that wrote one intermediate of the frame-5 warp showed:

- `rc`, the 8-bit sample `tex2D(sampler_main, ruv)` and `pow(rc.x, 0)` matched at every pixel;
- `pow(rc.x, 0.005)` differed at 14 pixels, too few to explain the rest;
- `ruv.x` matched, while the low bits of `ruv.y` differed at 5,944 pixels;
- `noise2 = lerp(noise3, float3(q10,q11,q12), ret.x)` differed at the first pixel, through the sample's bits below one level.

Writing out the exact bits of `uv.y`, `rc.y`, `pow(rc.x, 0.005)` and projectM's `ruv.y` at five of those pixels, no evaluation of the two lines in source order matched projectM at more than one. Forms that add `0.5` to the `pow` term before the product matched at four of the five. On the fixture below, a product fused into that sum and one distributed over `uv.y` and `-0.5` left the same pixels.

## Fixtures

Two composites take _drain to heaven_'s waves and per-frame equations, keep the image in the warp, and compute the same sum from the image, without feedback:

| Composite writes                                    | As written, pixels over 120 frames | Regrouped |
| --------------------------------------------------- | ---------------------------------: | --------: |
| `0.5 + (u-0.5)*s` alone, its low bits               |                                  0 |         — |
| `y = r.y + pow(rc.x, 0.005)`, its low bits          |                         16,173,047 | 7,768,197 |
| the image sampled at `(uv.x, frac(y))`, the fixture |                                678 |       261 |

The sum alone matches projectM byte for byte, so the difference arises only when the next term is added. Every fused form tried left the same 7,768,197 pixels, so what remains is not the choice among them. Copies that wrote the inputs' low bits separately disagreed with each other, because projectM's compiler also folds each copy's scale into the arithmetic it measures; this round therefore stopped short of the exact form.

The [fixture](../../fixtures/literal-product-regroup.milk) samples the image at the computed coordinate, as the preset does. [Fixture measurements](fixture-metrics.json)

| Rule                  | Frames differing of 120 | Pixels differing | Over 3 levels | At frame 60 |
| --------------------- | ----------------------: | ---------------: | ------------: | ----------: |
| Regrouped, as now     |                     108 |              261 |             0 |           5 |
| As written, as before |                     119 |              678 |             0 |           9 |

The comparison allows at most 5 differing pixels at each checkpoint, none by more than 3 levels. The sum as written exceeds that at frame 60.

## Production change

[shader-width.ts](../../../packages/widmo/src/shader-width.ts) marks a sum of a numeric literal and a varying product without a literal factor, and emits `fma(x, y, c + t)` when a varying term that is neither a literal nor a product is added to it, with `c + t` rounded. [milk-shader.ts](../../../packages/widmo/src/milk-shader.ts) carries the mark through a top-level local and its lanes, and forgets it when the local or an input of its factors is assigned again.

The first version also fused products with a literal factor. It cost _Flexi - Milkcore_ and _Flexi - Milkcore [Martin's ripple on water insertion]_ their byte identity at frame 120, in `0.5 + p*aspect.zw*3.3 + float2(q25,q26)`. projectM's `mult0` keeps such a product rounded, as the [product-chain change](../spiral-product-chain/RESULTS.md) measured, so the rule leaves it out.

A unit test checks the fused form in one expression and through a local's lane. It also checks that a reassigned input, a self-referencing local, an added literal and a product with a literal factor keep the sum as written. It fails without the change, and when a product with a literal factor is fused.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Translating every original with and without the rule found 6 importable originals whose shaders change. They were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 3 of them. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      532 |      532 |
| Passing checkpoints gained or lost                         |        — |   +0, −0 |
| Byte-identical checkpoints of all 541 importable originals |      903 |      903 |
| Mean RGB error over all 2,705 checkpoints                  | 0.112915 | 0.112303 |
| Mean RGB error over the 30 replayed checkpoints            | 0.489080 | 0.433865 |

Mean RGB error fell at 11 checkpoints and rose at one, at frame 60 of _Flexi - 100% shader fractal [origami edit]_, by 0.000011. _Flexi - intensive shader fractal_ fell at all four changed checkpoints.

| _drain to heaven_, frame | Before | After | Pixels changed, after |
| -----------------------: | -----: | ----: | --------------------: |
|                       30 |  0.204 | 0.076 |                 0.08% |
|                       60 |  2.793 | 2.082 |                  5.0% |
|                       90 |  6.097 | 5.386 |                 13.2% |
|                      120 |  5.561 | 5.456 |                 14.7% |

## What remains

_drain to heaven_ still fails from frame 60. Its history copy first differs at frame 7, and the sum's exact grouping in projectM is still open: the fixtures differ at about half as many pixels as before. Nine originals still diverge: four first fail at frame 60 and five at frame 90.

## Next difference

The history copy's frame-7 difference was traced next, and measuring the inputs exactly found the grouping: `round(x*y) + round(c + t)`, with a literal `t` fused as a constant. [The literal's grouping, measured exactly](../drain-literal-grouping/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/lightning-darkened-centre/corpus.json --select …
python3 verification/native/closeout.py verification/classic/lightning-darkened-centre/corpus.json "$BATCH"
```
