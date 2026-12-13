# Subpixel motion-vector edge coverage

Mleko now passes the original screen-space endpoints to the fragment shader and evaluates minor-axis distance at the pixel center. The vertex shader still uses the same major-axis extrusion, the same motion map and the same blend factors. With projectM’s 2,961 endpoints and background held fixed for each complete frame-79 draw, RGB outliers fell from 128 to 72 in Inferno and from 118 to 67 in Quicksand. The shipping shader reproduced these controlled measurements.

## Single-line evidence

Segment 2844 (zero-based native draw order) is the sole contributor to pixel (79, 1). Its isolated OpenGL draw reproduced projectM’s effective 8-bit alpha of 68 there. We displaced the line horizontally through 513 positions at source alpha 1 and again at 894.023621. At each position we read pixels (79, 1) and (78, 1) before blending. This produces 2,052 measured values per renderer on the M4 Pro at 640 × 400. The native sweep repeated byte for byte. [Native samples](native-sweep.csv) · [Hardware comparison](controls.json)

At high alpha the original WebGPU edge varying produced a plateau across nearby positions. Evaluating distance at the pixel center reduced summed absolute error across the 2,052 samples from 3,533 to 2,805 levels. The unshifted diagonal sample still saturates at 255 in Mleko. At regular alpha both renderers round it to zero.

An inset of 0.001167 pixels, derived from this one diagonal sample, brought the analytic sweep within two levels at every measured position. On seven held-out segment lengths along the same infinite line, this inset missed five high-alpha samples by more than 16. The uncalibrated analytic shader and baseline both matched all seven at both measured pixels and alphas. An independent vertical sweep also favored the analytic shader. These controls and the corpus replay ruled out a global inset.

## Ordinary playback

The stage-code comparison identified 142 affected originals among 485 imports. Each ran from reset at frames 1, 30, 60, 90 and 120 against fresh native reference frames, with separate browser runs for baseline, analytic coverage and analytic coverage plus inset. The baseline reproduced every prior per-frame measurement. All three runs completed 710 comparisons. Every previously passing checkpoint held.

| Candidate | Five-frame matches | Passing checkpoints | Checkpoints with lower / higher mean RGB error than baseline | Mean RGB error over all 710 |
| --- | ---: | ---: | ---: | ---: |
| Baseline | 115 | 637 | — | 2.02434 |
| Pixel-center distance, shipped | 115 | 637 | 270 / 32 | 2.01652 |
| Pixel-center distance with fitted inset | 115 | 637 | 223 / 84 | 2.02447 |

Inferno’s frame-90 and frame-120 mean errors fell from 6.044 and 7.328 to 4.629 and 5.681. Quicksand’s frame-90 outlier fraction fell from 9.12% to 7.45%. At frame 120 it rose from 24.96% to 27.27%. Both originals still diverge. The independent high-alpha short-line fixture also has a mixed outcome. Its peak RGB error fell from 78 to 70 while its count of pixels over tolerance rose from 73 to 89. A 4 × 4 patch covering one complete visible feature matched all 16 native blue-channel values, against errors up to 30 on baseline. The new browser regression fails on the old renderer and passes with the correction. The ordinary suite passed all 89 hardware tests with zero skips or retries. All 424 unit tests, type checking, linting, formatting, dead-code analysis and the production build passed.

The other 343 graph imports retain their prior measurements. Overall the ledger records **393 matches, 92 divergences and 67 import failures**. [Paired replay measurements](replay.json) · [Updated corpus](corpus.json) · [Affected originals](affected.json)

## Reproduction

Use the Apple M4 Pro reference setup, the pinned original pack and the [native frame-79 endpoint captures](../motion-79/RESULTS.md). From the updated Mleko checkout, compile the small OpenGL probe and compare the captured CSV:

```sh
study=verification/classic/noise-mq/motion-edge-sweep
mkdir -p "$work"
clang++ -std=c++17 -Wno-deprecated-declarations -framework AppKit -framework OpenGL "$study/native.mm" -o "$work/sweep"
"$work/sweep" -0.707509875 0.915343881 -0.771607995 1.02018261 894.023621 >"$work/sweep.csv"
cmp "$study/native-sweep.csv" "$work/sweep.csv"
```

Copy coverage.spec.js.in to apps/playground/browser/coverage.spec.js in a disposable checkout of baseline 9348132. This harness builds the four experimental shaders from that revision’s motion stage. Set LINE_SWEEP to the capture directory and MOTION_JOBS to the frame-79 capture manifest. Run the production build followed by the hardware Playwright test for coverage.spec.js. The test writes errors for both complete draws and both pixel readbacks for each displacement. The held-out geometries are recorded in controls.json. The independent vertical line has clip endpoints (-0.7546875, 0.95) and (-0.7546875, 1.0).

To replay the shipping renderer use the current checkout and a fresh output directory:

```sh
python3 "$study/run-cohort.py" "$pack" "$reference" "$work/replay"
python3 verification/native/closeout.py verification/classic/noise-mq/corpus.json "$work/replay"
```

The batch exits nonzero for the 27 measured visual divergences. Use the ledger and five metrics per preset to distinguish a completed comparison from infrastructure failure.
