# First Light qualification

These measurements predate the Mleko rename. The reports, filenames and commands use the current name. The measurements, images and [original check log](clean-check.txt) are unchanged.

Measured on 2026-12-01 on an Apple M4 Pro, macOS 26.6.2 and Chrome 158.0.8127.37. Native projectM 4.1.3 loaded the original MIT-licensed First Light preset. Mleko rendered a separate Effect UI composition with WGSL. The fixture SHA-256 is `86ab8fe4f9ad0421786d2276b701a1e5d276017ed69a2cd3546b84791ad9031c`. The local copy and its attribution travel with this repository.

| Native projectM, frame 60 | Mleko, independent PCM analysis, frame 60 |
| --- | --- |
| ![Native reference](reference/60.png) | ![Mleko render](browser/pcm-60.png) |

The comparison film places projectM on the left and Mleko on the right. It contains 120 successive screenshots at 60 frames per second. The measurements use the original PNG pixels before video encoding. [Comparison film](browser/first-light.mp4)

## Visual and signal evidence

Both engines consumed 800 stereo samples per channel per logical tick at 48 kHz. The native harness fixes the clock and four hue offsets, then records time, attenuated bass, volume and both aligned 480-sample waveforms immediately before drawing. Each record contains 963 little-endian float32 values. A repeated native run reproduced the five retained PNG files and the entire signal trace byte-for-byte. The native OpenGL context reported `0x500` after engine creation, before loading the preset. Preset failure callbacks and readback errors abort the harness.

Two browser runs each drew all 120 frames. One analysed the generated PCM locally. The other consumed the recorded native signals. Both passed the same criteria on every frame. Worst mean absolute RGB error was 0.00360 levels on an eight-bit channel. At most 22 of 256,000 pixels in any comparison differed by more than 16 on a channel. In the interior foreground comparison the minimum precision was 100% and minimum recall was 99.996%. Frame 100 contained five foreground pixels in each renderer. [240 per-frame measurements](browser/comparison.json) · [Threshold definitions](criteria.md)

Across all frames the independent analyzer reproduced both aligned stereo channels exactly. Maximum absolute attenuated bass error was 0.00000835. Maximum volume error divided by `max(1, native volume)` was 0.000519. The independent path calculates the signal from PCM without reading the native trace. [Audio comparison test](../packages/audio/src/reference.test.ts)

At frame 60 clearing feedback changed 31.79% of pixels, swapping stereo changed 32.15% and setting the bass input to zero changed 20.98%. Dimming presentation changed 23.01% at frame 30. Removing the dimmer restored the baseline exactly at frame 60. Together these checks exercise recursive history, channel placement, audio-driven zoom and the separation between presentation and history. [Negative controls](browser/controls.json)

## Frame cadence and ownership

At 1920 × 1080 the Apple Metal adapter reported 654 frame intervals, p50 16.7 ms, p95 16.7 ms, p99 16.8 ms and zero estimated missed 60 Hz refreshes. These values cover roughly 11 seconds of browser frame scheduling during an automated, recorded run. Sustained performance, GPU execution time and other adapters remain unmeasured. [Timing and native allocation counts](browser/performance.json)

The graph used two live history textures, two GPU buffers and four pipelines during playback. Resize and reset each replaced the history pair. On close the browser probe counted six texture destroys, two buffer destroys, one canvas unconfigure and one device destroy. The test also exercised pause, manual step and resume. The separate triangle exercises keyed structural changes and device loss. Strict typecheck, lint, format, seven unit/property tests, the production build and all five browser tests passed.

## Clean checkout

A fresh local Git clone of standalone source commit `0f51511cc0a3530b62998660d48196f08dd59d56` started with empty dependency and build directories. The retained evidence manifest verified, `bun install --frozen-lockfile` succeeded and the original verification task passed all seven unit/property tests and five browser tests. The clone finished with a clean Git status. The separate full-sequence run supplied 120 native reference images through the reference directory override. A fresh native source build also reproduced the five retained PNGs and signal trace. [Clean-run transcript](clean-check.txt) · [Input and evidence hashes](SHA256SUMS)

## Boundary and next comparison

First Light exercises the fixed-function preset path, including a 32 × 24 warp mesh, decay, mode-7 stereo waves, centre darkening, borders and the final corner tint. The verified operating point is one preset, one two-second signal and one device. The browser includes an authored TypeScript composition and a reimplementation of the required behaviour. Only the native harness reads the `.milk` file. File and microphone playback, general preset import, arbitrary EEL equations and translation of legacy shader code remain open.

A useful next fixture is a preset with a custom composite shader, such as Afterglow. Qualifying its composite in WGSL against the same fixed-clock, controlled-input reference would exercise a new capability before taking on a general importer.
