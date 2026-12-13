# Vertigo: the blur's coordinate across projectM's quad

_Goody - Vertigo_ passed against projectM 4.1.3 on the Apple M4 Pro, but carried the most error of any original: 1.713 at frame 90. An [earlier round](../vertigo-blur/RESULTS.md) traced that to one texel of the first blur texture, one level apart at frame 70, and could not find the arithmetic that decided it. This round found it.

projectM draws each blur pass as a quad of two triangles, and the GPU interpolates a texture coordinate across them. The first blur's vertical pass darkens toward the edges by `1 − max(x, y)` of that coordinate. Mleko drew the pass as one oversized triangle. Its interpolated coordinate was a float32 step away from projectM's at two columns in three, and near the far edges that step is enough to move a value across a rounding tie.

Mleko now draws every blur pass as projectM's two triangles.

**_Vertigo_ now matches projectM byte for byte at all 120 frames.** Replaying the 198 originals with a blur stage changed the measurements of 7, each lower wherever it changed. All 552 originals still match, and mean RGB error over the corpus fell from 0.002333 to 0.001334. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json) · [Measurements](measurements.json)

![Frame 90 of Goody - Vertigo: projectM, Mleko and the pixels that differ, before and after](frame-90-differences.png)

_Frame 90 of Goody - Vertigo. Left: projectM. Middle: Mleko. Right: pixels that differ, red where Mleko is brighter and blue where it is darker, at full colour from four levels. Top: before, with 208,460 pixels differing. Bottom: after, with none._

## projectM's passes, one at a time

A [second probe patch](source.patch) makes the instrumented projectM write, each frame, the image its blur reads and the texels each pass stores. That image is the warp's result before shapes and waves are drawn, so no captured frame shows it.

[passes.ts](passes.ts) then runs each of Mleko's blur stages alone, on projectM's own input for that pass, and compares the result with projectM's texels. Over all 120 frames of _Vertigo_:

| Pass                         | Values compared | Differing before | After |
| ---------------------------- | --------------: | ---------------: | ----: |
| First level, horizontal pass |      23,040,000 |                0 |     0 |
| First level, vertical pass   |       5,760,000 |                2 |     0 |

The two are both green, both in row 98 of 100, and both one level low in Mleko: frame 70 at column 64, the texel the earlier round found, and frame 74 at column 90. So the horizontal pass was exact, and the whole difference lay in the vertical pass.

A second original, _Aderrasi + Flexi - Airhandler (Last Breath - Calm) [moebius morbid vision edit]_, uses all three blur levels. Its first vertical pass differed at 20 values in 18 frames, and at none after. The four that were listed lay in the last three columns or in row 98. Its other five passes were exact before and after.

## The value sits on a tie

At that texel of frame 70, Mleko's vertical pass computed 97.49999 levels before the target rounded it, and stored 97.

A [native probe](blur2.mm) runs projectM's own vertical shader on the reference GPU into a float target, from projectM's [horizontal texels](frame-70-horizontal.rgba) for that frame. Rounded, its colour equals projectM's [stored blur](frame-70-blur1.rgba) at all 48,000 values. At the texel it computes 97.50002, which stores as 98.

The blur's two columns there are averaged equally, so its samples are half-levels and ties are common. Away from the edges both renderers break them the same way. Near the edges the result is multiplied by the darkening, and the last bits of that decide.

## The coordinate

The probe also writes the interpolated coordinate and `t`, the edge distance `min(min(x, y), 1 − max(x, y))`, for all 16,000 texels. The same values were read out of WebGPU for Mleko's triangle and for projectM's quad:

| Drawn in WebGPU as                         | x equal to projectM's | y equal | `t` equal |
| ------------------------------------------ | --------------------: | ------: | --------: |
| One oversized triangle, as before          |                 5,336 |  15,741 |    10,819 |
| projectM's two triangles, strip or list    |                16,000 |  16,000 |    16,000 |
| The same, with the rows in the other order |                14,262 |       0 |     8,000 |

projectM's coordinate is not a formula of the pixel's position. In row 0 its x equals the correctly rounded `(column + 0.5)/160` at 121 of 160 columns and the product with a rounded `1/160` at 89, and it is not the same from row to row. It is what this GPU's interpolation gives for those two triangles, and the same two triangles drawn through WebGPU get the same bits.

Near the right and bottom edges, `t` is one less a number close to one. A float32 step there is 6×10⁻⁸ of a `t` of about 0.015, which moves the darkened value by several of its own float32 steps.

Two shortcuts also gave projectM's blur at all 5,760,000 values of _Vertigo_: taking the coordinate for the darkening from the pixel's position, divided by the target's size or multiplied by its reciprocal. Neither equals projectM's coordinate everywhere, so they were not used.

## Production change

In [legacy-gpu.ts](../../../packages/mleko/src/legacy-gpu.ts), every blur pass now draws six vertices: the two triangles of projectM's strip, (0, 1, 2) and (2, 1, 3), over the whole target, with the coordinate (0, 0) at the top left. The fragment shaders are unchanged.

Only the first level's vertical pass was shown to need it. The other passes use the coordinate only to place their samples, and were exact with either shape on both originals. They draw the quad too, because it is what projectM draws.

A unit test requires the six vertices and the strip's two triangles in all six passes, and that the warp keeps its own triangle. It fails without the change.

## Fixture

The [fixture](../../fixtures/blur-edge-quad.milk) is _Goody - Vertigo_, unchanged. A browser test requires frames 71 and 90 to equal [projectM's](fixture) at every pixel. Without the change it fails at 62 pixels of frame 71.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Translating them with and without the change altered the stages of 198, those with a blur. All 198 were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 7. Mean RGB error fell at 16 of their checkpoints and rose at none. [Replayed originals](affected.json)

| Measure                                    |       Before |        After |
| ------------------------------------------ | -----------: | -----------: |
| Originals matching at all five checkpoints |          552 |          552 |
| Passing checkpoints gained or lost         |            — |       +0, −0 |
| Byte-identical checkpoints                 | 1185 of 2760 | 1187 of 2760 |
| Mean RGB error over all checkpoints        |     0.002333 |     0.001334 |

| Original                                                                       | Worst checkpoint before |    After |
| ------------------------------------------------------------------------------ | ----------------------: | -------: |
| _Goody - Vertigo_                                                              |                   1.713 |        0 |
| _Rovastar + Flexi + Loadus + Geiss - Tone-mapped FractalDrop 4 [moebius edit]_ |                   0.111 | 0.000008 |
| _Flexi - molten neon fire spirit_                                              |                   0.046 |  0.00003 |
| _cope - ferrofluid [Flexis minor remix]_                                       |                   0.036 | 0.000007 |
| _Eo.S. + flexi - glowsticks v2 05 and proton lights … (Stahl's Mix)_           |                 0.00003 | 0.000001 |
| _Flexi + bdrv - what to do [Phat edit]_                                        |                  0.1683 |   0.1681 |

The seventh, _Airhandler_, fell at a checkpoint that was not its worst.

## What remains

- **The highest error left.** _ORB - Inferno_ at frame 120, at 0.466, now carries the most error of any original. It comes from one motion-vector pixel three levels dark at frame 79. Next is _stahlregen + flexi - what's on a moebius beasts mind_, at 0.283.
- **Other target sizes.** The quad's coordinate was compared with projectM's at 160×100 only. The deeper levels' passes were checked through their stored texels, not their coordinates.
- **The first pass's flip.** projectM flips the coordinate's y at the vertices of the first horizontal pass, and Mleko subtracts its offset from an unflipped one. The two were not compared bit for bit. The pass's stored texels were equal at all 46,080,000 values compared.
- **Other GPUs.** The quad reproduces this GPU's interpolation because the same hardware draws it. Another GPU's was not measured.

## Next difference

_Inferno_'s motion-vector pixel was traced next. The reference GPU's driver draws a smooth line as one line two pixels wide, which the GPU interpolates as it does the triangle on the line's first end; the quad's second triangle is interpolated its own way. Mleko now covers each vector with copies of the first triangle, and frame 79 matches projectM at every pixel. _Inferno_'s frame 120 did not move: another difference starts at frame 80. [The wide line behind a smooth line](../inferno-wide-line/RESULTS.md)

## Reproduce the comparison

```sh
MLEKO_BLUR_PROBE=1 MLEKO_BLUR_SOURCE_PROBE=1 verification/native/build.sh "$OUT"
MLEKO_BLUR_CAPTURE="$CAPTURE" MLEKO_TEXTURE_DIR=packages/mleko/assets MLEKO_CAPTURE_ONLY=1 MLEKO_ALL_FRAMES=1 bun verification/native/corpus.ts "$PROBE_REFERENCE" "$PACK/Milkdrop-Original/Goody - Vertigo.milk"
bun verification/classic/vertigo-blur-quad/passes.ts "$PACK/Milkdrop-Original/Goody - Vertigo.milk" "$CAPTURE"

clang++ -std=c++17 -Wno-deprecated-declarations -framework OpenGL -framework AppKit verification/classic/vertigo-blur-quad/blur2.mm -o blur2
./blur2 verification/classic/vertigo-blur-quad/frame-70-horizontal.rgba 320 200 160 100 0.2 probe.f32
```

`build.sh` prints the path of the instrumented reference. The dumps are named by projectM's own frame counter, which starts at zero, so the frame 70 of this page is `native-69`.

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/inferno-literal-fold/corpus.json --select "$BLUR_ORIGINALS"
python3 verification/native/closeout.py verification/classic/inferno-literal-fold/corpus.json "$BATCH"
```

`$BLUR_ORIGINALS` is a pattern matching the names in [affected.json](affected.json).
