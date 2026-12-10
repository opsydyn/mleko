# Machine Code: the derivative line on projectM's rows

_Stahlregen & Boz + Eo.S + Geiss + Phat + Rovastar + Zylot - Machine Code (Relief Block Mix)_ passed against projectM 4.1.3, but it carried more error than any passing original not yet traced: 0.192 at frames 30 and 60. Its waveform is the derivative line, mode 4, drawn thick along one edge of the screen. At frame 1 Widmo lit one pixel of that line which projectM left dark, and the feedback spread the difference. Two things placed the line differently:

- Widmo moved any mode 4 vertex within 1/512 of a pixel of a row boundary to 1/256 of a pixel past it. On a sloped segment that tilts the line into the next row a column early.
- Widmo computed the line's vertices in float64 and rounded once. projectM computes each step in float32, and half of the coordinates landed on a neighbouring float32.

Widmo now draws the mode 4 line in projectM's flipped frame, as it draws the other waveform lines, with no vertex moved. It computes the vertices in projectM's float32 steps.

**The stored image of _Machine Code (Relief Block Mix)_ now matches projectM at all 120 frames, and its error at frames 30 and 60 fell from 0.192 to 0.000003 or less.** Replaying the 21 importable originals that use this waveform changed the measurements of 8, each lower at every checkpoint where it changed. Byte-identical checkpoints rose from 1132 to 1141, and mean RGB error over the corpus fell from 0.007835 to 0.007435.

The ledger still records **539 matches, 2 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json) · [Measurements](measurements.json)

![Frame 30 of Machine Code (Relief Block Mix): projectM, Widmo and the pixels that differ, before and after](frame-30-differences.png)

_Frame 30 of Machine Code (Relief Block Mix). Left: projectM. Middle: Widmo. Right: pixels that differ, red where Widmo is brighter and blue where it is darker, at full colour from four levels. Top: before, with 10,232 pixels differing, by up to 168 levels. Bottom: after, with none._

## The first difference

The preset's composite draws the stored image as a relief. It normalizes the image's gradient, so one level in the image can move the result by several. A copy of the preset whose composite shows the stored image itself differed first at frame 1, at one pixel: Widmo lit (133, 1) with the wave's colour, and projectM left it dark. At frames 2 and 3 the new pixel was (141, 1) and (405, 1). The warp carries each one on, and by frame 30 the copy differed at 4,262 pixels.

The waveform is centred on the edge of the screen, so only its upper copies show. projectM draws a thick line four times: as given, one pixel right, one pixel right and up, and one pixel up. Row 1 is lit where a raised copy passes a column's centre above the boundary between rows 0 and 1.

An instrumented build of projectM wrote the line's vertices as hexadecimal floats. [Vertex dump](vertex-dump.patch) In the fourth copy's window coordinates, the segment under that pixel runs from (131.96920, 0.993252) to (133.96650, 1.001096). It passes the centre of column 133 at a height of 0.999264, in row 0. Its second vertex lies 0.0011 of a pixel above the boundary.

## The vertex Widmo moved

An [earlier round](../feedback-growth/RESULTS.md) swept a flat mode 4 line across a row boundary. projectM changes the row it lights between 0.0020 and 0.0019 of a pixel below the boundary, which is where a vertex snaps onto the boundary on the rasterizer's 1/256-pixel grid. Widmo reproduced that by moving any vertex within 1/512 of a pixel of a boundary to 1/256 of a pixel past it.

That holds for a flat line, where both ends move together. Here only one end moved, from 1.001096 to 1.003906. The segment's height at the centre of column 133 rose from 0.999264 to 1.001418, into row 1.

The other waveform lines need no such rule. projectM rasterizes into a framebuffer whose rows run the other way from Widmo's target, so a line exactly on a row boundary lights the mirrored row. Widmo [draws those lines between two row flips](../slowfast-line-ties/RESULTS.md), where the GPU's own tie rule picks projectM's row. Drawing the mode 4 line the same way, with no vertex moved, matched the stored image through frame 38:

| Mode 4 line                                | Frames differing, of 120 | Pixels differing over all frames |
| ------------------------------------------ | -----------------------: | -------------------------------: |
| As before                                  |                      120 |                          493,542 |
| Flipped, with no vertex moved              |                       82 |                           21,064 |
| Flipped, with float32 vertices too, as now |                        0 |                                0 |

## The float32 vertices

At frame 39 one pixel remained: (364, 1), lit in projectM and dark in Widmo. The segment there ends at a vertex whose height is 249.5056 steps of 1/256 pixel in projectM, which snaps to 250. Widmo's vertex was one float32 step lower in clip space, at 249.4995 steps, which snaps to 249. The segment's other end is at 260. So the third copy passes the centre of column 364 at 256.23 steps in projectM, in row 1, and at 255.85 in Widmo, in row 0.

`DerivativeLine::GenerateVertices` computes every step in float32. Widmo evaluated the same expressions in float64 and rounded the result. Over 120 frames, 38,397 of the line's 76,560 smoothed coordinates equalled projectM's, and the rest were up to 3.6×10⁻⁷ away in clip space. The sample terms have one float32 reading each. The momentum step, `x·w2 + w1·(2·x₁ − x₂)`, has three:

| Momentum step                                     | Coordinates equal to projectM's, of 76,560 |
| ------------------------------------------------- | -----------------------------------------: |
| Vertex product fused: `fma(x, w2, round(w1·d))`   |                                     76,560 |
| Momentum product fused: `fma(w1, d, round(x·w2))` |                                     40,798 |
| Neither fused                                     |                                     38,620 |

## Production change

In [legacy-gpu.ts](../../../packages/widmo/src/legacy-gpu.ts), a mode 4 line strip is now drawn in the flipped intermediate target with its y negated, like smoothed, centred-spiral and custom lines. Its vertices are no longer moved off a row boundary. Mode 4 dots keep that move: a dot is a single vertex, so it has no segment to tilt.

In [classic-wave.ts](../../../packages/widmo/src/classic-wave.ts), mode 4's vertices are computed in float32. Each sample's product is fused into its sum, and the vertex's product is fused into the momentum term.

Two unit tests cover the change, and both fail without it:

- One compares the vertices of frames 1, 39 and 70 with [projectM's](derivative-vertices.json).
- The other requires the flipped target, the negated y and no vertex move for thin and thick mode 4 lines. It also requires that mode 4 dots keep the move and draw straight into the feedback image.

## Fixture

The [fixture](../../fixtures/derivative-line-rows.milk) is _Machine Code (Relief Block Mix)_ with a composite that shows the stored image. A browser test compares Widmo's frames 1 and 39 with [projectM's](fixture) and requires every pixel to be equal. It passes with the change. Without it, the test fails at 1 pixel of frame 1 and 5,761 of frame 39. A capture with the flip alone differed at one pixel of frame 39. [Fixture measurements](fixture-metrics.json)

The existing sweep of a flat mode 4 waveform across a row boundary still passes for lines and for dots.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Twenty-eight use waveform mode 4. Seven of those fail import, as before. The other 21, 15 with lines and 6 with dots, were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 8, all with lines. Mean RGB error fell at 26 of their checkpoints and rose at none. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      539 |      539 |
| Passing checkpoints gained or lost                         |        — |   +0, −0 |
| Byte-identical checkpoints of all 541 importable originals |     1132 |     1141 |
| Mean RGB error over all 2,705 checkpoints                  | 0.007835 | 0.007435 |

| Original                                        | Worst checkpoint before |    After |
| ----------------------------------------------- | ----------------------: | -------: |
| _Machine Code (Relief Block Mix)_               |                   0.192 | 0.000003 |
| _Machine Code [Jelly]_                          |                   0.163 | 0.000017 |
| _Studio Music and Unchained - Rapid Alteration_ |                   0.043 |    0.006 |
| _Goody - Need - Transcendance remix_            |                   0.040 |        0 |
| _Goody - Need - Desire remix_                   |                   0.029 |        0 |
| _Goody - Blame Hoffman_                         |                   0.017 |   0.0001 |
| _Unchained & Rovastar - Rainbow Obscura_        |                   0.004 |  0.00006 |
| _Goody - Need_                                  |                   0.004 |        0 |

The three _Need_ originals are now byte-identical at all five checkpoints.

## What remains

Over 120 frames _Machine Code (Relief Block Mix)_ still differs from projectM at 377 pixels in 91 frames, none by more than two levels. Its stored image is identical at every frame, so these come from the composite's own arithmetic. They were not traced.

## Next difference

The eleven originals that failed import were taken up next. Each splits a name across two equation lines, which MilkDrop 2 joins and projectM rejects. Widmo now joins them as MilkDrop 2 does, and all eleven match projectM's render of a copy with the name whole. [The eleven originals projectM rejects](../split-names/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/julia-lanes/corpus.json --select '/(?:Goody - Need|…)\.milk$'
python3 verification/native/closeout.py verification/classic/julia-lanes/corpus.json "$BATCH"
```

For the vertices, apply [vertex-dump.patch](vertex-dump.patch) to the projectM 4.1.3 source before `verification/native/build.sh` builds it, and set `WIDMO_CLASSIC_DUMP` to an output path when capturing the fixture.
