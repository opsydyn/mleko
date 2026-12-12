# Inferno: the wide line behind a smooth line

_ORB - Inferno_ matched projectM 4.1.3 on the Apple M4 Pro, but carried the most error of any original: 0.466 at frame 120. Its screen is black until frame 79, when its motion vectors appear at an alpha of 894. An [earlier round](../inferno-line-plane/RESULTS.md) drew each vector as the two halves of a quad and left one pixel of that frame three levels dark, in the second half. This round found why the second half differs, and removed that pixel.

The reference GPU's OpenGL driver does not draw a smooth line as a quad. It draws one line, two pixels wide. That is a single primitive, so the GPU interpolates the line's position across all of it one way: the way it does across the triangle on the line's first end. WebGPU has no wide lines, and the quad's second triangle is interpolated its own way.

The first triangle keeps its interpolation when it is moved across the line, and no other triangle measured has it. Widmo now covers each vector with 16 copies of that triangle, an eighth of a pixel apart, and uses the second triangle only for the pixels by the second end that no copy reaches.

**Frame 79 now matches projectM at every pixel, in the fixture and in _Inferno_ itself.** Replaying the 148 originals that can draw motion vectors changed the measurements of 63: error fell at 140 of their checkpoints and rose at 21, and all 552 originals still match. _Inferno_'s own error at frame 120 did not move, because a second difference starts at frame 80. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json) · [Measurements](measurements.json)

![Motion vectors of frame 79, coloured by the triangle that gives each pixel its position, before and after](copies.png)

_Part of frame 79's motion vectors, 64 by 40 pixels at ten times size. Grey: pixels of the triangle on a vector's first end. Blue: pixels a copy of that triangle reaches. Orange: pixels left to the quad's second triangle, with a position equal to the smooth line's. Red: pixels of the second triangle with a position one or more float32 steps away. Left: before, with 2,564 red pixels in the whole frame. Right: after, with 152._

## What the driver draws

OpenGL on this machine runs on Metal. A [logger](hook.h) built into the [line probe](wide-line.mm) replaces the drawing methods of Metal's encoder classes and prints what the driver passes them. For one smooth line it prints:

```
setLineWidth: 2
setProvokingVertexMode: 1
PIPELINE AGXG16XFamilyRenderPipeline com.apple.metal.gl
setFragmentBytes:length:atIndex: len 16 index 0: 0.5 200 320 200
DRAW type 1 start 0 count 2 instances 1 base 0
```

Type 1 is Metal's line primitive, and the two vertices are the line's own ends. With `GL_LINE_SMOOTH` off, the same call gives a width of 1. `setLineWidth:` is not in Metal's public interface, and WebGPU has no equivalent.

So the earlier round's quad was the footprint of that wide line. Its finding that the line's interpolation is the first triangle's, over the whole quad, is what one primitive with one interpolation looks like.

## What keeps the interpolation

The probe draws one triangle at a time over [frame 79's 2,961 vectors](../inferno-line-plane/frame-79-segments.txt), each carrying the line's position, and reads back the interpolated position at every pixel. A smooth line's position does not change across its width, so [columns.py](columns.py) compares a triangle with the smooth line column by column, wherever the triangle lies.

Write A and B for the line's ends, and A−, A+, B−, B+ for each moved one pixel either way across the line.

| Triangle                                                          | Positions equal | Differing |
| ----------------------------------------------------------------- | --------------: | --------: |
| The first triangle: A−, B−, A+                                    |          49,340 |         0 |
| The same, moved 1 pixel across the line                           |          49,367 |         0 |
| Moved 1/4, 1/2, 3/4, 1 1/2 or 1 3/4 pixels                        |       all, each |         0 |
| Moved 1/256, 1 255/256 or 2 pixels, or half a pixel the other way |       all, each |         0 |
| The quad's second triangle: B−, B+, A+                            |          42,020 |     2,582 |
| A−, B+, A+: the second end's other corner                         |          46,356 |     2,909 |

Other shapes differed too. With the second end's corner anywhere else from 3 pixels below the line to 3 above, 1,441 to 3,520 positions differed. With the first end's two corners moved or spread differently, 1,414 to 5,085 did. With the second end twice as far from the first, 494 of the 5,812 coordinates whose far position float32 can hold exactly had a differing position.

Moving the first triangle across the line changes nothing, by any multiple of 1/256 of a pixel tried. Every change of its shape changes some positions.

## What the GPU computes

The values themselves fit a simple form, which was not used but explains the table. Along a line that runs along x, the position at column `x` is

`truncate(slope × (x − tile + 0.5) + constant)`

where `tile` is the first column of the 32-pixel tile, the constant is one float32 for each tile, and the sum is rounded once, toward zero. A single constant for the whole line fits 528 of 600 sampled coordinates. A constant for each tile fits 595, and the other five are lines six pixels long.

With that form, every one of 369 sampled coordinates has a float32 slope and float32 constants that reproduce all its values. But no formula tried for the slope gives a fitting one for more than 324 of them: the correctly rounded quotient of the position's change by the line's length does best. And the constants of a triangle depend on its corners: the second triangle's are one float32 step from the first's in some tiles.

So the arithmetic that sets up a triangle's interpolation is the GPU's own, and reproducing it in a shader would need all of it. Drawing the triangle that has the right setup needs none.

## Copies of the first triangle

The first triangle is widest at the first end and comes to a point at B−. Moved across the line by `s` pixels, it covers a different band of the line. A copy moved by nearly two pixels covers the line's far edge, which is where an alpha of 894 leaves a pixel unsaturated.

No set of copies reaches every pixel. At the second end the triangle is thinner than the step between copies, and by the last column it can be thinner than the 1/256-pixel grid. [copies.py](copies.py) counts what copies spread evenly over the line's two pixels cover, of the 93,874 pixels frame 79's smooth lines light:

| Copies | Pixels covered | Left to the second triangle | Of those, differing | Unsaturated pixels differing |
| -----: | -------------: | --------------------------: | ------------------: | ---------------------------: |
|      1 |         49,298 |                      44,576 |               2,580 |                            2 |
|      2 |         73,032 |                      20,842 |               1,210 |                            0 |
|      4 |         84,188 |                       9,686 |                 612 |                            0 |
|      8 |         88,559 |                       5,315 |                 290 |                            0 |
|     16 |         91,112 |                       2,762 |                 152 |                            0 |

No copy's position differed from the smooth line's at any pixel it covered. Each doubling halves what is left, and 16 was chosen as the point where the cost of a further doubling buys little.

The copies overlap each other, and they reach outside the line on its far side. The pixels they light outside the line all lie under the first triangle moved exactly two pixels across, which begins at the line's far edge: 43,838 of 43,838. A further 68 pixels are inside the quad, where the smooth line's coverage is zero.

## Production change

In [legacy-gpu.ts](../../../packages/widmo/src/legacy-gpu.ts), the motion-vector stage now draws 18 triangles for each vector, in this order:

1. The first triangle moved two pixels across the line, with an alpha of zero. It draws nothing and takes the pixels just outside the line.
2. The first triangle and 15 copies, each an eighth of a pixel further across.
3. The quad's second triangle.

Every vertex of a vector has one depth, which rises with the vector. The stage tests against a 16-bit depth cleared to zero and draws only where its depth is above what is there. So each pixel is drawn once for each vector, by the first of that vector's triangles to cover it, and a later vector still draws over an earlier one.

The renderer gained the depth test as a stage option, in [graph.ts](../../../packages/webgpu/src/graph.ts) and [graph-session.ts](../../../packages/webgpu/src/graph-session.ts). No other stage uses it.

A unit test requires the 54 vertices, the depth test, the order of the triangles, the step between copies and the depth each vector is given. It fails without the change.

## Fixture

The [fixture](../../fixtures/motion-vector-quad.milk) is the earlier round's: _ORB - Inferno_ with a warp that copies the image, so frame 79 shows its vectors on black. Its browser test allowed one pixel, (150, 377), to differ from [projectM's frame](../inferno-line-quad/fixture/79.png) by three levels. It now requires every pixel to be equal. Without the change it fails at that pixel.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. The stage's shader is the same text in every original, so the replay took those that can draw vectors: the 148 whose file gives a visible alpha and at least one vector each way, or whose equations set them. All were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. [Replayed originals](affected.json)

| Measure                                    |       Before |        After |
| ------------------------------------------ | -----------: | -----------: |
| Originals matching at all five checkpoints |          552 |          552 |
| Passing checkpoints gained or lost         |            — |       +0, −0 |
| Originals whose measurements changed       |            — |    63 of 148 |
| Checkpoints with lower error, and higher   |            — |      140, 21 |
| Byte-identical checkpoints                 | 1187 of 2760 | 1191 of 2760 |
| Mean RGB error over all checkpoints        |     0.001334 |     0.001322 |

The largest fall was _Rovastar - Dark Ritual (Star Of Destiny Denied Mix)_ at frame 60, from 0.0219 to 0.0063. The largest rise was _Rovastar - Dark Ritual (Star Of Destiny Mix)_ at frame 90, from 0.0324 to 0.0331. The rises were not traced. A vector's positions changed by a float32 step at about 3 pixels in 100, and an image fed back through a warp can carry such a change either way.

| _ORB - Inferno_, pixels differing | Before |  After |
| --------------------------------- | -----: | -----: |
| Frame 79                          |      2 |      0 |
| Frame 80                          |     10 |      6 |
| Frame 81                          |      7 |      6 |
| Frame 82                          |     35 |     21 |
| Frame 83                          |     19 |      6 |
| Frame 84                          |     71 |     39 |
| Frame 90                          |  4,024 |  3,937 |
| Frame 120                         | 59,959 | 59,959 |

Frame 120's mean RGB error is 0.466 before and after, and 22,307 of its pixels differ by more than three levels both times.

## What remains

- **The second end.** The pixels no copy reaches still take the second triangle's position: 2,762 of frame 79's 93,874, of which 152 are a float32 step or more away. At an alpha of 1 a step moves a pixel by less than 1/100 of a level. At _Inferno_'s alpha it can move one by several levels, but only where the pixel is unsaturated, and none of frame 79's is among them.
- **_Inferno_ after frame 79.** Six pixels differ at frame 80, by one or two levels, and drawing 64 copies in place of 16 left the same six. So they are not pixels the copies failed to reach. Frame 80 is the first frame whose warp reads an image that is not black, and the first whose blur is not constant. Frame 120 has the same 59,959 differing pixels whatever frame 79 held, so its error comes from a difference made anew each frame, not from one carried forward. _Inferno_ still carries the most error of any original, 0.466; next is _stahlregen + flexi - what's on a moebius beasts mind_, at 0.283.
- **Shape outlines.** They are smooth lines too, and still use the earlier coverage formula.
- **Other GPUs.** The copies reproduce this GPU's interpolation because the same hardware draws them. Another GPU's wide line was not measured.

## Next difference

_Inferno_'s frame 80 was traced next. Its first blur is kept between 0.05 and 1, and projectM's `GetBlur1` rounds the texel's product with the range's width before adding the minimum. Widmo's same expression was fused into one rounding, which left the sample a float32 step away at one pixel in four. Widmo now keeps the two apart, and _Inferno_ matches projectM at all 120 frames. [A blur sample's product, rounded before its minimum is added](../inferno-blur-range/RESULTS.md)

## Reproduce the comparison

```sh
cd verification/classic/inferno-wide-line
clang++ -std=c++17 -Wno-deprecated-declarations -framework OpenGL -framework AppKit -framework Metal wide-line.mm -o wide-line
SEGMENTS=../inferno-line-plane/frame-79-segments.txt

head -2 $SEGMENTS | HOOK=1 REAL=1 WF=b ./wide-line > /dev/null

REAL=1 WF=b ./wide-line < $SEGMENTS > smooth.txt
TRI="1 -1 1 1 0 1" REAL=1 WF=b ./wide-line 700 < $SEGMENTS > second.txt
TRI="0 1 1 1 0 3" PAD=4 REAL=1 WF=b ./wide-line 700 < $SEGMENTS > guard.txt
for j in 0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do
  s=$(python3 -c "print($j / 8)")
  TRI="0 $(python3 -c "print($s - 1)") 1 $(python3 -c "print($s - 1)") 0 $(python3 -c "print($s + 1)")" \
    PAD=4 REAL=1 WF=b ./wide-line 700 < $SEGMENTS > copy-$j.txt
done
python3 columns.py $SEGMENTS smooth.txt copy-*.txt second.txt
python3 copies.py smooth.txt second.txt guard.txt copy-{0..15}.txt
```

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/vertigo-blur-quad/corpus.json --select "$MOTION_ORIGINALS"
python3 verification/native/closeout.py verification/classic/vertigo-blur-quad/corpus.json "$BATCH"
```

`$MOTION_ORIGINALS` is a pattern matching the names in [affected.json](affected.json).
