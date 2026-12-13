# Inferno: the position a smooth line interpolates

_ORB - Inferno_ and _ORB - Quicksand_ were the only two originals that failed against projectM 4.1.3 on the Apple M4 Pro. Both draw motion vectors at an alpha of 894, so one red level is a coverage step of 4.4×10⁻⁶. The [previous round on these lines](../inferno-line-quad/RESULTS.md) left Mleko's coverage a few such steps away from projectM's at 69 pixels of frame 79. This round found how the reference GPU computes that coverage, and three things Mleko did differently:

- Mleko computed coverage from a formula. The GPU interpolates the line's own window position across a quad and measures each pixel's distance from it. The interpolation's last bits are the hardware's, and no formula reproduced them.
- Mleko drew the vectors with its rows in the opposite order to projectM's framebuffer. The hardware's interpolation does not give mirrored results for mirrored geometry.
- Mleko divided on the GPU to find where each vector starts. projectM divides on the CPU, and the GPU's quotient differs in the last place.

Mleko now draws each motion vector as that quad on projectM's rows, lets the GPU interpolate the position, and computes the starts on the CPU in projectM's float32 steps.

**At frame 79 of the fixture, Mleko now differs from projectM at 1 pixel, by three levels. It differed at 69, at 48 of them by more than three levels.** _ORB - Quicksand_ now matches projectM byte for byte at all five checkpoints. _ORB - Inferno_ now passes frame 90 and fails only at frame 120, where its mean RGB error fell from 4.995 to 2.084.

Replaying the 148 originals with a motion-vector stage:

- gained 2 passing checkpoints and lost none;
- mean RGB error fell at 282 checkpoints and rose at 19, by at most 0.0031;
- byte-identical checkpoints rose from 1151 to 1185;
- mean RGB error over the corpus fell from 0.007295 to 0.003095.

The ledger now records **551 matches, 1 visual divergence and no import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json) · [Measurements](measurements.json)

![Frame 79 of Inferno with a copy warp: projectM, Mleko and the pixels that differ, before and after](frame-79-differences.png)

_Frame 79 of ORB - Inferno with a warp that copies the image. Left: projectM. Middle: Mleko. Right: pixels that differ, each drawn five pixels wide over a dimmed copy of projectM's frame, orange where Mleko is brighter and blue where it is darker. Top: before, with 37 orange and 32 blue. Bottom: after, with one blue._

## The coverage is a distance from an interpolated position

A [small macOS OpenGL program](quad.mm) draws 1-pixel lines with `GL_LINE_SMOOTH` into an RGBA32F target, one line at a time, and reads back each pixel's coverage. It gives every line a second vertex output: the vertex's own window position, which the GPU interpolates like any other output.

At every lit pixel, the driver's coverage is one less the distance from the pixel's centre to that interpolated position, summed along x and y:

`coverage = 1 − |px − Wx| − |py − Wy|`

| Lines                                                    | Pixels where the formula equals the driver's coverage |
| -------------------------------------------------------- | ----------------------------------------------------: |
| 3,600 lines of all slopes, in a power-of-two viewport    |                                    180,381 of 180,381 |
| [Frame 79's 2,961 motion vectors](frame-79-segments.txt) |                                      93,779 of 93,874 |

The other 95 pixels differ by one float32 rounding of the last subtraction, about 3×10⁻⁸.

The position does not change across the line's width: it was the same at all 90,514 places along the lines where two lit pixels could be compared. So each line carries one interpolation plane, and coverage falls off from the line itself.

## The position at each end

The value the GPU interpolates from is the clip coordinate scaled and moved in one rounding, `fma(clip, half, half)`. Mleko's emulation of the [GPU's viewport product](../inferno-interpolation/RESULTS.md) is right for where the rasterizer places a vertex, but as the interpolated value it matches at only 56,694 of the 93,874 pixels.

## The plane is a triangle's

The driver's plane is the hardware's own interpolation over one triangle: the line's first end moved one pixel each way on the minor axis, and its second end moved one pixel toward the lower coordinate. Drawn by hand with the position as an output, that triangle gives the smooth line's value at every pixel it covers, on all 3,600 lines. The order of its vertices does not matter.

The quad's other half, drawn as a second triangle, has its own plane. It equals the line's at 97 or 98 in 100 of its pixels and is one float32 step away at the rest. Nothing else tried reproduces the line's plane there:

| Drawn instead                                    | Pixels equal to the smooth line's   |
| ------------------------------------------------ | ----------------------------------- |
| The first triangle, over its own pixels          | all                                 |
| The quad's second triangle, over its pixels      | 97 or 98 in 100                     |
| A native 1-pixel line with the same output       | 99.3 in 100, and its ends differ    |
| The first triangle made taller, or twice as long | from 99.3 in 100 down to about half |

So the hardware's interpolation depends on the triangle's exact vertices, and only the quad's own corners will do.

On frame 79's motion vectors, the quad drawn as those two triangles lights exactly the pixels the smooth lines light. Blended at Inferno's alpha, it differs from them at 1 pixel of 93,874, by three levels.

## The rows

projectM's framebuffer has its first row at the bottom, and Mleko's targets have theirs at the top. Drawing the same quad with its rows reversed, in the same OpenGL program, changed 19 of the 82 pixels that are not saturated at this alpha. The hardware's interpolation of mirrored geometry is not the mirror image.

Mleko already has a target that holds the image with its rows reversed, for [lines that land exactly on a row boundary](../slowfast-line-ties/RESULTS.md). The motion vectors are now drawn there.

## Where a vector starts

With the quad on projectM's rows, Mleko still differed at 43 pixels. A build that read projectM's own line ends from a table separated the causes:

| Motion vectors at frame 79 of the fixture                    | Pixels differing | By more than three levels |
| ------------------------------------------------------------ | ---------------: | ------------------------: |
| As before: the coverage formula                              |               69 |                        48 |
| The quad and its position, on Mleko's rows                   |               52 |                        40 |
| The quad on projectM's rows, starts divided on the GPU       |               43 |                        34 |
| projectM's starts and ends, from a table                     |                1 |                         0 |
| Mleko's GPU starts, projectM's ends                          |               23 |                        19 |
| projectM's starts, Mleko's arithmetic from there to the end  |                1 |                         0 |
| The quad on projectM's rows, starts computed on the CPU, now |                1 |                         0 |

projectM computes each start on the CPU as `(i + 0.25) / (count + divert + 0.25 − 1) + offset`, one float32 step at a time. A correctly rounded float32 quotient reproduces [all 63 columns and 47 rows](motion-starts.json) it used at frame 79. Multiplying by a rounded reciprocal reproduces 34 and 27 of them. Mleko divided in its vertex shader, where the quotient is not correctly rounded.

The one pixel left, at (150, 377), is the pixel at which the hand-made quad differs from the smooth line in OpenGL. It lies in the quad's second triangle.

## Production change

In [legacy-gpu.ts](../../../packages/mleko/src/legacy-gpu.ts):

- The motion-vector stage draws on the row-reversed target. Two copies around it carry the previous frame there and back. All three draw only while projectM would draw vectors: both counts at least 1 and alpha at least 0.0001.
- Each vector is the quad's two triangles, first the one on the line's first end. Its corners are the ends as the rasterizer places them, snapped to 1/256 of a pixel and moved one pixel on the minor axis.
- The vertex output is `fma(clip, half, half)`, and the fragment's alpha is the colour's alpha times `1 − |p − W|` summed over x and y.
- `motionGrid` computes the 64 column and 48 row starts in projectM's float32 steps, and marks those projectM does not draw. The stage reads them from the frame's storage, which grows by 112 floats for a preset with motion vectors.

Shape outlines keep the [coverage formula](../inferno-line-quad/RESULTS.md). They are smooth lines too, and were not changed in this round.

In [graph.ts](../../../packages/webgpu/src/graph.ts), a stage may now write the previous frame after an intermediate target has read it, if that stage reads the same intermediate. The warp must still come after.

Unit tests cover the change, and each fails without it:

- The starts equal projectM's at frame 79, for all 63 columns and 47 rows.
- The counts keep their fractional divert up to the cap, as the [earlier test](../free-to-feel/RESULTS.md) required of the shader.
- The three stages come first, in order, and draw nothing when projectM draws no vectors.
- The stage interpolates the position linearly, in the measured triangle order, and no longer uses the formula.
- The graph accepts the copy back to the previous frame, and still rejects it after the warp or from another target.

## Fixture

The [fixture](../../fixtures/motion-vector-quad.milk) is _ORB - Inferno_ with a warp that copies the image, from the previous round. Its browser test compared only which pixels were lit. It now requires frame 79 to equal [projectM's](../inferno-line-quad/fixture/79.png) at every pixel but (150, 377), which must differ by three levels. Without the change it fails at 69 pixels.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. 148 have a motion-vector stage: the preset turns its vectors on, or its frame equations set an `mv_` value. All 148 were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 136. [Replayed originals](affected.json)

| Measure                                    |       Before |        After |
| ------------------------------------------ | -----------: | -----------: |
| Originals matching at all five checkpoints |          550 |          551 |
| Visual divergences                         |            2 |            1 |
| Passing checkpoints gained or lost         |            — |       +2, −0 |
| Byte-identical checkpoints                 | 1151 of 2760 | 1185 of 2760 |
| Mean RGB error over all checkpoints        |     0.007295 |     0.003095 |

| Original                                                  | Worst checkpoint before |    After |
| --------------------------------------------------------- | ----------------------: | -------: |
| _ORB - Quicksand_                                         |                   5.667 |        0 |
| _ORB - Inferno_                                           |                   4.995 |    2.084 |
| _ORB - Crysal Storm_                                      |                   0.147 |        0 |
| _fiShbRaiN - when robots take over the world_             |                   0.064 |    0.004 |
| _Rovastar - Tripmaker (Space Trip Mix)_                   |                   0.044 | 0.000001 |
| _Stahlregen & Flexi + Geiss - Liquidity (Dynamic Swirls)_ |                   0.033 |    0.005 |
| _Rovastar & Rocke - Sugar Spun Sister_                    |                   0.031 |   0.0003 |

Error rose at 19 checkpoints of nine originals, all of which still pass:

| Original                                               | Checkpoint | Before |   After |
| ------------------------------------------------------ | ---------: | -----: | ------: |
| _Unchained - Quine_                                    |        120 | 0.0153 |  0.0184 |
| _Rovastar - Alpha Conflict_                            |        120 | 0.0054 |  0.0067 |
| _Illusion & Rovastar - Clouded Bottle_                 |         90 | 0.0066 |  0.0076 |
| _EMPR - Random - They're so cute, Dad can I keep one!_ |         60 |      0 | 0.00001 |

The other rises are smaller than 0.0005. _They're so cute, Dad can I keep one!_ was byte-identical at frames 30, 60 and 120 and now differs there at a few pixels.

## What remains

- **_ORB - Inferno_ at frame 120.** Its error there, 2.084, is under the limit of 3, but 4.95% of its pixels differ by more than the tolerance and the limit is 3%. The original first differs at frame 79, at 13 pixels, one of them by more than three levels. Its feedback multiplies them to 56,337 pixels by frame 90. Those 13 pixels were not traced.
- **The nine originals whose error rose.** None was traced. The largest rise is 0.0031.
- **The quad's second triangle.** About 3 in 100 of its pixels carry a position one float32 step from the smooth line's. At an alpha of 894 that reached 8 bits at one pixel of frame 79. A [later round](../inferno-wide-line/RESULTS.md) found the cause, a wide line drawn as one primitive, and covers each vector with copies of the first triangle.
- **Shape outlines.** They still use the coverage formula. No original is known to fail on it.
- **The minimum length.** projectM computes the shortest vector's length on the CPU with `sqrtf`; Mleko computes it in the shader with `length`. The fixture's vectors are all longer, so it was not measured.
- **Other GPUs.** The quad reproduces this GPU's interpolation because the same hardware draws it. Another GPU's smooth lines were not measured.

## Next difference

_Inferno_'s 13 pixels at frame 79 were traced next. Eleven came from its warp: projectM's compiler folds the two literals of `… + 0.5 + GetBlur1(…)*0.1 - 0.01` into one before the fused product, and Mleko's translation had left the second for Metal to add to the blur term. Mleko's translator now folds it. _Inferno_ passes frame 120, and all 552 originals match. [A literal folded into the one before it](../inferno-literal-fold/RESULTS.md)

## Reproduce the comparison

```sh
clang++ -std=c++17 -Wno-deprecated-declarations -framework OpenGL -framework AppKit verification/classic/inferno-line-plane/quad.mm -o quad
REAL=1 WF=b ./quad   < verification/classic/inferno-line-plane/frame-79-segments.txt > smooth.txt
REAL=1 WF=b ./quad 0 < verification/classic/inferno-line-plane/frame-79-segments.txt > quad.txt
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/split-names/corpus.json --select "$MOTION_VECTOR_ORIGINALS"
python3 verification/native/closeout.py verification/classic/split-names/corpus.json "$BATCH"
```

`$MOTION_VECTOR_ORIGINALS` matches the [replayed originals](affected.json).
