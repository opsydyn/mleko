# Mleko · Resolution-independent feedback

| Field | Finding |
|---|---|
| result | complete |
| claim | A reference feedback grid brings 4K motion and brightness closer to the approved 1080p rendering across the measured scenes. |
| evidence | [52 four-way comparisons](after.json), [wave experiment](waves.json), [feedback readbacks](history.json), [timings](timing.json), [Authentic verification](parity.json) |
| remaining uncertainty | One M4 Pro and Chrome, a synthetic score, eight seconds per visual case. Feedback detail at 4K and small-window cost need review. |
| next | Review chapters 03, 09 and 20 at 720p and 4K before promoting the option. |

12 December 2026 · [ADR-0014](../../docs/adr/0014-resolution-independent-rendering.md) · local baseline `aa98b78`.

## Decision and scope

Try `?profile=enhanced&scale=reference` in the Player. Remove the scale parameter to restore approved Enhanced. The [Effect program](../../apps/playground/src/first-light.ts) chooses the policy. The [graph session](../../packages/webgpu/src/graph-session.ts) separates simulation and presentation textures. [The presentation stage](../../packages/mleko/src/legacy-gpu.ts) performs area reduction for smaller outputs. At 4K the final programmable composite still runs at 3840×2160. History, geometry and blur are computed on the reference grid, 1920×1080 at 16:9. The option changes scene dimensions visible to preset equations. It cannot recover native 4K detail already absent from the feedback. No preset-specific adjustments, global gain, audio or scheduling changes.

## Controlled experiment

A [horizontal custom wave](line.milk) isolates injection from feedback, blur and authored motion. Point sampling with a half-texel composite landed on ties, and an undersized test viewport obscured pixels. With a matched viewport, black warp and linear composite, the baseline measured one pixel of integrated stroke at every size. For 720p, 1080p, 1440p and 4K the ideal relative widths are 0.67, 1, 1.33 and 2.

At `8ab0300`, extra line and dot instances raised injection above 1080p. The isolated line met the target at 1440p and 4K, but Liquid Beats overshot its 1080p reference and The Drain to Heaven still lost most of its glow. Its 1440p brightness actually fell from 12.30 to 10.11. The later build removes the runtime wave adjustment and keeps this evidence. On the reference grid, simple bilinear reduction at 720p gave 0.50. Integrating the composite footprint restored 0.67. The 1440p line measures 1.25 due to resampling phase. The resize test bounds the error to 0.10 pixel.

## Four-way comparison

Across 20 scenes, take the absolute 4K minus 1080p difference for each scene, then average these differences. Smaller values mean more consistency with each renderer's own 1080p output. They do not measure fidelity to projectM or establish artistic preference.

| Renderer | Mean intensity gap | Motion gap | Horizontal contrast gap | Near-black samples at 4K / 2,400 |
|---|---:|---:|---:|---:|
| projectM 4.1.8 | 3.332 | 2.456 | 1.935 | 297 |
| Mleko Authentic | 3.337 | 2.498 | 2.004 | 297 |
| Enhanced before | 4.069 | 2.691 | 2.106 | 289 |
| Enhanced reference | 0.103 | 0.141 | 0.201 | 174 |

All 20 reference-grid 1080p sampled RGB streams matched approved Enhanced byte for byte. All four engines had 11 identical adjacent preview pairs at 4K. These samples cannot identify physical frame repeats. Flower had the largest remaining 4K brightness gap of 1.83. Its 4K sample mean rose to 46.93 against 45.10 at 1080p.

| Scene at 4K | projectM | Authentic | Enhanced before | Wave-only trial | Reference grid | Enhanced 1080p target |
|---|---:|---:|---:|---:|---:|---:|
| Cauldron | 3.75 | 3.75 | 3.64 | 6.42 | 7.48 | 7.48 |
| Liquid Beats | 11.54 | 11.54 | 10.63 | 26.16 | 21.56 | 21.56 |
| The Drain to Heaven | 0.51 | 0.51 | 0.71 | 1.86 | 21.94 | 21.95 |
| Fibers on Fire | 0.29 | 0.29 | 0.29 | 0.55 | 0.60 | 0.60 |

The Drain to Heaven fell from 105 near-black samples on projectM and 97 on approved Enhanced to five on the candidate at 4K. Its sampled motion rose from 0.93 to 12.35 in Enhanced. At 720p the candidate has more near-black samples in Cauldron (0 → 1), The Drain to Heaven (2 → 5) and Fibers on Fire (74 → 111). The latter is also very dark at 1080p. Preserving the reference look can mean losing intensity on a smaller screen.

## Method

Use the same eight-second 120 BPM stereo score at 48 kHz, with 480 manual frames and 120 RGB previews per case. The [original music study](../music-4.1.8/RESULTS.md) defines the metrics. Each preview samples a 320×180 grid of pixel centres every fourth frame. Mean RGB is on a 0–255 scale, near-black means a frame mean below one, and motion and contrast are mean absolute channel differences between consecutive samples and horizontal neighbours respectively. Sampling may alias high frequencies.

At 1080p and 4K, retain and hash-check the 20 original native and Authentic streams and 20 [approved blur streams](../mleko-blur/RESULTS.md) per size. At 720p and 1440p, rerun all four arms on the four intensity outliers plus Flower and Strangely Dynamic World. The pinned client reported 4.1.8 and the library hash matched. The native zero-texture warning appears in 36 of the 52 native capture logs. Impact remains unresolved. The candidate ran fresh at all 52 points, with optional display smoothing off. The viewer uses lossy encoding after measurement.

## Timing

Fresh Chrome runs of both production bundles, alternating order by preset. Each step includes the wait for GPU completion without readback. Discard 30 warmup steps and take the nearest-rank p95 of 120 per preset. Summaries below are in milliseconds. All 6,240 measured steps per build met 16.67 ms. Short-run variation and the different sizes of the preset groups limit generalisation.

| Output | Presets | Median p95 before → after | Worst p95 before → after |
|---|---:|---:|---:|
| 720p | 6 | 4.40 → 5.05 | 6.3 → 7.3 |
| 1080p | 20 | 4.90 → 5.15 | 6.8 → 7.0 |
| 1440p | 6 | 5.65 → 4.55 | 9.1 → 7.1 |
| 4K | 20 | 8.35 → 7.80 | 13.8 → 12.3 |

[Flower](live-8.json) and [Strangely Dynamic World](live-17.json) ran for 60 seconds each at 4K in visible Chrome on Apple Metal. The normal scheduler submitted 3,603 intervals per scene using repeating PCM blocks. Both peaked at 16.8 ms. No gap reached 25 ms. These are document timeline timestamps at GPU submission. They cannot establish physical screen timing, audio latency or long-term drift.

## Reproduction

Serve approved main on 127.0.0.1 port 48769 and this branch on 48768. Use the [pinned music inputs and client](../music-4.1.8/RESULTS.md) in MUSIC, the original PACK, a fresh OUT and a retained BLUR folder with the previous Enhanced streams. LIB is the pinned 4.1.8 dynamic library. Run each GPU study separately. The probes verify the JS digest before instrumenting reset and PCM input. The native installation must use the pinned library.

```sh
g=verification/mleko-scale
cp "$MUSIC"/manifest.json "$MUSIC"/music.f32 "$OUT/"
python3 "$g/baseline.py" "$OUT" "$PACK" "$MUSIC" "$LIB"
python3 "$g/sweep.py" "$OUT" "$PACK"
python3 "$g/analyse.py" "$OUT" "$MUSIC" "$BLUR" after
python3 "$g/timing.py" "$OUT" "$PACK"
python3 "$g/history.py" "$OUT" "$PACK"
python3 "$g/crops.py" "$OUT"
python3 "$g/repeat.py" "$OUT" "$PACK" 9 18
python3 "$g/summary.py" "$OUT"
python3 "$g/reels.py" "$OUT" "$MUSIC" "$BLUR" "$OUT/viewer"
```

Run summary.py without arguments for offline checks of the archived results. To replay the wave trial use its commit and a separate output directory through analyse.py. The wave trial stored its report as waves.json. Use the [six-batch Authentic replay](../shared-rows-4.1.8/RESULTS.md) with the candidate URL and verify.py for the 552 originals. Raw RGB streams and review movies stay outside Git.

## Full-resolution checks

[Readbacks](history.json) compare both half-float history textures at frames 1, 30, 120, 240 and 480 for Liquid Beats, The Drain to Heaven and Flower at all four sizes against approved 1080p. All 120 SHA-256 comparisons matched. The instrumented browser exposes the texture pair and adds copy-source usage after verifying the bundle. Pixel reads are separate from timing.

For each preset, take the frame with the brightest preview in the retained 1080p Enhanced run. On the same tick, measure every 4K display pixel before and after. The horizontal contrast is the mean absolute channel difference between adjacent pixels. The last column counts pixels with any channel at 255.

| Scene and frame | Mean RGB | Horizontal contrast | Peak pixels |
|---|---:|---:|---:|
| Liquid Beats · 349 | 36.68 → 62.24 | 1.05 → 1.11 | 228,860 → 481,476 |
| The Drain to Heaven · 437 | 0.36 → 56.04 | 0.05 → 1.69 | 8 → 663,179 |
| Flower · 453 | 54.76 → 63.42 | 12.04 → 10.11 | 6,259 → 27,158 |

[Lossless centre crops](crops.png) follow the same row order with earlier Enhanced left and reference feedback right. Run crops.py with OUT after history.py to regenerate them. The centre of The Drain to Heaven stays black at this tick, with the light outside the crop. The full image in the viewer shows the surrounding glow. Flower shows visibly coarser texture at native size and more peak pixels. The improvement in scene consistency has a real cost in fine detail and peak concentration.

## Retests and release checks

[Four alternating pairs](repeats.json) at 4K show median p95 rising from 9.0 to 10.3 ms for Flower and 8.6 to 9.0 ms for Strangely Dynamic World. Neither build exceeded the budget in the repeats. The first sweep had moved from 7.7 to 12.3 ms and 7.3 to 10.1 ms respectively. Do not assume an improvement in speed for every preset.

The [Authentic replay](parity.json) passed 552 originals with 2,760 unchanged browser image hashes and no changed comparison rows against 4.1.8. Enhanced was measured on the smaller set above. Unit tests passed 1,346 with nine skipped. All 29 focused Chrome tests passed including the resize, history continuity, portrait, wide and native 4K composite checks. Production build, typecheck, lint, formatting, dead-code analysis and 21 historical checksums passed. Existing chunk-size and dependency-ignore notices remain. All four local reels passed frame and duration checks. Playback, chapter selection and all four resolution switches worked in Chrome.

**Recommendation — needs review.** Keep the option separate. Inspect the increased peak concentration on chapter 03, the coarser texture on chapter 09 and the darker 720p chapter 20 before a merge decision.
