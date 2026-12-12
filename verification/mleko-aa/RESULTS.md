# Mleko Enhanced · four-sample geometry coverage

| Field | Finding |
|---|---|
| result | complete |
| claim | Four samples smooth thin edges, but Liquid Beats loses roughly half its brightness. |
| evidence | [Pixel comparison](edges.png), [paired baseline timings](baseline.jsonl), [measurements](measurements.json), [repeat captures](repeat.json), [Authentic comparison](parity.json) |
| remaining uncertainty | One M4 Pro, Chrome, one synthetic score and eight seconds per scene. Sampled previews cannot establish visual preference or physical display timing. |
| next | Keep the experiment isolated. Test smoothing on presentation only and require unchanged feedback on Liquid Beats and The Drain to Heaven. |

12 December 2026 · [ADR-0013](../../docs/adr/0013-enhanced-milkdrop-rendering.md) · baseline `882a419`.

## What changed

On this branch open `?profile=enhanced&aa=4` to compare with `?profile=enhanced`. Authentic remains the default. The [graph session](../../packages/webgpu/src/graph-session.ts) resolves a four-sample half-float warp target once after the leading compatible geometry. No extra draw passes. The additional logical attachment payload is 63.28 MiB at 1080p and 253.13 MiB at 4K, excluding driver overhead. The option applies even on programmable warps with no eligible geometry. Draws after the first history-oriented stage receive no additional coverage.

## Feedback and motion

The left image uses [retained Enhanced frames](../mleko-blur/measurements.json). The right uses the candidate. Each of 20 presets received the same stereo 120 BPM score at both resolutions for 480 manual steps at 60 Hz. We sample every fourth step at 320×180. Mean RGB uses a 0–255 scale. Near-black means a frame mean below 1. Motion is the mean absolute RGB change between successive samples.

| Chapter | Source | Mean RGB before → after | Motion before → after | Near-black frames out of 120 |
|---|---|---:|---:|---:|
| 02 · Liquid Beats | 1080p | 21.56 → 11.51 | 26.65 → 15.99 | 2 → 6 |
| 02 · Liquid Beats | 4K | 10.63 → 4.55 | 15.33 → 7.31 | 6 → 30 |
| 03 · The Drain to Heaven | 1080p | 21.95 → 24.06 | 12.29 → 13.05 | 5 → 5 |
| 03 · The Drain to Heaven | 4K | 0.71 → 0.61 | 0.93 → 0.85 | 97 → 101 |

All 40 sampled streams changed hash. At each size 11 adjacent pairs remained identical in chapter 13 on both builds. These are repeated sampled images in manual playback. They do not measure missed presentation deadlines. The opposite brightness changes at 1080p make a global gain correction unsuitable. The experiment changes both rasterisation and feedback input. It does not isolate the cause of the brightness loss.

## Render timing

Fresh timings alternate build order by preset. Each case waits for GPU completion and excludes 30 warm-up steps before measuring 120. Each column summarises 20 per-preset p95 values.

| Source | Median p95 before → after | Worst p95 before → after | Steps over 16.67 ms per 2,400 |
|---|---:|---:|---:|
| 1080p | 4.85 → 5.60 ms | 7.8 → 7.5 ms | 0 → 0 |
| 4K | 9.20 → 10.30 ms | 12.9 → 13.9 ms | 0 → 0 |

Flower moved from 8.8 to 13.9 ms at 4K and Strangely Dynamic World from 11.5 to 11.7 ms. Single runs include scheduling noise.

[Flower](live-8.json) and [Strangely Dynamic World](live-17.json) ran for 60 seconds each at 4K in Chrome 159.0.8154.58 on Apple Metal, with the normal Player scheduler and repeating fixture PCM. Across 3,603 and 3,602 intervals, the maximum was 16.8 ms in each. The [earlier blur study](../mleko-blur/RESULTS.md) also peaked at 16.8 ms. These document timeline timestamps at GPU submission cannot establish physical output, speaker sync or long-term drift.

## Reproduction

Serve the approved Enhanced production build on 127.0.0.1 port 48769 and this branch on 48768. The [probes](probes.py) pin both JS hashes and inject the same PCM. Follow the [previous setup](../mleko-blur/RESULTS.md) with a fresh AA directory containing manifest.json and music.f32, the preset PACK and retained native MUSIC inputs. BLUR points to the previous study directory containing its RGB streams and measurements. Native projectM 4.1.8 inputs and measurements are reused.

```sh
j=verification/mleko-aa
python3 "$j/study.py" "$AA" "$PACK" "$MUSIC"
python3 "$j/recheck.py" "$AA" "$PACK"
node "$j/edges.mjs" "$AA"
python3 "$j/summary.py" "$AA"
python3 "$j/reels.py" "$BLUR" "$AA" "$AA/viewer"
cp "$AA/edges.png" "$AA/viewer/"
```

Run summary.py without arguments for committed evidence. The [six-group verification](../shared-rows-4.1.8/RESULTS.md) checks Authentic against the established browser hashes and projectM ledger. Raw streams and local review movies stay outside Git.

## Edge diagnostic and checks

The first linear-sampled fixture obscured the rasterisation difference. With [point sampling](edges.milk), the approved build failed the new partial-coverage test. The [640×400 diagnostic](edges.json) counts values from 9 through 246 in isolated red and green channels. Partially covered pixels rose from zero to 303 on the pentagon and from zero to 1,255 on the thin wave. Integrated channel values changed by +0.26% and −0.26% respectively. Both peaked at 255. The [lossless capture](edges.png) shows approved Enhanced on the left and four samples on the right. The candidate without the option matched the approved fixture byte for byte. Authentic ignored the option.

All eight repeat captures of chapters 02 and 03 matched the original RGB hashes across both builds and sizes. The two local reels passed hash checks on input, 2,400 video frames each and 160 seconds of audio and video each. Chrome playback, chapter selection and resolution switching worked.

All 552 Authentic presets passed, with 2,760 unchanged browser images and zero changed comparison rows against projectM 4.1.8. Enhanced coverage was limited to the 20-preset study and focused fixtures. Build, typecheck, lint, formatting, dead-code and 21 historical checksum checks passed. Unit tests passed 1,346 with nine skipped. All 24 Enhanced and fidelity browser tests passed. Existing bundle-size and unused dependency-ignore notices remain.

**Recommendation — hold.** Keep the approved blur on main. The edge benefit does not justify the loss of trail brightness and extra storage in this version.
