# Quicksand: smooth-line coverage at high motion-vector alpha

_ORB - Quicksand_ still diverges from projectM 4.1.3 on the Apple M4 Pro, at frames 90 and 120. This trace found no rule that Mleko gets wrong. The divergence comes from the precision of the reference GPU's smooth-line coverage, which one frame of the preset amplifies about 894 times. The ledger records it as a precision limit, and the counts stay at **527 matches, 14 visual divergences and 11 original-byte import failures**. [Current ledger](../mindblob-compound/corpus.json) · [Measurements](measurements.json)

| Frame | Mean RGB error | Pixels changed | Result                      |
| ----: | -------------: | -------------: | --------------------------- |
|    90 |           1.66 |          4.82% | fails: more than 3% changed |
|   120 |           6.41 |         19.82% | fails                       |

![Quicksand and a motion-vector probe: projectM, Mleko and the pixels that differ](frame-79.png)

_Left: projectM. Middle: Mleko. Right: the pixels that differ, in grey by 1 to 3 levels and in red by more. Top: a copy of Quicksand that shows the feedback image's texels, at frame 79. Middle: the same copy at frame 120. Bottom: the `mvq` probe at frame 4, after a single frame of motion vectors at alpha 894._

## Where the frames diverged

The texel copy matches projectM byte for byte at every frame up to 78, while the image is black. At frame 78 an audio spike sets `q3` to 896, and the preset's `mv_a = q3 - 2` draws one frame of 64 × 48 motion vectors at alpha 894, with `mv_l` 4.95 and a per-pixel zoom of 0.98.

- At frame 79, 269 pixels differ, 132 of them by more than 3 levels: 109 brighter in projectM and 23 brighter in Mleko. They are isolated pixels across the frame.
- The preset's feedback then grows them. At frame 120, 147,204 pixels differ and the mean error is 3.26.

projectM multiplies the vertex alpha by the line's coverage before the colour is clamped to the eight-bit target. Mleko does the same. At alpha 894, any pixel with coverage above 1/894, about 0.0011, takes the full colour. A coverage difference of 1e-4 at a line's faint edge therefore moves a pixel by about 12 levels.

## What the probes ruled out

Three probes draw motion vectors once, at frame 3, over a black image, and copy it unchanged afterwards. Each was compared with a fresh projectM capture at frame 4.

| Probe             | Grid    | `mv_l` | Alpha | Pixels differing | Over 3 levels |
| ----------------- | ------- | -----: | ----: | ---------------: | ------------: |
| `mvq`             | 64 × 48 |   4.95 |   894 |               87 |            67 |
| `mvs`             | 32 × 24 |      2 |     1 |              118 |             0 |
| `mvl`, zoom 0.999 | 16 × 12 |    100 |     1 |            2,662 |             0 |

`mvq` reproduces Quicksand's frame-79 difference. At alpha 1 the same kind of difference stays within one level.

`mvl` multiplies each vector's offset from the motion map by 100. Its far ends still agree within 3 levels, so the value each renderer reads from the motion map agrees to about 3 × 10⁻⁷. Builds of Mleko with the following changes were replayed against the `mvs` probes:

- **Map orientation.** Drawing the map bottom-up and sampling it at `(x, 1 − y)`, as projectM does, changed no pixel.
- **Filter precision.** Filtering the half-float map at full float precision moved 9,311 pixels, 5,820 by more than 3 levels. Both renderers use the hardware filter.
- **Sample position.** Moving the sample row by one float step either way changed no pixel.
- **Grid positions.** Dividing the grid positions with correct rounding, as projectM does on the CPU, changed 3 pixels.

The map, its sampling and the vector ends are therefore not the cause.

## Smooth-line coverage

An earlier native probe drew 3,000 lines with known ends and read their coverage as floats, 118,611 pixels in all. Mleko's coverage rule, the [snapped smooth-line coverage](../girlie-motion-snap/RESULTS.md), agrees within 1 × 10⁻⁴ at 99.4% of them, and the largest error is 0.0028.

At alpha 894 those small errors decide the faint edges. Scored as projectM would draw them at that alpha, 58 of the probe's pixels differ by more than 3 levels: 44 brighter in Mleko and 14 brighter in projectM. That matches `mvq`'s 67 over 3,072 lines.

projectM's coverage comes in whole multiples of 2⁻¹⁵, with about one step of noise against the rule. Its faint edges also read as if each line sat about 3 × 10⁻⁵ of a pixel further along its minor axis. The best constant shift brings the 58 pixels down to 46. Rounding to 2⁻¹⁵, with or without the shift, does no better. Matching the rest would mean reproducing the GPU's fixed-point line smoothing, which this round did not attempt.

## What remains

- Quicksand stays divergent at frames 90 and 120. It matches at frames 1, 30 and 60.
- Only frames where a preset raises motion-vector alpha well above 1 amplify this residue. At alpha 1, the probes stay within 3 levels.
- No production code changed in this round, so no corpus replay was needed.

## Next difference

_Goody - Vertigo_ was traced next. Its first difference came from the [warp angle that macOS `atan2f` returns](../vertigo-warp-angle/RESULTS.md).
