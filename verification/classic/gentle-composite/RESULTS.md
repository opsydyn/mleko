# Gentle happiness: the composite's rotated samples

_martin - gentle happiness_ matches projectM 4.1.3 at all five checkpoints, and its history copy matches at every frame. Its composite still differs at 116 of 120 frames: 8,913 pixels in all, none by more than three levels, from one pixel at frame 3. This round traced that pixel to the composite's rotated samples of the image. It measured how projectM's compiler groups the rotation, but that grouping explains few of the differences. No production code changes, and the ledger is unchanged. [Measurements](measurements.json)

## Finding the sample

The composite takes the maximum of seven samples of the image, at `uv` rotated by `6.28*n/6` for `n` from 0 to 6, each offset by `0.5 + 0.1*q1`. It then subtracts `rad/2`, scales by `slow_roam_cos`, and takes the maximum with a noise term that samples at a coordinate depending on the result. Pixel (413, 138) at frame 3 is 31 in projectM and 30 in Widmo.

Copies of the preset wrote values bit-exactly through the composite, each read twice for 32 fractional bits, with uniform scales so the compiler cannot fold the measurement into what it measures. At frame 3:

- `ret1.x` before the final scale differs at 29 pixels, and the loop's maximum at 31.
- `rad` and `slow_roam_cos.x` are equal everywhere.
- Running the loop for one `n` at a time, each rotated sample differs at between 2 and 40 pixels. At (413, 138) only the sample at `n = 4` differs: 0.0835784 in projectM and 0.0838235 in Widmo.
- With the loop fixed at `n = 4`, `uv`, `cos` and `sin` are equal in both renderers at all 256,000 pixels. `aspect` is (1, 0.625) and `q1` is 1.

## The rotation's grouping

With `u` and `v` the components of `uv − 0.5` before the aspect scale, projectM's rotated coordinates fitted these forms at 64,000 sampled pixels:

| Coordinate | Form                                                       | Matches projectM |
| ---------- | ---------------------------------------------------------- | ---------------: |
| `uv2.x`    | `round(u*c) − round(v*round(0.625*s))`                     |           63,997 |
| `uv2.x`    | `round(u*c) − round(round(0.625*v)*s)`, as Widmo writes it |           37,292 |
| `uv2.y`    | `fma(v, round(0.625*c), round(u*s))`                       |           63,812 |
| `uv2.y`    | `round(u*s) + round(round(0.625*v)*c)`, as Widmo writes it |           47,899 |

projectM's compiler moves the aspect factor from `uv` onto the rotation's sine and cosine, which are constant for each `n`. For `uv2.y` it also fuses the second product into the first.

Widmo's own readout of `uv2.x` matched the form it emits at only 36,155 of 64,000 pixels. So its readout copy does not show what its sampling path computes, and these readouts cannot say which coordinate Widmo samples at.

## Applying the grouping

Widmo's emitted composite was edited for this preset alone, rendered for 120 frames against projectM, and then restored:

| Composite                                         | Frames differing | Pixels differing |
| ------------------------------------------------- | ---------------: | ---------------: |
| As Widmo emits it                                 |              116 |            8,913 |
| projectM's rotation grouping                      |              116 |            8,698 |
| The grouping, with the sample coordinate held too |              116 |            8,698 |

The grouping removed 2% of the differing pixels and left frame 3's pixel. At (413, 138) both groupings give the same coordinate. So the remaining difference is not in the rotation's arithmetic as written. It lies in the coordinate Widmo's compiled shader actually samples at, or in the filter's rounding there.

## What remains

The next step would be projectM's and Widmo's sampled values emulated from the image's texels. An attempt to map texels to coordinates reproduced only 13% of the measured samples at `n = 0`, so the mapping is not yet right. With no pixel off by more than three levels and all checkpoints passing, this composite was left as it is.

## Next difference

The passing originals with the most remaining error were traced next. Nine sample the cells image, which projectM loads through `stb_image` and SOIL's alpha multiply, taking a level from every channel value of 128 and above. Widmo now bundles the image as projectM holds it, and four of the nine became byte-identical at all five checkpoints. [The cells image as projectM loads it](../soil-texture/RESULTS.md)

## Reproduce the measurements

```sh
WIDMO_TEXTURE_DIR=packages/widmo/assets bun verification/native/corpus.ts "$REFERENCE" "$READOUT_COPY"
```

Each readout copy replaces the composite's tail with `ret = floor(frac((v)*float3(q12,q13,q14))*256)/255;` and adds `q12=1; q13=256; q14=65536;` to the frame equations.
