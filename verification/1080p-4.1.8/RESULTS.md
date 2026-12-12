# Sustained 1080p qualification against projectM 4.1.8

12 December 2026 · [ADR-0012](../../docs/adr/0012-milkdrop-fidelity.md) · [Earlier 640×400 run](../frame-60-4.1.8/RESULTS.md) · [Summary](summary.json)

| Field | Finding |
| --- | --- |
| result | Complete. Sustained image fidelity needs follow-up. |
| claim | Both ten-minute routes tracked all pulses. Three originals diverged from projectM in the separate fixed-step comparison. |
| evidence | 1,184 matched onsets, four two-refresh intervals across 72,019 submissions, 32/56 image checks passed. |
| remaining uncertainty | One Mac and one run per case. No physical speaker or display timing, no full-corpus HD claim, no driver memory measurement. |
| next | Trace Cauldron at 1080p from frame 1 to 60, separating the waveform, stored feedback and composite at the first differing pixel. Repeat these checks and the existing 552 gates after any change. |

## Fixed-step images

Build `8de2ab6`, Authentic, Apple M4 Pro. The production entry bundle SHA-256 was `a45ab10956009291d8dc49be90d901152286d86cf1d8c064c522be96ffb74d5c`. The [native client](capture.py) used the instrumented 4.1.8 OpenGL library. [Chrome 159.0.8154.58](browser.mjs) used hardware WebGPU at DPR 1. Both rendered every frame through 3,600 at a simulated 60 Hz, with a continuous clock and analysis over repeating two-second PCM. Browser capture waited for submitted work. Wall-clock pacing cannot account for these fixed-step differences.

The four originals are the prior frame-60 investigation set. The earlier 552/552 result still applies at its five 640×400 checkpoints. These are different resolutions and durations on the same renderer. The [pixel gate](../../apps/playground/browser/pixels.ts) requires RGB mean absolute error ≤3 on 0–255, ≤3% of pixels with any channel difference >16, and foreground precision and recall ≥90% where defined. The foreground test uses a two-pixel neighbourhood and excludes the outer 16 pixels.

| Original | Frame 60 MAE at 640×400 → 1080p | HD passes | First sampled miss | Worst MAE | Worst changed fraction |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cauldron | 0.24688 → 3.03810 | 2/14 | 60 | 6.36 | 17.62% |
| Liquid Beats | 0 → 0 | 14/14 | None | 0 | 0% |
| The drain to heaven | 0 → 0 | 8/14 | 900 | 24.02 | 43.17% |
| Volcano | 0.00241 → 0.00082 | 8/14 | 900 | 9.82 | 40.49% |

[All sampled frames and hashes](hd/feedback.json) cover 1, 30, 60, 90, 120, 180, 300, 600, 900, 1200, 1800, 2400, 3000 and 3600. Ten Liquid Beats samples have zero foreground pixels above threshold in either image. The four active samples also match exactly. The [native log](hd/native.json) records OpenGL zero-texture warnings for all except Cauldron. Their effect is unresolved. [Signal alignment](hd/alignment.json) found identical native trace hashes across all four. Standalone TypeScript replay matched time, stereo waveform and volume exactly, with maximum absolute bass attenuation error 4.14 × 10⁻⁷ or less. Other inputs and intermediate shader states remain unverified.

| Check | Native 4.1.8 | Browser |
| --- | --- | --- |
| Cauldron at 60 | ![Native Cauldron](cauldron-60-native.png) | ![Browser Cauldron](cauldron-60-browser.png) |
| The drain to heaven at 1200 | ![Native Drain](drain-1200-native.png) | ![Browser Drain](drain-1200-browser.png) |

## Playback timing

[Raw timing](long.json) uses the [marked three-level blur preset](../audio-sync/long-preset.milk), ten passes on every frame at 1920×1080. Each 600-second run used a muted 48 kHz graph. Positive offsets measure from independent worklet onset to GPU submission with the bright centre pixel verified asynchronously. Line-in used a generated MediaStream. Neither route measures acoustic output, Yeti capture, scanout or panel latency.

| Route | Matched | Median / p95 / max ms | Linear slope ms/min | Last minus first minute median ms | Frames | p99 / max interval ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| File | 592/592 | 12.56 / 23.00 / 31.06 | +0.114 | +1.27 | 36,010 | 16.8 / 33.4 |
| Generated line-in | 592/592 | 12.73 / 22.19 / 24.52 | −0.050 | −1.02 | 36,009 | 16.8 / 33.3 |

No extra edges, skipped readbacks or pixel mismatches. Each route had two 33 ms intervals, around 82 and 498 seconds for file and 26 and 443 seconds for line-in. Neither had a three-refresh gap. The small trends have opposite signs. A longer run would be needed to bound drift over a set.

The [December 2 baseline](../audio-sync/long-1080p-summary.json) used the same preset and MP3 hashes. File median/p95 was 11.60/22.00 ms with three 33 ms gaps and one 50 ms gap. Generated line-in was 12.00/21.58 ms with two 33 ms gaps. Chrome changed from 158 to 159 and the graph from eight to ten passes, so differences cannot be attributed to one code change.

Cumulative creation counts sampled every 600 frames stayed at 12 textures, eight buffers including four readback buffers, and 14 cumulative pipelines. Both runs destroyed all tracked textures, buffers and the device, and unconfigured the surface. Counts describe API lifetimes only. The graph pass count is distinct from cumulative pipeline creations reported by the GPU observer in the fixed-step records.

## Real-time originals

[Four sequential one-minute sessions](hd/live.json) used the original files and repeating fixture without the audio marker. Each averaged about 60 submissions/s with a p99 interval of 16.8 ms. Each had one two-refresh interval, at roughly 23–25 seconds. This clustering warrants investigation before attributing the gaps to any shader. The first two submissions were only 0–0.1 ms apart on the document timeline. The raw data includes both. Submission timing cannot establish whether the panel repeated a frame.

| Original | Submissions | Longest interval ms | Textures / buffers / pipelines created |
| --- | ---: | ---: | ---: |
| Cauldron | 3,604 | 33.3 | 5 / 4 / 11 |
| Liquid Beats | 3,604 | 33.4 | 11 / 4 / 17 |
| The drain to heaven | 3,603 | 33.2 | 10 / 4 / 16 |
| Volcano | 3,604 | 33.3 | 8 / 4 / 12 |

All sampled creation counts were steady through each session. All tracked buffers, textures and devices were destroyed and all surfaces unconfigured on close.

## Reproduction

Use a fresh directory, the original pack root containing `Milkdrop-Original`, and the install prefix ending in `/lib` from [the pinned build](../native/build-4.1.8.sh). Set PACK and INSTALL to those absolute paths. Use macOS, Node 24, Bun, Python 3 with assertions enabled, ffmpeg, Xcode tools and hardware Chrome. Run each capture alone. Start the preview in a separate terminal after building with `bun run preview --host 127.0.0.1 --port 48768 --strictPort`.

```sh
set -e
q=verification/1080p-4.1.8
d=$(mktemp -d)
bun run build
python3 "$q/prepare.py"
node "$q/run.generated.mjs" apps/playground/dist "$d/long.json" 600 file,line
python3 "$q/capture.py" "$INSTALL" "$PACK" "$d/hd"
bun "$q/alignment.ts" "$d/hd"
node "$q/browser.mjs" http://127.0.0.1:48768 "$PACK" "$d/hd"
node "$q/browser.mjs" http://127.0.0.1:48768 "$PACK" "$d/hd" live
python3 "$q/summary.py" "$d"
```

[Preparation](prepare.py) derives the ignored timing runner from the preserved audio-sync harness. The generated SHA-256 was `9c256793cc7eb2e7ec3147a903ce848e385d23087307c2b2f248607ba7069bff`. [Analysis](summary.py) reuses the historical onset algorithm with its graph expectation raised from eight to ten in memory. To replay the summary without hardware, copy this directory to scratch, run the analysis from the checkout with that copy as its argument and compare summary.json. The permanent record includes raw timings, sampled metrics, hashes and two lossless pairs. Other image pairs and binary signal traces are scratch outputs.
