# Endpoint coverage in gentle happiness

The two remaining frame-2 waveform pixels were caused by the treatment of a line endpoint on the boundary of a pixel’s coverage diamond. With the corrected centered-spiro shader, the entire 959-vertex draw matched projectM’s RGBA bytes on the native incoming background and on uniform RGBA (32, 64, 96, 255). These measurements use seeded projectM 4.1.3 and hardware Chrome WebGPU at 640 × 400 on Apple M4 Pro. [Full-draw measurements](controls.json)

| Segment | Direction | Native covered pixels | Prior WebGPU | Corrected WebGPU |
| --- | --- | --- | --- | --- |
| 425 | Forward | None | (319, 212) | None |
| 425 | Reverse | (319, 213) | (319, 213) | (319, 213) |
| 621 | Forward | (289, 246) | None | (289, 246) |
| 621 | Reverse | (289, 246) | (289, 246) | (289, 246) |

Each row is an isolated two-vertex draw with the native positions, the same color and a cleared background. Reversal swaps the vertex order. Each covered pixel gains five red levels. The previous [frame-2 trace](../spiro-line-rows/RESULTS.md) records the endpoints and neighboring segments.

## Boundary measurements

We moved the start of segment 425 and the end of segment 621 horizontally in steps of 1/1024 pixel, then replayed each placement in both directions. In the forward sweep, projectM stopped covering (319, 212) at offset −1 and prior WebGPU at +3. At (289, 246), the first uncovered offsets were +2 and −2 respectively. The reverse masks agreed at every placement. The candidate matched all 68 native masks. [Endpoint sweep](sweep.jsonl)

The fix tests the projected endpoint on a 1/256-pixel grid. When its Manhattan distance from pixel center equals half a pixel, the spiro line shader moves the endpoint down one subpixel before rasterization. Eight orientations, including the original orientation, were tested at nine placements in each direction. Prior WebGPU differed on 64 of these 288 masks. The corrected rule matched all 288. An unconditional downward offset also fixed the original isolated pair but introduced differences elsewhere in full-strip renders. Across seven complete uniform-background controls, the conditional rule produced zero RGB differences on every frame. [Orientation masks](symmetries.jsonl) · [Complete waveform controls](controls.json)

The shifted spiro fixture independently checks displayed pixels (299, 219) and (318, 280). Both read RGB (0, 0, 0) before the change and (64, 32, 16) in projectM and the corrected renderer. [Fixture](../../fixtures/spiro-row-tie.milk) · [Native frame](../spiro-line-rows/fixture/1.png)

## Ordinary five-checkpoint qualification

All 275 freshly captured native checkpoint frames were byte-identical to the previous batch. Hardware WebGPU replayed the 55 selected originals. Fifty-four passed all five checkpoints. Gentle happiness passed frame 1 alone. No checkpoint gained or lost a pass. The ledger contains 497 matches, 44 divergences and 11 import failures out of 552. [Cohort outcomes](cohort-outcomes.json) · [Full ledger](corpus.json)

| Frame | Previous mean RGB error | Corrected mean RGB error | Previous outliers | Corrected outliers |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 0.00024 | 0.00024 | 0.0000% | 0.0000% |
| 30 | 6.64908 | 5.35538 | 12.8703% | 10.0711% |
| 60 | 13.64120 | 13.88187 | 24.2293% | 23.7695% |
| 90 | 12.79915 | 14.07181 | 25.6852% | 26.3359% |
| 120 | 13.92081 | 14.11285 | 27.5645% | 27.0164% |

Frame 30 improved, with 10.0711% of pixels still outside tolerance. The frame-90 outlier fraction increased. Later recursive images continue to depend on differences elsewhere in the draw history.

## Reproduction

Use the same native point capture and line-strip storage as the [previous study](../spiro-line-rows/RESULTS.md). Each JSONL mask row gives the segment index, symmetry, horizontal offset in 1/1024 pixels, reverse flag, four float32 WebGPU clip coordinates in draw order, native mask, prior WebGPU mask and corrected mask. In the symmetry control, reflect X for bit 0, reflect Y for bit 1, and swap axes before reflections for bit 2. The pivot is the disputed pixel center. For OpenGL negate the recorded clip Y before using the projectM orthographic transform. Read the 4 × 4 box starting at (318, 211) for segment 425 or (288, 245) for segment 621 in top-down coordinates. The top-left pixel is mask bit zero. Draw each pair with a cleared buffer.

To repeat the ordinary replay, set PACK to the pinned preset directory, REF to the native executable and OUT to a fresh output directory.

```sh
BASE=verification/classic/spiro-line-rows/corpus.json
SELECT=$(python3 -c 'import json,re;print("^(?:"+"|".join(map(re.escape,json.load(open("verification/classic/spiro-endpoints/affected.json"))))+")$")')
python3 verification/native/batch.py "$PACK" "$REF" "$OUT" --baseline "$BASE" --select "$SELECT"
python3 verification/native/closeout.py "$BASE" "$OUT"
```
