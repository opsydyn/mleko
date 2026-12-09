# Inferno: motion-vector coverage at an alpha of 894

_ORB - Inferno_ fails from frame 90 against projectM 4.1.3 on the Apple M4 Pro, with mean RGB error 3.023 at frame 90 and 5.341 at frame 120. This round traced its first difference to the antialiased coverage of its motion-vector lines. It found no fix: matching it needs projectM's line coverage to about 4×10⁻⁶, beyond what Widmo's coverage model has been measured to. No production code changes, and the ledger is unchanged. [Measurements](measurements.json)

Frames 1 to 78 are black in both renderers. The frame equations set `mv_a = q3 - 2`, where `q3` is the frame's volume divided by a running average, and the motion vectors first draw at frame 79. There `mv_a` is 894.02. A line pixel's red level is 255 × min(1, 894 × coverage), so every coverage above 1/894 saturates, and one level of red is a coverage step of 4.4×10⁻⁶.

![Part of frame 79 of Inferno's motion vectors under a copy warp: projectM, Widmo and the pixels that differ](frame-79-detail.png)

_Columns 64 to 127 and rows 0 to 23 of frame 79, with a warp that copies the image, magnified eight times. Left: projectM. Middle: Widmo. Right: the pixels that differ, grey by 1 to 3 levels, red by more._

## Finding the motion vectors

Each variant below is the original with a composite that shows the history.

| Variant                          | Frames differing of 120 | Pixels differing | First differing frame |
| -------------------------------- | ----------------------: | ---------------: | --------------------: |
| The history copy                 |                      42 |        5,372,255 |                    79 |
| Motion vectors off               |                      33 |              723 |                    81 |
| Warp cleared every frame         |                       0 |                0 |                     — |
| Warp copies the image, 80 frames |                       2 |              764 |                    79 |

With the motion vectors off, no pixel differs by more than three levels at any frame. A cleared warp shows no motion vectors in either renderer, because projectM draws them onto the previous frame before the warp, and Widmo does the same. With a warp that copies the image, frame 79 shows the motion vectors drawn on black, and 287 pixels differ.

## The motion map and the segment ends

A separate build of projectM 4.1.3 was patched to read its motion-vector UV map and capture every segment's clip coordinates by transform feedback at frame 79. Its frames were byte-identical to the reference build's at all 80 frames captured. [Patch](native.patch)

For Widmo's map, a temporary stage wrote each texel's float16 bits through a copy warp sampled at texel centres, with the borders off. Widmo's map equalled projectM's at 511,965 of 512,000 values, and the other 35 differed by one float16 step.

From projectM's map, a bilinear sample with weights rounded to 1/256 and the result rounded to float16, followed by projectM's length rule, reproduced 2,920 of the 2,961 segment ends within 1/256 pixel. The other 41 lie in one grid row, where the exact weighted value is 0.004 of a float16 step above a tie and the model rounds it up, as projectM did not. Widmo's map gave the same ends as projectM's at every segment under this model. Widmo samples the map on the same GPU.

## The coverage

At the 287 differing pixels, the coverage implied by each renderer's red level differs by at most 8.6×10⁻⁴. At 30 of them Widmo drew nothing where projectM's red implies coverage below 6×10⁻⁴; at 4, the reverse. The [snapped-line rule](../girlie-motion-snap/RESULTS.md) reproduced projectM's coverage within 10⁻⁴ for 98.5% of measured lines, which is enough at ordinary alpha but is 23 red levels here. projectM produced every partial red level from 1 to 254 at frame 79, so its coverage shows no coarse quantization that a rule could match by rounding.

## What remains

_ORB - Inferno_ and _ORB - Quicksand_ are the two originals that still diverge. Quicksand sets `mv_a = q3 - 2` with the same `q3` and `mv_l`, so its motion vectors are drawn at the same large alpha; this round did not trace it.

Matching these would need projectM's smooth-line coverage itself. At an alpha near 894, each covered pixel reads coverage to about 4×10⁻⁶, so isolated segments drawn by projectM at such an alpha, swept across subpixel positions and orientations, would measure it far more finely than earlier probes could.

## Next difference

The next round measured projectM's smooth-line coverage with a native probe that draws Inferno's frame-79 segments alone. projectM's rasterizer lights nothing outside a quad one pixel either side of the line, with its corners snapped to 1/256 of a pixel. Widmo now uses that quad, and no longer leaves dark any pixel projectM lights at frame 79. The major-axis coverage term remains open. [A smooth line's snapped quad](../inferno-line-quad/RESULTS.md)

## Reproduce the comparison

```sh
WIDMO_MV_DIR="$OUT" WIDMO_MV_FRAME=78 bun verification/native/corpus.ts "$PATCHED_REFERENCE" "$PRESET"
```

`WIDMO_MV_FRAME` is projectM's frame counter, one less than the capture frame.
