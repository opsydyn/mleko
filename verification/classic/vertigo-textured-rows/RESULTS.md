# Vertigo revisited: textured shapes in projectM's rows

_Goody - Vertigo - revisited_ failed from frame 30 against projectM 4.1.3 on the Apple M4 Pro. After the [stored-product change](../vertigo-stored-product/RESULTS.md) it first differed at frame 9, at one pixel by one level of blue, in its additive textured shape. The difference came from which way up the shape is rasterized.

projectM draws shapes into an OpenGL framebuffer whose first row is the bottom of the image. Widmo's history keeps the top row first, so it rasterized the same triangles mirrored. The GPU interpolates a textured shape's texture coordinate from the window position of each pixel, and the mirrored positions gave coordinates a few float32 steps apart. Near a step of the bilinear filter's 1/256 weights that moved a sample, and near a rounding point it moved the pixel by a level. Widmo now draws textured shapes into the target its smoothed waves already use: the history with its rows reversed, drawn with y negated, then copied back.

_Vertigo revisited_ and _Goody - Vertigo_ now match projectM at all five checkpoints, and _Vertigo revisited_ matches byte for byte at all 120 frames. Replaying the 174 importable originals that draw a textured shape gained 8 checkpoints and lost none:

- byte-identical checkpoints rose from 808 to 870;
- mean RGB error over the corpus fell from 0.172097 to 0.148091.

The ledger now records **531 matches, 10 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 60 of Vertigo revisited: projectM, Widmo and the pixels that differ, before and after](fixture-frame-60.png)

_Frame 60 of *Goody - Vertigo - revisited*, the [fixture](../../fixtures/textured-shape-rows.milk). Left: projectM. Middle: Widmo. Right: the pixels that differ, grey by 1 to 3 levels, red by more. Top: before, with 215,669 pixels differing. Bottom: after, with none._

## Where the frames diverged

A copy whose composite shows the history through point sampling matched projectM through frame 8 and differed at one pixel at frame 9. A readback probe in the reference build saved projectM's history after the warp, the shapes and the waves at frames 1 to 10. Running with the probe left all 120 frames byte-identical.

- The differing composite pixel shows history texel (479, 149), counted from the bottom row. The shape pass raised it from 1, 0, 0 to 4, 3, 1.
- The software model of projectM's shape pass from the [spiral round](../shape-corner-sincos/RESULTS.md), changed to additive blending, puts its blue at 1.4996 levels, just below the rounding point. projectM rounds it to 1 and Widmo rounded it to 2. Moving the result that far needs the sample to change by about 0.035 of a level, the size of one 1/256 filter-weight step between these texels, not the size of float32 rounding in the blend.
- The vertical filter fraction there is 65.526/256, 0.026 of a step from the point where the weight rounds to the next step. That corresponds to a texture coordinate about 2.5 × 10⁻⁷ away, a few float32 steps.
- The vertex positions, colours and texture coordinates already equalled projectM's dumped vertex data bit for bit, and drawing each triangle's three vertices in any of the six orders rendered the same frames. So the inputs and vertex order were not the cause.
- Drawing the shape with its rows reversed and y negated, as projectM rasterizes it, made the history copy match projectM at all 120 frames.

## Production change

[legacy-gpu.ts](../../../packages/widmo/src/legacy-gpu.ts) draws a textured shape into `target:flipped-rows`, which smoothed and thick waves already used, with y negated. [legacy-geometry.ts](../../../packages/widmo/src/legacy-geometry.ts) copies the history into that target with the rows reversed before the first of a run of such stages and copies it back after the last. Consecutive flipped stages share one pair of copies. For an interleaved shape, whose instances may switch between textured and untextured, the copies around its textured fill run only for the instances that fill draws. The target was named `target:flipped-lines`; it is now `target:flipped-rows`.

Each run of flipped stages costs two full-screen copies per frame, which are exact `textureLoad` copies of 8-bit texels.

Two unit tests fail without the change:

- a textured shape draws into the flipped target with y negated, between a copy in and a copy out that reverse the rows;
- an interleaved shape's copies run for the instance whose fill is textured and not for the one whose fill is untextured. Making the copies unconditional fails this test.

## Regression fixture

The [fixture](../../fixtures/textured-shape-rows.milk) is _Goody - Vertigo - revisited_ unchanged. Its textured shape covers the whole image and adds a small fraction of the magnified previous frame every frame, so a tie that lands differently grows through the feedback. [Fixture measurements](fixture-metrics.json)

| Rule                                      | Frames differing of 120 | Pixels differing | Over 3 levels |
| ----------------------------------------- | ----------------------: | ---------------: | ------------: |
| Textured shape in projectM's rows         |                       0 |                0 |             0 |
| Textured shape in Widmo's rows, as before |                     111 |       19,480,594 |    15,750,198 |

Without the change it first differs at frame 9. With it, the fixture matches projectM byte for byte at all 120 frames, and the comparison requires byte identity.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. The 174 importable originals that draw a textured shape were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 125 of them. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      529 |      531 |
| Passing checkpoints gained or lost                         |        — |   +8, −0 |
| Byte-identical checkpoints of all 541 importable originals |      808 |      870 |
| Mean RGB error over all 2,705 checkpoints                  | 0.172097 | 0.148091 |
| Mean RGB error over the 870 textured-shape checkpoints     | 0.168893 | 0.094254 |

Mean RGB error fell at 390 checkpoints and rose at 4, by at most 0.011, at frame 60 of _Goody - Blame Hoffman_. Sixty-two checkpoints became byte-identical, among them all four of _ORB - Solar Sail_, _ORB - Waaa_ and _Psychedelic Metal Flower_'s frames 60 to 120. None lost byte identity.

The checkpoints gained are frames 30 to 120 of _Vertigo revisited_, frames 30 to 90 of _Goody - Vertigo_ and frame 30 of _Flexi - infused with the spiral_.

| Original, frame          | Before |  After |
| ------------------------ | -----: | -----: |
| _Vertigo revisited_, 30  |  4.089 |      0 |
| _Vertigo revisited_, 60  | 10.364 |      0 |
| _Vertigo revisited_, 90  | 11.304 |      0 |
| _Vertigo revisited_, 120 | 13.903 |      0 |
| _Goody - Vertigo_, 30    |  4.122 |      0 |
| _Goody - Vertigo_, 60    |  6.247 |      0 |
| _Goody - Vertigo_, 90    |  2.867 |  1.714 |
| _Goody - Vertigo_, 120   |  1.749 |  0.780 |
| _spiral_, 30             |  1.797 |  0.633 |
| _spiral_, 60             | 10.667 |  6.728 |
| _spiral_, 90             | 27.176 | 24.045 |
| _spiral_, 120            | 33.608 | 30.864 |

## What remains

_spiral_ still fails from frame 60, and ten originals still diverge: six first fail at frame 60 and four at frame 90. Part of what the [spiral round](../shape-corner-sincos/RESULTS.md) attributed to rasterizer ties was this orientation. _spiral_'s error fell at every checkpoint; what remains of it was not traced in this round.

## Next difference

_spiral_ was traced again next. [Each product of a chain rounded in order](../spiral-product-chain/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/vertigo-stored-product/corpus.json --select …
python3 verification/native/closeout.py verification/classic/vertigo-stored-product/corpus.json "$BATCH"
```
