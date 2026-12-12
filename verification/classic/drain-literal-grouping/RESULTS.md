# Drain to heaven: the literal's grouping, measured exactly

After the [literal-product change](../drain-literal-product/RESULTS.md), _cope - the drain to heaven_ still failed from frame 60, and its history copy first differed at frame 7. That change had found that projectM's compiler adds the literal in `0.5 + (uv-0.5)*s + pow(rc.x, 0.005)` to the `pow` term first, but not what it does with the product. This round measured every input and projectM's result to the last bit, and found the exact form.

projectM computes `c + x*y + t` as `round(x*y) + round(c + t)`. `mult0` keeps the product rounded, as everywhere else, and the literal joins the next term first. The `fma` the previous change emitted was wrong for that lane. In the other lane, `ruv.x + pow(rc.x, 0)`, the compiler folds `pow(x, 0)` to 1, so `c + t` is a constant and the product fuses with it, `fma(x, y, 1.5)`. Widmo now emits both forms.

**_drain to heaven_ now matches projectM byte for byte at all 120 frames**, as do its history copy and both fixtures. Replaying the 26 importable originals whose shaders change:

- gained 3 passing checkpoints and lost none;
- byte-identical checkpoints rose from 903 to 907;
- mean RGB error over the corpus fell from 0.112303 to 0.107497.

The ledger now records **533 matches, 8 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 60 of drain to heaven: projectM, Widmo and the pixels that differ, before and after](original-frame-60.png)

_Frame 60 of cope - the drain to heaven. Left: projectM. Middle: Widmo. Right: the pixels that differ, grey by 1 to 3 levels, red by more, each drawn three pixels wide. Top: before, with 44,972 pixels differing. Bottom: after, with none._

## Where the frames diverged

A copy whose warp wrote one intermediate at frame 7 showed:

- `rc` matched at every pixel;
- the low bits of `ruv.y` differed at 3,418 pixels;
- the sample at `ruv` differed at (47,54), the pixel where the history first differs.

The difference was the grouping the previous change left open.

## Measuring the grouping

The previous round could not tell the candidate forms apart: every fused form left the same pixels. This round removed the two obstacles.

- **The comp shader's `uv` is not on the pixel grid.** It is interpolated from projectM's quad, so `rc` is a bilinear blend of texels, not a multiple of 1/255. Forms computed from assumed inputs matched almost nowhere. Copies that wrote the exact bits of `u.y`, `rc.x`, `rc.y` and `pow(rc.x, 0.005)`, each through `floor(frac(v*float3(q28,q29,q30))*256)/255`, matched between projectM and Widmo at every pixel. They gave the inputs exactly.
- **The scale is a uniform.** `q28`, `q29` and `q30` hold 1, 256 and 65536, so the compiler cannot fold the measurement into the arithmetic it measures. The counts did not change from those with literal scales.

With those inputs, each candidate was evaluated in float32 at all 256,000 pixels of frame 3 and compared with projectM's 24 bits of `y`. The same evaluation of Widmo's own emitted form, compared with Widmo's bits, measures how often the emulation itself is right:

| Form of `y = 0.5 + a*s + t`                      | Matches projectM | Matches Widmo, emitting the fused form |
| ------------------------------------------------ | ---------------: | -------------------------------------: |
| `round(a*s) + round(0.5 + t)`                    |          234,892 |                                182,361 |
| as written, `round(round(0.5 + round(a*s)) + t)` |          226,371 |                                175,362 |
| `fma(a, s, round(0.5 + t))`, as before           |          182,361 |                                234,892 |

The rounded product with the literal moved matches projectM exactly as often as the emulation matches Widmo's known form. The two counts are equal because the remaining pixels are ones the emulation gets wrong for both renderers. With `t = rc.x`, a dark texel, `0.5 + t` is exact and the first two forms cannot be told apart. With `t = pow(rc.x, 0.005)` they can, and the written order loses.

## Fixtures

The [fixture](../../fixtures/literal-product-lanes.milk) takes _drain to heaven_'s waves and per-frame equations and keeps the image in the warp. Its composite computes both of the preset's lanes, `frac(float2(r.x + pow(rc.x, 0), r.y + pow(rc.x, 0.005)))`, and samples the image there, without feedback. [Fixture measurements](fixture-metrics.json)

| Fixture                                   | Measured grouping, pixels over 120 frames | Fused, as before |
| ----------------------------------------- | ----------------------------------------: | ---------------: |
| both lanes, sampled, the new fixture      |                                         0 |              286 |
| the y lane, sampled, the previous fixture |                                         0 |              261 |
| the y lane's 24 high fractional bits      |                                         0 |        7,803,092 |

The comparison now requires byte identity at all five checkpoints of both sampled fixtures.

## Production change

[shader-width.ts](../../../packages/widmo/src/shader-width.ts) emits `round(x*y) + round(c + t)` where the previous change emitted `fma(x, y, round(c + t))`. When `t` is a scalar literal, it emits `fma(x, y, c + t)` with the constant splatted to the sum's width. It also lowers `pow(x, 0)` to the literal 1, as the reference compiler folds it, so later sums see a literal.

A unit test checks the rounded form directly and through a local's lane, the fused constant for a literal term at scalar and vector widths, and the folded `pow`. It also keeps the earlier cases: a reassigned input, a self-referencing local and a product with a literal factor keep the sum as written. It fails without the change.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Translating every original with and without the change found 26 importable originals whose shaders change, most of them through `pow(x, 0)`. They were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 3 of them. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      532 |      533 |
| Passing checkpoints gained or lost                         |        — |   +3, −0 |
| Byte-identical checkpoints of all 541 importable originals |      903 |      907 |
| Mean RGB error over all 2,705 checkpoints                  | 0.112303 | 0.107497 |
| Mean RGB error over the 130 replayed checkpoints           | 0.251503 | 0.151506 |

Mean RGB error fell at 10 checkpoints and rose at 2: at frame 30 of _Flexi - 100% shader fractal [origami edit]_ by 0.000009, and at frame 90 of _Flexi - intensive shader fractal_ from 0.0016 to 0.0022. Both still match.

| _drain to heaven_, frame | Before | After |
| -----------------------: | -----: | ----: |
|                       30 |  0.076 |     0 |
|                       60 |  2.082 |     0 |
|                       90 |  5.386 |     0 |
|                      120 |  5.456 |     0 |

## What remains

Eight originals still diverge: three first fail at frame 60 and five at frame 90. The rule still leaves a product with a literal factor as written, as _Flexi - Milkcore_ required when the rule fused; whether the literal moves there too is unmeasured.

## Next difference

_martin - lightning [Goody tunnel artifact tweak]_'s frame-14 sample was traced next, with the same exact readouts. [A product held rounded in a texture coordinate](../lightning-coordinate-barrier/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/drain-literal-product/corpus.json --select …
python3 verification/native/closeout.py verification/classic/drain-literal-product/corpus.json "$BATCH"
```
