# Mleko · Detail above the reference grid

| Field | Finding |
|---|---|
| result | complete |
| claim | Bounded sharpening improves reconstruction of the test sinusoid. Native feedback contains structure that the filter cannot recover. |
| evidence | [Measurements](study.json), [readbacks](history.json), [native centre crops](crops.png), [crop metrics](crops.json), [Authentic replay](parity.json) |
| remaining uncertainty | One M4 Pro, a synthetic score, short clips and three full-size frame samples. Local contrast does not establish preference. |
| next | Compare Flower against both the approved reference and native feedback before any promotion. |

12 December 2026 · [ADR-0014](../../docs/adr/0014-resolution-independent-rendering.md) · approved local baseline `a447336`.

## Experiment

In the Player use `?profile=enhanced&scale=reference&detail=on`. Remove the final flag to return to the approved grid. Only programmable composites above the reference size use the filter. It adds four texture reads to the existing presentation pass and allocates no additional render targets. The same signal is sent to each feedback step. Display smoothing was off in this study.

The [stripe test](stripes.milk) draws a sine at one cycle per four history texels. Compare 3,712 red samples in the centre row at 4K against the analytic curve with the authored half-texel composite offset. The mean absolute error was 6.317 levels with the approved grid. An initial one-pixel stencil gave 4.708, missing the test target of four. The two-pixel stencil gave 2.770. The two flat channels stayed within one code value. This is a development fixture, so prefer the real-scene checks below for generalisation.

## Method

Each preset receives the [same fixture](../music-4.1.8/RESULTS.md) for 480 manual steps with every fourth frame sampled to a 320×180 grid. Compare the [approved recordings](../mleko-scale/after.json) with fresh candidate samples. Additional native-grid and projectM 4.1.8 metrics are retained from that study. No new native capture was needed. Previews can alias fine detail. Timings alternate build order and use fresh 150-step runs in Chrome on both builds, excluding 30 warmup steps and waiting for GPU completion after every step. The scheduler check uses repeated fixture PCM with visible Chrome. It measures submissions only.

The full-size readback uses a separate instrumented run. Compare both RGBA16Float history textures at frames 1, 30, 120, 240 and 480. For each of three presets capture all 4K display pixels at the brightest tick selected by the earlier 1080p study. The [512×288 centre samples](crops.png) show native Enhanced, approved reference and detail left to right. Rows show Liquid Beats, The Drain to Heaven and Flower. The centre of The Drain to Heaven is dark, so its full-frame numbers are more informative. Native-grid feedback can change composition, so a pixel error alone cannot establish quality.

## 4K findings

Across 20 presets median p95 increased from 7.55 to 9.25 ms and the maximum from 11.4 to 12.1 ms. No steps exceeded 16.67 ms in 2,400 measured steps per build. Mean absolute change in per-scene brightness was 0.0055 on a 0–255 scale, with a maximum of 0.0226. Counts of near-black frames and repeated preview pairs were unchanged. The four 1080p controls and the 720p Flower control matched the approved preview hashes. At 1440p Flower changed from 45.54 to 45.28 mean RGB.

All 30 sampled feedback texture hashes matched the approved build and prior archive. The display does change. Full-size horizontal contrast measures mean absolute differences between neighbouring pixels. Peak counts include a pixel if any channel reaches 255.

| 4K frame | Mean before → after | Contrast before → after | Peak pixels before → after |
|---|---:|---:|---:|
| Liquid Beats · 349 | 62.236 → 62.233 | 1.114 → 1.234 | 481,476 → 504,556 |
| The Drain to Heaven · 437 | 56.039 → 56.043 | 1.685 → 1.977 | 663,179 → 670,022 |
| Flower · 453 | 63.417 → 63.420 | 10.110 → 15.105 | 27,158 → 44,296 |

Native-grid Flower had full-frame contrast 12.038 at this tick. The filter overshoots it and increases sampled motion from 18.39 to 22.38, against 13.67 on native Enhanced and 13.76 on projectM. This is a temporal difference metric, not a measurement of flicker or musical accuracy.

[Offline mixes](strength.json) combine the recorded centre crops at five weights after quantisation. These are estimates. At 50% the Flower crop contrast reaches 13.31, close to native 13.12. Mean absolute pixel difference from native still increases from 21.55 to 23.12. At 100% it reaches 24.99. Lower strength can temper contrast but offers no evidence of recovering the lost texture pattern. Liquid Beats also moves farther from native in this crop. The black centre in chapter 03 is inconclusive.

## Reproduction

Use the [reference study inputs](../mleko-scale/RESULTS.md). OUT is a new directory containing the same manifest.json and music.f32, PACK is the original corpus and GRID is the retained reference-grid study scratch directory. Serve approved main on 127.0.0.1 port 48769 and this candidate on 48768. Rebuild with the same toolchain to satisfy both bundle checks. The probe uses the same reset and PCM instrumentation as the reference study.

```sh
d=verification/mleko-detail
python3 "$d/study.py" "$OUT" "$PACK"
python3 "$d/history.py" "$OUT" "$PACK"
python3 "$d/live.py" "$OUT" "$PACK"
python3 "$d/crops.py" "$OUT" "$GRID"
python3 "$d/strength.py" "$OUT" "$GRID"
python3 "$d/reels.py" "$GRID" "$OUT" "$OUT/viewer"
cp "$OUT/crops.png" "$OUT/viewer/"
python3 "$d/summary.py" "$OUT"
```

Run summary.py without arguments for committed results. Run the [six-group comparison](../shared-rows-4.1.8/RESULTS.md) separately against the candidate production URL to verify Authentic. Raw images and local movies remain outside Git, except the lossless comparison PNG.

## Pacing and retest

[Flower](live-8.json) ran 60 seconds at 4K with a maximum interval of 16.8 ms across 3,603 submission intervals. The initial [Strangely Dynamic World run](live-17.json) produced 3,593 intervals, with three consecutive gaps of 50.1, 116.6 and 50.0 ms starting at zero-based interval 1,674. A separate [paired replay](replay.py) gave 3,603 intervals with a maximum of 16.8 ms on both [approved](replay-approved.json) and [detail](replay-detail.json) builds. The first stall is unresolved. Reproduce with `python3 "$d/replay.py" "$OUT" "$PACK"`. These timings describe browser submissions, not display or speaker latency.

Two DJ unit tests timed out during concurrent reel encoding. With encoding finished, the same test command and unchanged timeouts passed 1,346 tests with nine skipped. All 30 focused Chrome tests passed. Build, typecheck, lint, formatting and dead-code checks passed. Existing bundle-size and dependency-ignore notices remain.

All 552 Authentic presets passed with 2,760 unchanged browser images and no changed comparison rows. The detail trial covers 20 presets at 4K and selected controls at smaller sizes. The local reel passed hash, frame count and duration checks. Chrome playback and chapter selection worked.

**Recommendation — hold.** Keep the approved grid on main. The detail option increases the measured contrast of Flower past the native target and adds highlight peaks. A better next experiment would evaluate native-resolution geometry separately while keeping the approved colour feedback untouched.
