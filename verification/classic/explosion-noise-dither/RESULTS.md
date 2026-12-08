# Explosion 3: the noise dither's coordinate sum

_Geiss - Explosion 3_ now matches projectM 4.1.3 on the Apple M4 Pro at all five checkpoints, and byte for byte at all 120 consecutive frames. After the [double-line correction](../vertigo-double-line/RESULTS.md) it failed only at frame 120, with a mean RGB error of 1.90.

Its warp shader dithers the image with a noise texture:

```hlsl
float2 dither_uv = uv_orig*texsize.xy*texsize_noise_lq.zw + rand_frame.xy;
ret.xyz += (tex2D(sampler_noise_lq, dither_uv).xyz-0.5)/256.0*15;
```

projectM rounds the product, then adds `rand_frame`. Widmo already rounded such a product through `modf`, recombining its whole and fractional parts so that Metal could not fuse the product into the sum. Metal instead added the whole part after `rand_frame`, which rounded the sum twice and left the coordinate one float32 step low at some pixels. Where a bilinear weight lay near a rounding point, that step moved the noise sample by one level, and the shader's feedback grew the differences. Widmo now also observes the recombined product through its bits before the sum.

Replaying the 214 importable originals whose shaders change gained 4 checkpoints and lost 1:

- two more originals match at all five checkpoints, _Explosion 3_ and _martin - volcano_;
- byte-identical checkpoints rose from 757 to 782;
- mean RGB error over the corpus fell from 0.17454 to 0.17148.

The ledger now records **529 matches, 12 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 120 of Geiss - Explosion 3: projectM, Widmo and the pixels that differ, before and after the change](frame-120.png)

_Frame 120 of Geiss - Explosion 3. Left: projectM. Middle: Widmo. Right: the pixels that differ, grey by 1 to 3 levels, red by more. Top: before the change, 85,743 pixels differ, 70,174 of them by more than 3 levels. Bottom: after it, none._

## Where the frames diverged

The preset first differed from projectM at frame 27, at 3 pixels by one level, and its feedback grew the differences from there. [Frame trace](trace.json)

| Frame | Pixels differing, before | Over 3 levels | Mean RGB error | After |
| ----: | -----------------------: | ------------: | -------------: | ----: |
|    27 |                        3 |             0 |          0.000 |     0 |
|    33 |                       12 |             1 |          0.000 |     0 |
|    60 |                    1,715 |           341 |          0.007 |     0 |
|    90 |                   28,205 |        16,073 |          0.329 |     0 |
|   120 |                   85,743 |        70,174 |          1.896 |     0 |

Diagnostic copies ruled out each input of the dither:

- **The random offset.** projectM's `rand_frame` values, traced from the library, equal Widmo's in all 240 warp and composite draws: 368 constructor draws, then 28 for each shader in each frame.
- **The filter.** A copy that sampled an 8-bit image at swept sub-texel offsets matched byte for byte. Both sides use the same hardware filter, with weights in steps of 1/256 and results rounded to 1/16 of a level.
- **The coordinate's parts.** Copies that wrote the low bits of `uv_orig` and of the product matched byte for byte. The sum with the offset did not: Widmo's was one float32 step low at some pixels, and never high.

A copy that samples the noise at the preset's coordinate, with offsets from `q` values in place of `rand_frame`, reproduced the difference deterministically. At its worst frame, 25,976 pixels differed, all where the horizontal weight lay 1/128 of a step below a rounding point. Above a coordinate of 1, one float32 step of the coordinate is 1/128 of a weight step.

Three builds of the translator's rounding helper were each compared with projectM:

- **Bits observed, without `modf`.** The noise copy and _Explosion 3_ matched at every frame. An [earlier trace](../ouboros-product-sums/RESULTS.md) showed that Metal folds the product sum of _Ouboros (Metal Finish 2)_ through this barrier alone.
- **`modf`, then the bits, for every rounded product.** The noise copy and _Explosion 3_ matched, but the [compound-sum fixture](../mindblob-compound/RESULTS.md) failed from frame 30.
- **`modf`, then the bits, for a product summed with a varying term only.** The noise copy, _Explosion 3_ and all 74 retained fixtures matched. This build was kept.

## Production change

[shader-width.ts](../../../packages/widmo/src/shader-width.ts) rounds a product that a sum adds to a varying term with a new helper, `roundedTerm`. [legacy-gpu.ts](../../../packages/widmo/src/legacy-gpu.ts) defines it as the `modf` observer followed by the select barrier on the value's bits. Products on the right of a compound `+=` or `-=` keep the `modf` observer alone, which matched projectM for _Flexi - mindblob 2.0_.

The unit test for products in sums now expects the new helper for each sum it covers, including `uv_orig*texsize.xy*texsize_noise_lq.zw + rand_frame.xy`. It failed before the change.

While tracing, projectM was also found to print long shader literals with six significant digits, so `0.000003814697265625` became `3.8147e-06`. The originals replayed here were not traced for it.

## Regression fixture

The [fixture](../../fixtures/noise-coordinate-sum.milk) samples the noise at the preset's coordinate, with offsets from `q` values that repeat every 30 frames. Each checkpoint from frame 30 uses the offsets of the noise copy's worst frame. [Fixture measurements](fixture-metrics.json)

| Rule                             | Frames differing of 120 | Pixels differing | Over 3 levels |
| -------------------------------- | ----------------------: | ---------------: | ------------: |
| `modf`, then bits, for sum terms |                       0 |                0 |             0 |
| `modf` only, as before           |                      28 |          138,828 |             0 |

With the change, the fixture matches projectM byte for byte at all 120 frames, and the comparison requires byte identity. With the previous helper it differs at 24,066 pixels at each checkpoint from frame 30.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Emitting every importable original's shaders with and without the change found 214 whose shaders change. They were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 90 of them. [Replayed originals](affected.json)

| Measure                                                    |  Before |   After |
| ---------------------------------------------------------- | ------: | ------: |
| Originals matching at all five checkpoints                 |     527 |     529 |
| Passing checkpoints gained or lost                         |       — |  +4, −1 |
| Byte-identical checkpoints of all 541 importable originals |     757 |     782 |
| Mean RGB error over all 2,705 checkpoints                  | 0.17454 | 0.17148 |
| Mean RGB error over the 1,070 replayed checkpoints         | 0.41357 | 0.40584 |

_martin - volcano_ gained frames 60, 90 and 120. At frame 60 its error fell from 3.53 to 0.11, and the share of pixels that change fell from 12.0% to 0.4%.

Twenty-five checkpoints became byte-identical and none lost byte identity. They include four each of _Explosion 2_, _Explosion 3_ and _flexi - smouldering_.

Mean RGB error fell at 229 checkpoints and rose at 85. Rises above 0.05 came only in two originals that already failed:

- _martin - lightning [Goody tunnel artifact tweak]_ lost frame 60. Its error rose from 2.00 to 2.56, and the share of pixels that change rose from 2.7% to 3.5%, past the 3% limit.
- _ORB - Inferno_ rose from 2.97 to 3.02 at frame 90 and from 5.20 to 5.34 at frame 120.

_lightning_ differs from projectM from frame 1, at 72 pixels before the change and 70 after it, and its feedback grows that difference either way. Its frames 1 to 120 were traced with both builds. The change alters how the difference grows, from 14,867 pixels to 19,447 at frame 30, but it is not where the divergence starts.

## What remains

- _martin - lightning [Goody tunnel artifact tweak]_ differs from frame 1 and now fails from frame 60. This round did not trace its first difference.
- Twelve originals still diverge: three first fail at frame 30, five at frame 60 and four at frame 90. None fails at a single checkpoint.

## Next difference

_martin - lightning [Goody tunnel artifact tweak]_'s frame-1 difference was traced next. Part of it came from [the composite grid's radius and angle](../lightning-composite-polar/RESULTS.md), which now follow projectM's float32 values.

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/vertigo-double-line/corpus.json --select …
python3 verification/native/closeout.py verification/classic/vertigo-double-line/corpus.json "$BATCH"
```
