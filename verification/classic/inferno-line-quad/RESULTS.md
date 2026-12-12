# Inferno: a smooth line's snapped quad

_ORB - Inferno_ fails from frame 90 against projectM 4.1.3 on the Apple M4 Pro. Its motion vectors are drawn at an alpha of 894, so one red level is a coverage step of 4.4×10⁻⁶. The [previous round](../inferno-motion-coverage/RESULTS.md) traced its first difference to the antialiased coverage of those lines. This round measured projectM's smooth-line coverage directly. It found that projectM draws a line only inside a quad reaching one pixel either side of the line, with corners snapped to 1/256 of a pixel. Widmo's coverage rule lit 16 pixels just outside that quad. The quad Widmo draws around each line stopped exactly one pixel either side, short of projectM's snapped corners, so it missed pixels projectM lit. Widmo now uses projectM's quad for both.

**At frame 79, Widmo now lights every pixel projectM lights.** It had left 34 pixels dark. With a warp that copies the image, 59 interior pixels still differ, down from 78. _ORB - Inferno_ still fails: its mean RGB error fell from 3.023 to 1.628 at frame 90 and from 5.341 to 4.995 at frame 120. _ORB - Quicksand_ now passes at frame 90 and fails only at frame 120, where its error fell from 6.411 to 5.667.

Replaying the 326 importable originals that draw motion vectors or shape outlines:

- gained 1 passing checkpoint and lost none;
- mean RGB error fell at 76 checkpoints and rose at 3, by at most 0.000013;
- byte-identical checkpoints rose from 1019 to 1020;
- mean RGB error over the corpus fell from 0.022662 to 0.021061.

The ledger still records **539 matches, 2 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json) · [Measurements](measurements.json)

![Frame 79 of Inferno with a copy warp: projectM, Widmo and the pixels that differ, before and after](frame-79-differences.png)

_Frame 79 of ORB - Inferno with a warp that copies the image. Left: projectM. Middle: Widmo. Right: interior pixels that differ, each drawn three pixels wide. Red marks pixels Widmo leaves dark where projectM lights them, blue the reverse, and grey pixels both light differently. Top: before, with 31 red, 6 blue and 41 grey. Bottom: after, with 0 red, 2 blue and 57 grey._

## The probe

A small macOS OpenGL program draws lines alone: width 1 with `GL_LINE_SMOOTH`, into an RGBA32F target with blending off. It then reads back every pixel's coverage. Its input was the 2,961 motion-vector segments of frame 79, taken from projectM's own clip coordinates by transform feedback in the [patched build](../inferno-motion-coverage/native.patch). Blending its coverage at Inferno's colour and alpha reproduced projectM's motion-vector pixels. [Probe source](lines2.mm)

Those segments light 93,874 pixels in projectM. Widmo's [snapped-line rule](../girlie-motion-snap/RESULTS.md) lit every one of them. It also lit 16 more, with coverage up to 7.6×10⁻⁴, which is enough to saturate red at this alpha. Its mean absolute residual over the lit pixels was 2.2×10⁻⁵.

## The quad

The smooth line's rasterizer produces fragments only inside a quad that runs from one pixel below the line to one pixel above it on the minor axis. Each of the quad's four corners snaps to the 1/256-pixel grid, as the line's ends already do. Under that test the rule lit 1 pixel that projectM left dark, instead of 16, and still lit all 93,874 that projectM lights. The remaining pixel is inside the quad, where the rule's coverage is 6.4×10⁻⁶. The same quad with unsnapped corners left all 16.

| Rule at frame 79                  | Pixels the rule lights that projectM leaves dark | Pixels projectM lights that the rule leaves dark |
| --------------------------------- | -----------------------------------------------: | -----------------------------------------------: |
| Snapped-line rule, before         |                                               16 |                                                0 |
| Quad with unsnapped corners       |                                               16 |                                                0 |
| Quad with snapped corners, as now |                                                1 |                                                0 |

## Sweeps of single lines

Horizontal lines with both ends exactly on pixel boundaries were swept across 300 heights. At 4,560 of their 4,584 pixels, projectM's coverage equalled one minus the minor-axis distance, rounded once to float32. The rest differ by one float16 step. The minor-axis term is therefore exact.

Horizontal lines with each end moved inside a 1/256-pixel cell were swept along the major axis: 600 lines, 11,388 pixels. projectM's shortfall from one minus the minor-axis distance was always a whole multiple of 2⁻¹⁷. It was not the interpolated snap shift that Widmo's rule subtracts: that model matched only 18 pixels exactly. The shift rounded up to the next 2⁻¹⁷ matched 7,632, and the best float32 interpolation tried was within 2⁻¹⁶ at 11,385. The major-axis term remains open.

## Production change

In [legacy-gpu.ts](../../../packages/widmo/src/legacy-gpu.ts), `smoothLineCoverage` now returns zero outside the quad. The quad's edges are the lines through the line's ends offset one pixel each way on the minor axis, each end snapped to 1/256 of a pixel. The motion-vector and shape-outline stages each draw a quad around every line, a pixel either side. A pixel whose centre lies just beyond that, inside projectM's snapped corners, got no fragment. The 34 pixels Widmo left dark at frame 79 were all lit by the rule itself, so the drawn quad left them dark. That quad now reaches a further 1/128 of a pixel, beyond the 1/512 a snapped corner can move. The two changes were made and measured together.

A unit test checks the rule against [projectM's coverage](quad-edges.json) for the 50 frame-79 segments with pixels on the quad's edges, in both the motion-vector and shape-outline stages. Of 1,823 pixels, 16 are dark in projectM. The rule must give zero at 15 of them and less than 10⁻⁵ at the other, and stay within 2×10⁻⁴ of projectM at every lit pixel. Without the change, it fails at segment 4, pixel (7, 23), with coverage 5.7×10⁻⁴.

## Fixture

The [fixture](../../fixtures/motion-vector-quad.milk) is _ORB - Inferno_ with a warp that copies the image exactly and a composite that shows the history, so frame 79 shows the motion vectors on black. A browser test compares its frame 79 with [projectM's](fixture/79.png). It requires that Widmo leave no pixel dark that projectM lights. It passes with the change and fails without it, at 34 pixels. [Fixture measurements](fixture-metrics.json)

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. With and without the change, every original's translated stages and frame-data size were compared. That found 326 importable originals whose output changes: all those that draw motion vectors or shape outlines. They were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 33 of them. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      539 |      539 |
| Passing checkpoints gained or lost                         |        — |   +1, −0 |
| Byte-identical checkpoints of all 541 importable originals |     1019 |     1020 |
| Mean RGB error over all 2,705 checkpoints                  | 0.022662 | 0.021061 |

| Frame | _Inferno_ before | _Inferno_ after | _Quicksand_ before | _Quicksand_ after |
| ----: | ---------------: | --------------: | -----------------: | ----------------: |
|    90 |            3.023 |           1.628 |              1.661 |             0.575 |
|   120 |            5.341 |           4.995 |              6.411 |             5.667 |

_Stahlregen + Flexi - dots (layered)_ became byte-identical at frame 120. Mean RGB error rose at three checkpoints, by at most 0.000013: _Rovastar - Jester's Surreal Tornado_ at frame 90, _Eo.S. + Phat - Emergent factors_ at 120 and _phat + Eo.S. - TesellatingFractal_Mix3_ at 30.

## What remains

_ORB - Inferno_ and _ORB - Quicksand_ still diverge. At frame 79, with the copy warp, 57 interior pixels are lit by both renderers to different levels and 2 are lit by Widmo alone. What remains is the major-axis term of projectM's coverage. It loses whole multiples of 2⁻¹⁷ that no tried model reproduces pixel for pixel, and at an alpha of 894 every such step is about a level of red.

## Next difference

The next round swept single lines for the major-axis term. projectM's position along the line is a float32 value, but neither exact interpolation nor the weight the GPU itself interpolates over the quad reproduces it, so no rule was found. [The smooth line's interpolation along its length](../inferno-interpolation/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/gentle-spiro-rows/corpus.json --select …
python3 verification/native/closeout.py verification/classic/gentle-spiro-rows/corpus.json "$BATCH"
```

The probe builds with `clang++ -std=c++17 -framework OpenGL -framework AppKit lines2.mm`. It reads lines as clip coordinates `x1 y1 x2 y2` on standard input. With no arguments it prints `index x y coverage` for every pixel near each line, rows counted from the bottom.
