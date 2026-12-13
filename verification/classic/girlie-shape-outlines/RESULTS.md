# Girlie affairs and smooth shape outlines

_martin - girlie affairs_ now matches projectM 4.1.3 on the Apple M4 Pro at all five checkpoints, and passes all 120 consecutive frames instead of 100. After the [motion-vector correction](../girlie-motion-snap/RESULTS.md) it still failed at frame 60, from a difference that began at frame 24 in the outline of a small hexagon. projectM draws shape outlines as 1-pixel smooth line loops, which on the reference GPU follow the same snapped coverage as its motion vectors. Mleko measured them from the unsnapped line. A native probe also showed that the GPU picks a line's major axis from its snapped ends, x on a tie, which decides sides that run at exactly 45 degrees, as those of a hexagon at angle 0 do. Mleko now draws outlines by the snapped rule and picks the axis from the snapped ends, for outlines and motion vectors alike. Over 120 frames, differing pixels in _girlie affairs_ fell from 3.7 million to 116,520. Replaying all 541 importable originals gained one checkpoint and lost none. Mean RGB error fell at 319 checkpoints and rose at 8, by at most 0.0003, byte-identical checkpoints rose from 528 to 537 and mean RGB error over the corpus fell from 0.18639 to 0.18382. The ledger now records **525 matches, 16 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

## Where the frame diverged

A copy of _girlie affairs_ whose composite shader shows the feedback image's texels, with its motion vectors off, matched projectM byte for byte at frames 1 to 23. At frame 24 it differed at 28 pixels, growing to 4,337 by frame 53, and it failed from frame 47. At frame 24 the preset's first shape appears: an untextured hexagon of radius 0.035 at angle 0, near column 342 and row 185, with an opaque outline. Copies that drew only part of it located the difference. [Frame-24 trace](trace.json)

| Copy                    | First differing frame | Pixels there | Over 120 frames |
| ----------------------- | --------------------: | -----------: | --------------: |
| Motion vectors off      |                    24 |           28 |         268,564 |
| Shape fill only         |                    40 |            1 |             361 |
| Shape outline only      |                    24 |           34 |         359,133 |
| Custom waveform off too |                    24 |           28 |               — |

Thirty of the outline's pixels at frame 24 were one level brighter in one or two channels, as the motion vectors had been. The other four lay at the ends of the hexagon's two sides that run at exactly 45 degrees: Mleko lit two pixels projectM left dark, left one dark that projectM lit, and drew another too bright.

## projectM's outlines

projectM draws a shape's outline with `GL_LINE_LOOP` and `GL_LINE_SMOOTH` at width 1. A thick outline is the same loop drawn four times, its points moved by half a pixel right, then down, then left. A probe drew 400 polygons of 3 to 8 sides through the pinned OpenGL implementation into a 32-bit float target with additive blending, once as a line loop and once as separate lines. Both wrote the same coverage at all 89,713 lit pixels, so a loop is its sides drawn as lines. The [snapped-line rule](../girlie-motion-snap/RESULTS.md#projectms-smooth-lines), summed over the sides, reproduced each pixel within 0.0001 at 99.3% of pixels, with a mean error of 0.000026. [Probe](loops.mm)

The rule took the line's major axis from its exact ends. A hexagon at angle 0 in a 640 by 400 image has two sides whose exact ends differ by the same distance on both axes, so the choice is a tie, and rounding decides it. A second probe drew 3,000 lines of 2 to 8 pixels within a few 1/256-pixel steps of 45 degrees.

| Ends snapped to 1/256 of a pixel | Lines | x major | y major | Neither within 0.001 |
| -------------------------------- | ----: | ------: | ------: | -------------------: |
| Longer in x                      |   633 |     628 |       0 |                    5 |
| Longer in y                      |   629 |       0 |     628 |                    1 |
| A tie                            | 1,738 |   1,720 |       4 |                   10 |

_Four more lines fit both axes. Lines are counted by their snapped ends; 128 of them have exact ends longer on the other axis, or tied, and all 128 follow the snapped ends._

The GPU takes the major axis from the snapped ends, and x on a tie. The 16 lines that fit neither axis, and the 4 ties drawn as y, are unexplained. The retained measurements add 15 lines whose exact and snapped ends disagree, with every pixel near each line, unlit ones as 0. [Retained measurements](../girlie-motion-snap/line-coverage.json)

## Production change

The outline stage now gives each side's ends in projectM's window coordinates, through the GPU's [viewport product](../ouboros-viewport-product/RESULTS.md), and evaluates the snapped-line rule at each pixel centre, as the motion-vector stage does. Rows count from the bottom, as the rows of the target's clip coordinates do. The coverage function takes the major axis from the snapped ends, and so does the quad that carries it in both stages, which reaches a pixel either side of the line and 1/128 of a pixel past each end. Without that, a quad that took the other axis stopped short of the pixel beyond the end of a 45-degree side, which was the last pixel to differ at frame 24. [Outline and motion-vector stages](../../../packages/mleko/src/legacy-gpu.ts)

The coverage unit test now runs the function emitted by the motion-vector stage, the outline stage and the thick outline stage against 83 retained native lines, 15 of them diagonal. A mutation that takes the axis from the exact ends, and one that gives a tie to y, each fail it, as does the outline stage before the change. Two mutations only the GPU shows are caught by the regression fixture: the quad taking its axis from the exact ends, and rows counted from the top.

## Regression fixture

The [fixture](../../fixtures/shape-outline-lines.milk) draws 440 white outlines a frame on a black image, with no fill: 160 hexagons and 80 thick hexagons at angle 0, and 120 squares and 80 thick pentagons at changing angles. Its warp shader clears the image each frame. Before the change, 5,872 to 6,129 pixels differed from projectM at each checkpoint, 407 to 471 of them by more than 3 levels. With it, 165 to 230 differ, all but 0 to 2 of them by 1 to 3 levels. Counting rows from the top instead moves 15 to 23 pixels by more than 3 levels at each checkpoint, so the comparison allows at most 400 differing pixels and at most 6 differing by more than 3 levels. [Fixture measurements](fixture-metrics.json)

![Pixels differing from projectM at frame 40 of girlie affairs without motion vectors: before and after the change](outline-differences.png)

_Frame 40 of the copy of_ girlie affairs _that shows the feedback image without motion vectors. Orange marks a pixel whose RGB bytes differ from projectM's, over a dimmed copy of projectM's frame. Top: before the change, 1,286 pixels. Bottom: after it, 15._

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Shape outlines are common and the axis rule touches every motion vector, so all 541 originals that import were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references, in five batches chained through each other's ledgers. Measurements changed for 82 of them. [Replayed originals](affected.json)

| Measure                                                    |  Before |   After |
| ---------------------------------------------------------- | ------: | ------: |
| Originals matching at all five checkpoints                 |     524 |     525 |
| Passing checkpoints gained or lost                         |       — |  +1, −0 |
| Byte-identical checkpoints of all 541 importable originals |     528 |     537 |
| Mean RGB error over all 2,705 checkpoints                  | 0.18639 | 0.18382 |

_girlie affairs_ gained frame 60, where its error fell from 4.68 to 0.003, and its other checkpoints fell to at most 0.003 too. Other large falls are in _Goody - Ego Decontructor_, from 0.33 to 0.001 at frame 30 and from 0.28 to 0.002 at frame 120, and at frame 90 of _Rovastar - Sunflower Passion (Simple Mix)\_phat+Eo.S. werid_angle_mix_, from 0.14 to 0.004. Nine checkpoints became byte-identical, three of them in _ORB - Acid Lamp_, and none lost byte identity.

Of the 2,705 checkpoints, mean RGB error fell at 319 and was unchanged at 2,378. It rose at eight, all in originals that still match, by at most 0.0003.

## Next difference

The motion-vector-free copy of _girlie affairs_ now matches byte for byte at frames 1 to 26 and differs at 812 pixels over 120 frames, first at one pixel at frame 27. Its fill-only copy differs from frame 40. Sixteen originals still diverge. Two fail at a single checkpoint: _Unchained - Free to Feel (Valium Remix)_ at frame 90 and _Flexi - mindblob 2.0 [stahlregens glass texture garden mix]_ at frame 120. _Free to Feel_ now matches: [video echo passes and motion-vector counts](../free-to-feel/RESULTS.md).

## Reproduce the comparison

Run these commands from the repository root. The automated regression requires Chrome with hardware WebGPU and uses the retained native images.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison shape-outline-lines'
```

To measure native loop coverage on macOS, compile the probe and pass it polygons on standard input: 0 to draw a line loop or 1 to draw separate lines, the number of points, then each point's two clip coordinates. It prints each covered pixel as the polygon's index, the column and row with y up, and the summed coverage.

```sh
clang++ -std=c++17 -Wno-deprecated-declarations -framework AppKit -framework OpenGL \
  verification/classic/girlie-shape-outlines/loops.mm -o "$work/loops"
echo "0 3 -0.5 -0.5 -0.45 -0.48 -0.47 -0.42" | "$work/loops"
```

To regenerate the native fixture frames, build the pinned reference with `bash verification/native/build.sh` and set `REFERENCE` to the executable it prints.

```sh
MLEKO_CAPTURE_ONLY=1 MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" \
  bun verification/native/corpus.ts "$REFERENCE" verification/fixtures/shape-outline-lines.milk
```

To replay the originals, run the batch comparator over all of them against the previous ledger and close the batch out.

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --full --baseline verification/classic/girlie-motion-snap/corpus.json
python3 verification/native/closeout.py verification/classic/girlie-motion-snap/corpus.json "$BATCH"
```
