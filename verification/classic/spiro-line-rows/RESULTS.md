# Frame-2 line coverage in gentle happiness

On the Apple M4 Pro, 30 of the 32 differing waveform pixels came from the horizontal tail of the centered-spiro line strip. It lies on framebuffer Y = 200. Mleko drew one extra contribution at X = 338 through 352 on row 199 and missed one at each of the same columns on row 200. ProjectM drew those contributions on row 200. Each contribution changed an RGB channel by five levels. [Pixel coordinates and measurements](coverage.json)

## Vertices, color and coverage

The seeded projectM 4.1.3 capture contains 959 vertices in draw order. We compared these with the Mleko vertex function evaluated on hardware using the actual frame-2 storage. The maximum absolute clip-coordinate error was 1.49e-8 among the original vertices and 4.47e-8 among the inserted smoothing vertices. Replacing the positions, color, or both with native values left all 32 pixels different at the same locations. [Counts, native color and vertex hashes](vertices.json)

The uniform control replaced the warp output with RGBA (32, 64, 96, 255). Native vertex and color records were byte-identical between the uniform and original runs through all 120 frames. The WebGPU controls used the captured attachment immediately before the stock wave, the 640 × 400 viewport, a one-pixel line strip, and source-alpha additive blending.

| Frame-2 draw | Original background, differing RGB pixels | Uniform background, differing RGB pixels |
| --- | ---: | ---: |
| Prior renderer | 32 | 32 |
| Native vertices and color through WebGPU | 32 | 32 |
| Corrected production stage | 2 | 2 |

Centered-spiro line modes 2 and 3 now share the existing framebuffer-row alignment used by mode 7. ProjectM uses the same vertex generator for both spiro modes. The independent fixture moves the waveform to a different row. At displayed pixel (345, 250) on frame 1 the original renderer produced black. The corrected renderer and native reference both produced RGB (128, 64, 32). The ordinary whole-image tolerance had passed before this change, so the retained browser regression also asserts that specific pixel. [Fixture](../../fixtures/spiro-row-tie.milk) · [Native image](fixture/1.png)

## Two residual pixels

Replaying nine individual segments over black with the captured vertices and native color reproduced both remaining differences. Segment indices are zero-based. Segment 425 contributes five red levels at (319, 212) in WebGPU and zero in projectM. Segment 621 contributes five at (289, 246) in projectM and zero in WebGPU. The adjacent segments 622 and 623 cover the latter pixel in both engines. Both disputed segments are oblique and shorter than one framebuffer pixel. [Endpoints and per-segment results](segments.json)

## Ordinary five-checkpoint replay

With normal recursive feedback, gentle happiness still passed only frame 1. The mean error fell at frames 30, 60, 90 and 120. The outlier fraction rose at frames 60 and 120.

| Frame | Previous mean RGB error | New mean RGB error | Previous outliers | New outliers |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 0.00024 | 0.00024 | 0.0000% | 0.0000% |
| 30 | 7.41703 | 6.64908 | 14.1180% | 12.8703% |
| 60 | 13.82051 | 13.64120 | 24.1422% | 24.2293% |
| 90 | 13.89710 | 12.79915 | 26.4809% | 25.6852% |
| 120 | 14.31226 | 13.92081 | 26.9715% | 27.5645% |

The hardware replay covered all 55 originals selected by comparing scene descriptors for the 541 previously importable files. Fifty-four passed all five checkpoints. None of the 275 individual checkpoints changed pass status. The corpus remains at 497 matches, 44 visual divergences and 11 import failures. Other rows retain prior measurements. [Selection](affected.json) · [Replay outcomes](cohort-outcomes.json) · [Full ledger](corpus.json)

## Reproduction

Use the pinned corpus, seeded projectM executable and synthetic audio fixture from the [preceding study](../dual-composite/RESULTS.md). On the original and on a copy with the warp body replaced by `ret=float3(.125,.25,.375);`, set ORB_FRAME=2, MLEKO_ORB_DRAWS and WAVE_POINTS to a fresh capture directory, MLEKO_TRACE to a file inside it, and MLEKO_TEXTURE_DIR to the Mleko texture directory. Use the native point-dump instrumentation from the [spiro point study](../spiro-point-cells/native-points.patch). The frame-2 record begins at byte 7700. Its header contains the frame, copy index, vertex count and four float color lanes, followed by float32 XY pairs.

For the draw controls use the [previous storage capture](../spiro-point-cells/capture-input.ts.in) with the line-strip stage selected. Upload wave-3.rgba as the background and compare the draw with wave.rgba. Draw one copy of 959 vertices, using source-alpha and one as the RGB blend factors. To isolate a segment, clear to black and draw two vertices starting at its index. Read at the two pixel coordinates above, converting top-down Y to height − 1 − Y for OpenGL.

Run the corpus qualification from the repository root, setting PACK to the pinned presets, REF to the native executable and OUT to a new output directory.

```sh
BASE=verification/classic/dual-composite/corpus.json
SELECT=$(python3 -c 'import json,re;print("^(?:"+"|".join(map(re.escape,json.load(open("verification/classic/spiro-line-rows/affected.json"))))+")$")')
python3 verification/native/batch.py "$PACK" "$REF" "$OUT" --baseline "$BASE" --select "$SELECT"
python3 verification/native/closeout.py "$BASE" "$OUT"
```
