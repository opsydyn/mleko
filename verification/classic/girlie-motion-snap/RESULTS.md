# Girlie affairs and snapped motion-vector lines

_martin - girlie affairs_ first differed from projectM 4.1.3 on the Apple M4 Pro at frame 2, at 4,710 pixels across the image. The difference starts in its motion vectors. projectM draws them as 1-pixel smooth lines, and on the reference GPU each line's endpoints snap to a 1/256-pixel grid on its major axis before coverage is computed. Mleko measured coverage from the unsnapped line, which left most pixels a fraction of a level brighter. Mleko now applies the snap. A native probe measured 16,110 line pixels; the new rule reproduces them within 0.0001 for 98.5% of lines, and gives projectM's 8-bit value for 99.2% of pixels instead of 80.3%. Frame 2 of _girlie affairs_ now differs at 873 pixels, and differing pixels over 120 frames fell from 6.0 million to 3.7 million. It still fails at frame 60, from a second, independent difference that starts at frame 24. Replaying the 148 importable originals that draw motion vectors gained no checkpoints and lost none. Mean RGB error fell at 312 checkpoints and rose at 5, byte-identical checkpoints rose from 525 to 528, and mean RGB error over the corpus fell from 0.19125 to 0.18639. The ledger still records **524 matches, 17 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

## Where the frame diverged

After the [wave-alpha correction](../liquid-beats-wave-alpha/RESULTS.md), _girlie affairs_ was one of three originals that fail at a single checkpoint: at frame 60 its mean RGB error was 4.76 and 20% of pixels changed. Over 120 consecutive frames it matched projectM only at frame 1. Frame 2 differed at 4,710 pixels, by one level in one or two channels. [Frame-2 trace](trace.json)

| Copy                                                  | First differing frame | Pixels there |
| ----------------------------------------------------- | --------------------: | -----------: |
| The original                                          |                     2 |        4,710 |
| Composite shader shows the feedback image's texels    |                     2 |          497 |
| The same, with motion vectors off                     |                    24 |           28 |
| Only the motion vectors, white at full alpha on black |                     3 |          501 |

The 497 feedback pixels have the preset's motion-vector colour, 0.6, 0.2 and 0.7. In the white copy, Mleko was one level brighter at 497 of the 501 and never darker, at every brightness from 10 to 253.

## projectM's smooth lines

projectM draws motion vectors with `GL_LINES` and `GL_LINE_SMOOTH` at width 1. A probe drew one such line at a time through the same OpenGL implementation into a 32-bit float target with blending off, so the alpha it writes is the line's coverage. It drew 3,000 lines of 1 to 5 pixels in random directions, and controlled sweeps of horizontal lines. [Probe](lines.mm) · [Retained measurements](line-coverage.json)

Mleko's coverage was `1 − |offset|`, with the offset measured along the minor axis from the pixel centre to the line. That fits projectM to within 0.003, but projectM's coverage was lower by 0.00077 on average, independent of the coverage and the slope. The sweeps showed where it comes from:

- A horizontal line from x 100.3 to 106.7 lost 3, 2, 1, 0, 0.97, 1.97 and 2.97 of 1/4096 in its seven columns, the same in every row it touched.
- Lines from x 100.3 of nine other lengths lost 3.19/4096 in every column.
- Lines whose ends lie on a 1/256-pixel grid lost nothing.

Snapping 100.3 to the nearest 1/256 moves it by 0.2/256, which is 3.2/4096. The loss is the snap's displacement of the ends, interpolated along the line, and it is never more than 1/512.

| Rule                                                                         | Mean error |               Lines within 0.0001 | 8-bit values matching |
| ---------------------------------------------------------------------------- | ---------: | --------------------------------: | --------------------: |
| `1 −                                                                         |     offset | ` from the unsnapped line, before |               0.00077 | under 5% | 80.3% |
| Less a constant 0.00077                                                      |    0.00055 |                                 — |                 86.3% |
| Ends snapped on both axes                                                    |    0.00078 |                                 — |                 79.6% |
| Major-axis ends snapped, offset from the snapped line, less the snap's shift |   0.000029 |                             98.5% |                 99.2% |

_Errors are of coverage, over all 16,110 lit pixels of the random lines. 8-bit values are coverage times 255, rounded._

Ends shared another rule. A pixel whose centre lay exactly on a snapped end of the major axis, within the line's width, was lit at the lower end in all 18 cases and at the upper end in none of 10. The span is half-open.

The rule, in window coordinates with y up as OpenGL counts them:

1. The line's major axis is x when `|Δx| ≥ |Δy|`.
2. Each end's major coordinate rounds to the nearest 1/256 of a pixel. The minor coordinates stay as they are.
3. A pixel is on the line when its centre's major coordinate lies from the lower snapped end, inclusive, to the upper, exclusive.
4. Its coverage is `1 − |offset| − |shift|`, where the offset is measured on the minor axis from the line through the snapped ends, and the shift is the ends' snap interpolated to the pixel.

The remaining 0.8% of 8-bit misses are pixels where the rule is within 1/2048 of a rounding boundary, and two lines near 45° whose error reached 0.0035.

## Production change

The motion-vector stage computes each line's ends in projectM's window coordinates, through the GPU's [viewport product](../ouboros-viewport-product/RESULTS.md), and evaluates the rule above in a shader function at each pixel centre. The line's quad reaches 1/128 of a pixel past each end so the snapped span stays inside it. The motion map, the minimum length, the colour and the blend are unchanged. [Motion-vector stage](../../../packages/mleko/src/legacy-gpu.ts)

A unit test runs the emitted shader function as JavaScript against 68 retained native lines: the first 40 random lines, 12 with pixels on snapped ends, and 16 horizontal lines from the sweeps. It requires each lit pixel within 0.0001 of projectM's coverage and each unlit one to be 0. The rule before the change misses by up to 0.0029 on the random lines and lights pixels projectM leaves dark at the ends. Each of nine targeted mutations fails the test: no snapping, snapping to 1/512, keeping the shift, measuring from the unsnapped line, closing the span at the top, opening it at the bottom, taking the span from the unsnapped ends, choosing the major axis differently and snapping the minor coordinates too.

## Regression fixture

The [fixture](../../fixtures/motion-vector-snap.milk) draws white motion vectors at full alpha over black on a 31.999994 by 24 grid, over a fixed per-pixel motion, and keeps the image so each frame adds the vectors it draws. Before the change, 2,338 to 2,620 pixels differed from projectM at each checkpoint after the first. With it, 159 to 306 do, and 25,060 over 120 frames instead of 272,772. Lines whose ends are a hair from projectM's still move a pixel by a level where an end crosses a snapping boundary, and a few lines fall elsewhere entirely, by up to 252 levels in both runs. The comparison allows at most 400 differing pixels at each checkpoint. [Fixture measurements](fixture-metrics.json)

![Motion-vector pixels differing from projectM at frame 3: before and after the change](motion-differences.png)

_Frame 3 of the white motion-vector copy of_ girlie affairs*, the first frame its vectors reach the image. Orange marks a pixel whose RGB bytes differ from projectM's, over a dimmed copy of projectM's frame. Top: before the change, 501 pixels. Bottom: after it, 31.*

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. The change affects the 148 importable originals whose stages draw motion vectors. They were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references, in three batches chained through each other's ledgers. Measurements changed for 83 of them. No outcome changed, and no checkpoint changed between passing and failing. [Replayed originals](affected.json)

| Measure                                                    |  Before |   After |
| ---------------------------------------------------------- | ------: | ------: |
| Originals matching at all five checkpoints                 |     524 |     524 |
| Passing checkpoints gained or lost                         |       — |  +0, −0 |
| Byte-identical checkpoints of the 148 replayed originals   |      85 |      88 |
| Byte-identical checkpoints of all 541 importable originals |     525 |     528 |
| Mean RGB error over all 2,705 checkpoints                  | 0.19125 | 0.18639 |

The largest falls are in originals that still diverge: _ORB - Quicksand_ from 8.35 to 6.41 at frame 120 and from 2.63 to 1.66 at frame 90, and _ORB - Inferno_ from 4.53 to 2.97 at frame 90, where 9.3% of pixels still change. _Rovastar - Tripmaker (Space Trip Mix)_, which matches, fell from about 0.5 to under 0.09 at four checkpoints. _girlie affairs_ fell at all four of its later checkpoints but still fails at frame 60, at 4.68. Three checkpoints became byte-identical and none lost byte identity.

Of the 740 replayed checkpoints, mean RGB error fell at 312 and was unchanged at 423. It rose at five, all in originals that still match, by at most 0.0018.

## Next difference

With its motion vectors off, the feedback copy of _girlie affairs_ matches projectM byte for byte at frames 1 to 23 and first differs at frame 24, at 28 pixels, growing to 4,337 by frame 53. That difference is independent of the motion vectors. The [outline correction](../girlie-shape-outlines/RESULTS.md) traces it. The motion vectors themselves still differ at a few pixels a frame where an end lies near a snapping boundary.

## Reproduce the comparison

Run these commands from the repository root. The automated regression requires Chrome with hardware WebGPU and uses the retained native images.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison motion-vector-snap'
```

To measure native line coverage on macOS, compile the probe and pass it lines as four clip coordinates each on standard input. It prints each covered pixel as the line's index, the column and row with y up, and the coverage.

```sh
clang++ -std=c++17 -Wno-deprecated-declarations -framework AppKit -framework OpenGL \
  verification/classic/girlie-motion-snap/lines.mm -o "$work/lines"
echo "-0.6865625 0.0025 -0.6665625 0.0025" | "$work/lines"
```

To regenerate the native fixture frames, build the pinned reference with `bash verification/native/build.sh` and set `REFERENCE` to the executable it prints.

```sh
MLEKO_CAPTURE_ONLY=1 MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" \
  bun verification/native/corpus.ts "$REFERENCE" verification/fixtures/motion-vector-snap.milk
```

To replay the originals, pass each name in [affected.json](affected.json) to the batch comparator as an anchored `--select` pattern. Then close out the batch against the previous ledger.

```sh
python3 -c 'import json, re, sys; sys.stdout.write("".join("--select\0^" + re.escape(r["name"]) + "$\0" for r in json.load(open(sys.argv[1]))))' \
  verification/classic/girlie-motion-snap/affected.json |
  xargs -0 python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/liquid-beats-wave-alpha/corpus.json
python3 verification/native/closeout.py verification/classic/liquid-beats-wave-alpha/corpus.json "$BATCH"
```
