# Snapshot Of Space waveform point coverage

The first visible difference in *Rovastar + Geiss – Snapshot Of Space (LSB mix)* occurred in the built-in spiro waveform at frame 2. Native projectM 4.1.3 drew 959 smoothed points four times. For each draw we captured the actual float positions and color just before the OpenGL upload. Hardware Chrome then rendered onto projectM’s exact pre-wave RGBA attachment, with the original point topology, instance order and alpha blend factors. This experiment used 640 × 400 on an Apple M4 Pro.

| Frame-2 draw on the native background | RGB pixels over 16 | Sum of absolute RGB differences |
| --- | ---: | ---: |
| Prior Mleko | 78 | 19,020 |
| Native color only | 78 | 19,020 |
| Native positions only | 58 | 15,737 |
| Native positions and color | 58 | 15,737 |
| Native positions and color, rounding to 1/256 pixel before selecting the native cell | 0 | 0 |
| Corrected production positions, color and shader | 0 | 0 |

The two zero-error controls also matched every alpha byte. Ordinary prior playback had 78 outliers on this draw too, with a slightly different total RGB error because motion and warp had already changed some background pixels. [Independent position, color and cell controls](point-controls.json) · [Shipping shader on native background](corrected-control.json)

## Positions and coverage

The spiro waveform reads a PCM channel 32 samples ahead. projectM replaces 480 input samples, then filters the entire persistent array. The last 32 inputs therefore retain filtered values from the previous frame. Mleko previously supplied zeros there. At frame 2 the worst error among the last 32 unsmoothed vertex positions fell from 0.002735 clip units to 0.000000030. A unit regression places an impulse at sample 479, follows it into the tail on the next silent frame, and checks reset. [Coordinate and color measurements](vertices.json)

The native-cell experiment quantized each framebuffer coordinate to 1/256 pixel. At an integer x boundary the native draw covered the column to the left. At an integer y boundary it covered the following row in the top-down readback. The production vertex shader places the point at the center of the selected cell after smoothing and applying copy offsets. In a separate zero-scale fixture the four-dot block moved down at frame 5 and right at frame 8. Hardware Chrome reproduced the native cells on both sides of both transitions. The previous build failed this fixture. [Moving-dot fixture](../../fixtures/spiro-point-ties.milk) · [Native pixel coordinates](tie-fixture.json)

## Ordinary playback

At frame 30, prior Mleko had a mean absolute RGB error of 3.958. Keeping the native PCM tail alone brought it to 3.622 in the prior tail study. Correcting point placement alone brought it to 0.599. Together the two changes brought it to 0.140. Across all 120 consecutive frames, the highest mean RGB error was 0.415 at frame 45. The largest fraction of pixels outside tolerance was 1.6664% at frame 18. All 120 displayed comparisons passed the RGB and foreground thresholds. [Paired five-checkpoint controls](ablation.json) · [All 120 displayed frames](snapshot-120-frames.json)

Frame 30: [prior Mleko](snapshot-before.png) · [corrected Mleko](snapshot-after.png) · [native projectM](snapshot-projectm.png).

## Corpus qualification

We rescanned the 552 source hashes and replayed 189 originals against fresh native references at the five standard checkpoints. Of 945 comparisons, 13 gained a pass and zero lost one. The cohort now has 172 five-checkpoint matches and 17 visual mismatches. Seven originals became matches: *Ego Decontructor*, *Julian Sploosh*, *Marphet’s Shrine*, *Snapshot Of Space*, both *VooV* originals and *Disco Comet*. The other 296 imports retain their prior measurements. Overall, 426 originals match, 59 diverge and 67 fail import. [Per-original outcomes](cohort-outcomes.json) · [Checkpoint summary](checkpoint-summary.json) · [Combined ledger](corpus.json)

All 426 unit tests and 92 ordinary hardware-browser tests passed, including the tail/reset and point-boundary regressions. Both regressions failed on the prior implementation. The production build, strict type checks, lint, formatting and dead-code analysis passed. The retained point-control probe reproduced the baseline and corrected measurements on a second hardware run.

## Reproduce

Use the [pinned collection and native build instructions](../RESULTS.md#reproduce-the-collection-run-on-macos). The prior Mleko renderer is 4c953e3. Apply the [native attachment patch](../one-checkpoint/native.patch) and [point capture patch](native-points.patch) on top of the ordinary seeded instrumentation. Create an empty directory at `$job/frame2` for each new capture. The points file is append-only. Set `MLEKO_TEXTURE_DIR` to Mleko’s assets directory.

```sh
ORB_FRAME=2 MLEKO_TRACE="$job/frame2/signals" MLEKO_ORB_DRAWS="$job/frame2" WAVE_POINTS="$job/frame2" "$reference" "$preset" "$job/frame2"
```

In a disposable checkout of each renderer, install [capture-input.ts.in](capture-input.ts.in) as `verification/classic/spiro-point-cells/capture-input.ts` and [point-control.spec.js.in](point-control.spec.js.in) as `apps/playground/browser/point-control.spec.js`. The storage and shader files are generated from the local production preset evaluator. Run with point-controls.json for the prior renderer or corrected-control.json for the final renderer as the absolute path in POINT_EXPECTED. Use the corresponding checkout’s actual build.

```sh
bun verification/classic/spiro-point-cells/capture-input.ts "$preset" "$job"
bun run build
POINT_DIR="$job" POINT_EXPECTED="$expected" bunx playwright test -c apps/playground/playwright.config.ts point-control.spec.js
```

Use MLEKO_ALL_FRAMES=1 for native capture and browser replay for the 120-frame sequence. For the corpus batch select [affected.json](affected.json), which includes built-in dots and the shifted-sample modes, including derivative waves at wider viewports. Use the previous corpus explicitly and a fresh output directory.

```sh
study=verification/classic/spiro-point-cells
prior=verification/classic/shape-sampler/corpus.json
selector=$(python3 -c 'import json,re,sys; print("^(?:"+"|".join(map(re.escape,json.load(open(sys.argv[1]))))+")$")' "$study/affected.json")
python3 verification/native/batch.py "$pack" "$reference" "$output" --baseline "$prior" --select "$selector"
python3 verification/native/closeout.py "$prior" "$output"
```

These observations cover one reference renderer, GPU, resolution and input fixture. projectM emitted its existing GL 0x0500 initialization/readback diagnostics and texture-unit substitution messages on some corpus captures.
