# Lightning: the displaced sample at frame 14, not adopted

After the [darkened-centre change](../lightning-darkened-centre/RESULTS.md), a copy of _martin - lightning [Goody tunnel artifact tweak]_ whose composite shows the history first differed at frame 14, at one pixel, (216,26), by one level. This trace found where, but no rule that holds beyond _lightning_, so **nothing in production changed** and the ledger is the [darkened-centre ledger](../lightning-darkened-centre/corpus.json).

## Where the frame diverged

Copies that wrote one intermediate of the frame-14 warp showed:

- `blur`, `noiseVal` and `pow(1-rad,4)` matched at every pixel;
- `uv`, `zz`, `dx` and `dy` matched projectM to their last bits;
- the displaced sample `tex2D(sampler_main, uv-zz*.02)` differed at two pixels, (216,26) and (21,43).

Mleko emits the coordinate as `uv - round(zz*.02)`, the product rounded as projectM's `mult0` keeps it. A copy that wrote the exact bits of `uv.x`, `zz.x` and `uv.x - zz.x*.02` at three pixels where the coordinate differed gave projectM's value as `uv.x - round(zz.x*.02)` in float32 at all three. At one of them a fused `fma(-zz.x, .02, uv.x)` gives a different value, so projectM did not fuse that expression. Mleko's own copy differed there only because Metal regrouped the expression that wrote the bits out.

## Forms tried

| Coordinate in the warp's sample | Effect                                             |
| ------------------------------- | -------------------------------------------------- |
| `uv - round(zz*.02)`, as now    | sample differs at (216,26) and (21,43) at frame 14 |
| order left to Metal             | the same two pixels                                |
| `fma(-zz, .02, uv)`             | (21,43) only                                       |
| x lane fused, y rounded         | (21,43) only                                       |
| x lane rounded, y fused         | the same two pixels                                |

With the coordinate fused, the history copy first differed at frame 19 instead of 14. Pixels differing at frame 30 fell from 1,379 to 2, at frame 60 from 25,487 to 12,390 and at frame 90 from 92,241 to 87,038, but rose at frame 120 from 199,505 to 210,619.

A composite that computes the same `zz` and writes `frac(tex2D(sampler_main, uv-zz*.02)*255)` over 120 frames, without feedback, differed at 3 pixels on 3 frames with the product rounded, and at 6 on 6 with it fused or with its x lane fused.

## The rule replayed

Fusing `uv ± x*k`, with `k` a numeric literal, in every main-texture sample of a warp changed 17 importable originals. Replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references, mean RGB error rose at 13 checkpoints and fell at 8:

| Original, frame           |   Now | Fused |
| ------------------------- | ----: | ----: |
| _lightning_, 30           | 0.005 | 0.001 |
| _lightning_, 60           | 0.295 | 0.062 |
| _lightning_, 90           | 2.776 | 1.686 |
| _martin - volcano_, 30    | 0.000 | 0.103 |
| _martin - volcano_, 60    | 0.115 | 0.237 |
| _martin - deep blue_, 120 | 0.004 | 0.006 |
| _martin - the beast_, 120 | 0.041 | 0.043 |

_lightning_ would pass at frame 90, with 2.6% of its pixels changed, but _volcano_, whose warp samples `uv+zz*.02`, would come close to failing at frame 30. Fusing only differences changes _lightning_ and no other original's measurements, so nothing beyond _lightning_ supports it, while the composite and the bits above contradict it. It was not adopted.

## What remains

_lightning_ still fails from frame 90. Its warp's sample of `uv - zz*.02` differs from projectM's at single pixels from frame 14 although the coordinate's operands match, and fusing the coordinate in the source moves which pixels differ without explaining why. A warp-side measurement that separates the coordinate the sampler receives from the shader's own arithmetic would be needed to go further. Nine originals still diverge: four first fail at frame 60 and five at frame 90.

## Next difference

_cope - the drain to heaven_'s first difference, a literal added to the next term before a product, was traced next. [A literal added to the next term before a product](../drain-literal-product/RESULTS.md)

## Resolved

A later trace read the coordinate's bits exactly and found that projectM rounds the product, as Mleko emitted, while Metal folded through Mleko's barrier. [A product held rounded in a texture coordinate](../lightning-coordinate-barrier/RESULTS.md)
