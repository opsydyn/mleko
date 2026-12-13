# Lightning: the composite grid's radius and angle

_martin - lightning [Goody tunnel artifact tweak]_ differed from projectM 4.1.3 on the Apple M4 Pro from frame 1, at 70 pixels by one level. After the [noise-dither correction](../explosion-noise-dither/RESULTS.md) it fails from frame 60. Part of that frame-1 difference came from the composite shader's `rad` and `ang`.

projectM computes each composite grid vertex's radius and angle on the CPU in float32, from its float32 grid coordinates, with `sqrtf` and macOS `atan2f`. Mleko computed them in its vertex shader, with the GPU's `length` and `atan2` of grid positions it also computed on the GPU. Mleko now stores projectM's values for each grid point. The composite's `rad` and `ang` match projectM bit for bit at every pixel, and _lightning_ differs at 39 pixels at frame 1 instead of 70.

_lightning_ still fails from frame 60. A second difference in its composite, in `-1*rad2 + 0.05/(rad2-0.08)`, remains and is described below.

Replaying the 34 importable originals whose composite shaders read `rad` or `ang` gained no checkpoints and lost none:

- byte-identical checkpoints rose from 782 to 795;
- mean RGB error over the corpus fell from 0.171478 to 0.171476.

The ledger still records **529 matches, 12 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 1 of the composite-polar fixture: projectM, Mleko and the pixels that differ, for three rules](fixture-frame-1.png)

_Frame 1 of the [composite-polar fixture](../../fixtures/composite-polar-precision.milk). Left: projectM. Middle: Mleko. Right: the pixels that differ, grey by 1 to 3 levels, red by more. Top: the GPU's `length` and `atan2`, as before, with 179,475 pixels differing. Middle: projectM's float32 values with the nearest float32 angle, with 4,172. Bottom: projectM's values with macOS `atan2f`, with none._

## Where the frames diverged

A copy whose composite shows the feedback texels matches projectM byte for byte at frames 1 and 2. The frame-1 difference is therefore in the composite shader:

```hlsl
float2 uv1 = (uv-p0)*aspect.xy;
float rad2 = length(uv1);
float rad1 = -1*rad2 + 0.05/(rad2-0.08);
float2 uv2 = float2 (ang*1.8, clamp(rad1,-8, 8));
…
float3 tube = lum(tex2D(sampler_noise_hq, corr*uv2));
…
ret = -1*tube*rad + (1+q24/4)*ret2 * (1-tube/2);
```

Diagnostic copies wrote intermediate values in place of the composite's output. `uv1` and `rad2` matched projectM. The composite's `ang` and `rad` did not. Neither did `rad1`, whose sample of the noise feeds every later term. [Frame trace](trace.json)

| Frame | Pixels differing, before |   After | Over 3 levels, before |  After |
| ----: | -----------------------: | ------: | --------------------: | -----: |
|     1 |                       70 |      39 |                     0 |      0 |
|    10 |                      518 |     330 |                     0 |      0 |
|    30 |                   19,447 |  19,152 |                   794 |    793 |
|    60 |                  149,931 | 149,837 |                52,509 | 52,505 |

projectM builds the composite grid in `FinalComposite::UvToMathSpace`:

```cpp
float const px = (u * 2.0f - 1.0f) * aspectX;
float const py = (v * 2.0f - 1.0f) * aspectY;
rad = sqrtf(px * px + py * py) / sqrtf(aspectX * aspectX + aspectY * aspectY);
ang = atan2f(py, px);
if (ang < 0) ang += 6.2831853071796f;
```

The rasterizer interpolates both across each cell, as it does the texture coordinates.

## Production change

[hue-shader.ts](../../../packages/mleko/src/hue-shader.ts) computes each of the 31 × 23 distinct grid points' radius and angle as `UvToMathSpace` does. It uses the float32 grid coordinates Mleko already shared with projectM, [macOS `atan2f`](../vertigo-warp-angle/RESULTS.md), and a fused sum under each `sqrtf`. [legacy.ts](../../../packages/mleko/src/legacy.ts) stores the values after the warp's when a composite shader reads `rad` or `ang`, and refills them when the size changes. The composite vertex shader reads them. It keeps the fixed angles projectM gives the vertices on the centre lines.

A unit test checks the stored values at grid points where the unfused sum gives another radius, and where macOS `atan2f` misses the nearest float32 angle, at 640 × 400 and 401 × 641. It fails without the change.

## Regression fixture

The [fixture](../../fixtures/composite-polar-precision.milk) writes low bits of the composite's `rad` and `ang` into the three channels. [Fixture measurements](fixture-metrics.json)

| Rule                                             | Frames differing of 120 | Pixels differing | Over 3 levels |
| ------------------------------------------------ | ----------------------: | ---------------: | ------------: |
| float32 `sqrtf` of the fused sum, macOS `atan2f` |                       0 |                0 |             0 |
| float32 `sqrtf` of the unfused sum               |                     120 |        2,552,880 |        31,440 |
| nearest float32 angle                            |                     120 |          500,640 |         1,800 |
| GPU `length` and `atan2`, as before              |                     120 |       21,537,000 |     4,215,720 |

With the change, the fixture matches projectM byte for byte at all 120 frames, and the comparison requires byte identity.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. The 34 importable originals whose composite shaders read `rad` or `ang` were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 28 of them. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      529 |      529 |
| Passing checkpoints gained or lost                         |        — |   +0, −0 |
| Byte-identical checkpoints of all 541 importable originals |      782 |      795 |
| Mean RGB error over all 2,705 checkpoints                  | 0.171478 | 0.171476 |
| Mean RGB error over the 170 replayed checkpoints           |  1.36465 |  1.36463 |

Mean RGB error fell at 94 checkpoints and rose at 8, by at most 0.00016, at frame 90 of _shifter - liquid circuitry_, which already fails. Thirteen checkpoints became byte-identical, among them four of _Geiss - Confetti (Kaleidoscope Mix)_ and three of _Geiss - Liquid Beats (janky ripple warp reflecto)_. None lost byte identity.

## What remains

`rad1 = -1*rad2 + 0.05/(rad2-0.08)` still differs from projectM in its low bits at most pixels. Near the pole at `rad2 = 0.08`, those bits move the tube's noise sample. Copies that write each part in full precision showed:

- `rad2` matches bit for bit when the copy also writes it out;
- when `rad2` feeds only `rad1`, neither side's `rad1` equals the float32 evaluation of that `rad2`: projectM's does at 58% of pixels, Mleko's at 77%;
- rounding the quotient before the sum changed nothing;
- the same expression applied to `uv.x*0.5` in place of `rad2` matches byte for byte.

The difference therefore depends on how each compiler evaluates `length` when it feeds the division. This round did not model it. _lightning_ still differs from frame 1 and fails from frame 60, and twelve originals still diverge: three first fail at frame 30, five at frame 60 and four at frame 90.

## Next difference

_Flexi - infused with the spiral_, one of the three originals that first fail at frame 30, was traced next. [Shape corners in projectM's float32](../shape-corner-sincos/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/explosion-noise-dither/corpus.json --select …
python3 verification/native/closeout.py verification/classic/explosion-noise-dither/corpus.json "$BATCH"
```
