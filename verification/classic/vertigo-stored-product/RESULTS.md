# Vertigo revisited: a stored product before a varying sum

_Goody - Vertigo - revisited_ first fails at frame 30 against projectM 4.1.3 on the Apple M4 Pro. It first differed at frame 9, at two pixels by one level. Most of the early difference came from its warp shader:

```hlsl
float2 bl = .034*GetPixel(GetBlur1(uv)+(.75*sin(uv.x*5+.1*time)));
ret=tex2D(sampler_main, uv-bl);
```

projectM's translation wraps every product in `mult0`, which returns zero when either factor is zero. That test keeps the product `.034*…` rounded on its own before `uv-bl` subtracts it. Mleko's translation already rounds a product written inside such a sum, but not one held in a local, so Metal fused `uv - .034*…` into one multiply-add. The translator now rounds a local whose last assignment was a varying product before a sum with a varying term reads it.

A copy without the textured shape now matches projectM through frame 50 instead of frame 9, and the [fixture](../../fixtures/stored-product-offset.milk) matches byte for byte at all 120 frames. _Vertigo revisited_ itself still fails from frame 30. What remains of its difference starts in its textured shape, described below.

Replaying the 56 importable originals whose translated shaders change gained no checkpoints and lost none:

- byte-identical checkpoints rose from 805 to 808;
- mean RGB error over the corpus rose from 0.170146 to 0.172097, almost all of it at frames 90 and 120 of _Vertigo revisited_.

The ledger still records **529 matches, 12 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 60 of the stored-product fixture: projectM, Mleko and the pixels that differ, before and after](fixture-frame-60.png)

_Frame 60 of the [stored-product fixture](../../fixtures/stored-product-offset.milk). Left: projectM. Middle: Mleko. Right: the pixels that differ, grey by 1 to 3 levels, red by more. Top: before, with 37,322 pixels differing. Bottom: after, with none._

## Where the frames diverged

Diagnostic copies located the difference:

- without the shape it still differed, from frame 10; without the classic wave it matched at all 120 frames;
- the wave alone matched at all 120 frames over black, over a constant colour, over a gradient and over an image it built up through a copying warp;
- a copy whose composite shows the history matched at frame 9 and differed at three pixels at frame 10, also with the frame-10 wave hidden, so the warp produced the difference.

Copies that wrote one intermediate of the warp at frame 10 showed:

- the warp coordinate `uv`, the blur and the sample `GetPixel(…)` matched, the sample at the 1/65,280 granularity of a filtered texel;
- the low bits of `bl` differed at 1,475 pixels and those of `uv-bl` at 5,535;
- projectM's translated shader rounds the product through `mult0`:

```glsl
vec2 bl = vec2( mult0(vec3 (float(0.034)),(texture(sampler_main, …)).xyz) );
(ret = vec3 (texture(sampler_main, ((_uv).xy - bl))));
```

The gate these copies used, `ret = ret*(1-g) + (x)*g`, also showed that projectM's parser reads it as `(ret*(1-g) + x)*g`. Mleko reads it the same way, so the copies agreed on the black frames before the gate opened. Copies with the gate split into two statements gave the findings above. In one of them the full warp matched at frame 10, because the gate's arithmetic changed how Metal compiled it, so the history copy without a gate is the one that locates the difference.

| Copy without the shape | First differing frame, before | After |
| ---------------------- | ----------------------------: | ----: |
| Preset composite       |                            10 |    51 |
| History composite      |                            10 |    51 |

## Production change

[milk-shader.ts](../../../packages/mleko/src/milk-shader.ts) records each top-level local whose last assignment was a varying product, and forgets it at the next assignment. [shader-width.ts](../../../packages/mleko/src/shader-width.ts) treats such a local as a product in the existing rule that rounds a product before a sum with a varying term reads it. The sum with a constant term still fuses, as it does in both renderers.

A unit test checks that `uv-bl` reads `roundedTerm2(m_bl)`, and that a sum with a literal or a later assignment does not. It fails without the change.

## Regression fixture

The [fixture](../../fixtures/stored-product-offset.milk) keeps _Vertigo revisited_'s wave and motion, and a warp that samples the history at `uv-bl` with the same stored product. [Fixture measurements](fixture-metrics.json)

| Rule                                | Frames differing of 120 | Pixels differing | Over 3 levels |
| ----------------------------------- | ----------------------: | ---------------: | ------------: |
| Stored product rounded, as projectM |                       0 |                0 |             0 |
| Stored product fused, as before     |                     106 |        4,747,547 |     2,739,255 |

Without the change it first differs at frame 15. With it, the fixture matches projectM byte for byte at all 120 frames, and the comparison requires byte identity.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Translating every original before and after the change found 56 importable originals whose shaders change. They were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 13 of them. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      529 |      529 |
| Passing checkpoints gained or lost                         |        — |   +0, −0 |
| Byte-identical checkpoints of all 541 importable originals |      805 |      808 |
| Mean RGB error over all 2,705 checkpoints                  | 0.170146 | 0.172097 |
| Mean RGB error over the 280 replayed checkpoints           | 0.372734 | 0.391581 |

Mean RGB error fell at 17 checkpoints and rose at 14. It rose by more than 0.05 only in the two _Vertigo_ presets, which already fail: at frames 90 and 120 of _Vertigo revisited_ and frames 30 and 120 of _Goody - Vertigo_. _Goody - The Thing That Lives Between_ became byte-identical at frames 30, 60 and 90. None lost byte identity.

| _Vertigo revisited_, frame | Before |  After |
| -------------------------: | -----: | -----: |
|                         30 |  4.108 |  4.089 |
|                         60 | 10.448 | 10.364 |
|                         90 | 10.291 | 11.304 |
|                        120 |  9.607 | 13.903 |

## What remains

_Vertigo revisited_ still differs at one pixel at frame 9, by one level of blue, and fails from frame 30. Without its additive textured shape it matches through frame 50, so the earliest remaining difference lies in that shape. Its later frames grow chaotically from such differences, which is why its error at frames 90 and 120 rose. Twelve originals still diverge: three first fail at frame 30, five at frame 60 and four at frame 90.

## Next difference

The frame-9 difference in the textured shape was traced next. [Textured shapes in projectM's rows](../vertigo-textured-rows/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/shape-corner-sincos/corpus.json --select …
python3 verification/native/closeout.py verification/classic/shape-corner-sincos/corpus.json "$BATCH"
```
