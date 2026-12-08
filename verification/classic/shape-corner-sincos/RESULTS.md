# Spiral: shape corners in projectM's float32

_Flexi - infused with the spiral_ first fails at frame 30 against projectM 4.1.3 on the Apple M4 Pro, and first differs at frame 3. The difference comes from its textured shape, which magnifies the previous frame every frame. This round traced it to the shape pass and corrected one cause: the shape's corners and texture coordinates.

projectM computes each corner and texture coordinate of a custom shape on the CPU in float32. Clang folds its `sinf` and `cosf` of one angle into macOS `__sincosf`, which rounds differently from either function and misses the nearest float32 for some angles. Widmo computed corners in float64 and texture coordinates in the vertex shader with the GPU's `cos` and `sin`. Widmo now computes both as projectM does, with a port of `__sincosf`. Its stored corners and texture coordinates match projectM's vertex data bit for bit.

_spiral_ still fails from frame 30. The rest of its difference lies in rounding ties inside the shape pass, described below.

Replaying the 256 importable originals that draw a shape gained no checkpoints and lost none:

- byte-identical checkpoints rose from 795 to 805;
- mean RGB error over the corpus fell from 0.171476 to 0.170146.

The ledger still records **529 matches, 12 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

## Where the frames diverged

Diagnostic copies of _spiral_ located the first difference, at frame 3:

- without its custom wave it matched through frame 10, and the wave alone matched at all 120 frames;
- hiding the textured shape at frame 3 removed the difference, and hiding the wave there did not;
- the warp output at frame 3 and the blur images matched projectM.

A readback probe in the reference build saved projectM's history in RGBA after the warp, the shapes and the waves at each early frame. Running with the probe left all 120 frames byte-identical. It showed:

- The two pixels whose history alpha differed at frame 2 lie outside the region the frame-3 shape samples, x 149 to 491, so they do not cause the difference.
- A software model of projectM's frame-3 shape pass, fed with projectM's own inputs, matches 193,153 of the 193,602 covered pixels. It uses float32 arithmetic and bilinear weights rounded to 1/256. The other 449 differ by one level, mostly where a value lies within a small fraction of a level of a rounding point.
- Half precision in the sample, the colour, the product or the blend leaves 1,165 to 10,564 pixels different. projectM's `precision mediump` has no effect in its GLSL 330 shaders.

The shape pass therefore depends on rounding ties in the GPU's interpolation and filtering, and the shape's magnification grows any tie that lands differently. A copy that shows the history differed from projectM at 10 pixels at frame 3 and about 41,000 at frame 30.

projectM's shape code, in float32 with `pi = 3.141592653589793f`:

```cpp
const float angle = cornerProgress * pi * 2.0f + ang + pi * 0.25f;
vertexData[i].x = vertexData[0].x + rad * cosf(angle) * aspectY;
vertexData[i].y = vertexData[0].y + rad * sinf(angle);
…
vertexData[i].u = 0.5f + 0.5f * cosf(angle) / tex_zoom * textureAspectY;
vertexData[i].v = 1.0f - (0.5f - 0.5f * sinf(angle) / tex_zoom);
```

The compiled code evaluates each position with a fused multiply-add and calls `__sincosf` once for each angle. A probe in the reference build wrote the vertices of each textured draw. With the port, Widmo's corners and texture coordinates equal them at all 12,000 corners of _spiral_'s 120 frames, centred and off centre. With correctly rounded sines and cosines they did not.

| History copy, frame | Pixels differing, before | After |
| ------------------: | -----------------------: | ----: |
|                   3 |                       10 |     8 |
|                   5 |                        3 |    10 |

Mean RGB error at frame 30 fell from 0.345 to 0.208.

## Production change

[float32.ts](../../../packages/widmo/src/float32.ts) gains `sincosf`, a port of macOS `__sincosf`: its argument reduction, including the table for large arguments, and its two polynomials. It matched the library bit for bit at 9,383,852 inputs: random bit patterns, typical angles and boundaries.

[legacy-geometry.ts](../../../packages/widmo/src/legacy-geometry.ts) computes each shape corner from projectM's float32 angle and closes the fan with the first corner again. For a textured shape it also stores each corner's texture coordinate. [legacy-gpu.ts](../../../packages/widmo/src/legacy-gpu.ts) reads those in place of computing them.

Two unit tests fail without the change:

- `sincosf` returns macOS `__sincosf`'s bits at 189 inputs. Most are corner angles where the library misses the nearest float32.
- A textured shape's stored corners and texture coordinates equal projectM's vertex data. Replacing `__sincosf` with correctly rounded values in either the corners or the texture coordinates fails the test.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. The 256 importable originals that draw a shape were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references: 174 that draw a textured shape and 82 that draw only untextured ones. Measurements changed for 169 of them. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      529 |      529 |
| Passing checkpoints gained or lost                         |        — |   +0, −0 |
| Byte-identical checkpoints of all 541 importable originals |      795 |      805 |
| Mean RGB error over all 2,705 checkpoints                  | 0.171476 | 0.170146 |
| Mean RGB error over the 870 textured-shape checkpoints     | 0.166905 | 0.162833 |
| Mean RGB error over the 410 untextured-shape checkpoints   | 0.497935 | 0.497802 |

Mean RGB error fell at 473 checkpoints and rose at 81. It rose by more than 0.05 only at frames 90 and 120 of _spiral_ and frame 120 of _Goody - Vertigo - revisited_, which already fail, and at three checkpoints of _Stahlregen + martin + others - Psychedelic Metal Flower_, which still match. Fourteen checkpoints became byte-identical, among them three of _Eo.S. - glowsticks v2 03 music_. Four lost byte identity, each by a mean RGB error under 0.00003.

| _spiral_, frame |  Before |   After |
| --------------: | ------: | ------: |
|              30 |  2.0384 |  1.7966 |
|              60 | 11.2961 | 10.6670 |
|              90 | 26.5877 | 27.1755 |
|             120 | 32.8660 | 33.6078 |

## What remains

_spiral_ still fails from frame 30, and twelve originals still diverge: three first fail at frame 30, five at frame 60 and four at frame 90. Its shape pass differs from projectM by a level at a few pixels each frame, where interpolation or filtering lands on a rounding tie, and the shape's magnification grows them. Matching those ties would need the rasterizer's own arithmetic, which this round did not model.

## Next difference

_Goody - Vertigo - revisited_, whose error rose most in this replay, was traced next. [A stored product before a varying sum](../vertigo-stored-product/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/lightning-composite-polar/corpus.json --select …
python3 verification/native/closeout.py verification/classic/lightning-composite-polar/corpus.json "$BATCH"
```

The textured and untextured cohorts ran as two batches; the second closed out against the first's candidate ledger.
