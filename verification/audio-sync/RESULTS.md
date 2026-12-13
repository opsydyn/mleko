# Audio fidelity and MilkDrop timing

On 2 December 2026 the same probes ran against pre-integration main `f3d44296e33a22dd96822bc1297c32802fc79cdb` (before) and that main revision with the output-aligned audio changes, `a0b0b4753a0de83f57d83a0f7150a2f8f8bff7d8` (after). Both used Chrome 158.0.8127.107 on macOS 26.6.2 and the same generated MP3 (SHA-256 `e559fe7915bd24dc523f20613bc073652cac1eb8ff2c28418062c89b37b79c92`).

The subsequent 1080p runs measured drift and long frames over ten minutes per route. A physical test measured the sound and light from the speakers and monitor at the listening position. [Ten-minute and physical measurements](LONG-RUN.md)

## Normal playback

| Sine frequency | Before, dB | After, dB |
| --- | ---: | ---: |
| 1 kHz | −0.019 | 0.000 |
| 10 kHz | −2.011 | 0.000 |
| 15 kHz | −5.105 | 0.000 |
| 18 kHz | −8.343 | 0.000 |
| 20 kHz | −11.740 | 0.000 |

The table reports the steady-state transfer gain of the platter. [Before DSP results](before-dsp.json) · [After DSP results](after-dsp.json)

## What reaches the visualizer

| 1 kHz tone | Before audio peak | Before waveform peak | After audio peak | After waveform peak |
| --- | ---: | ---: | ---: | ---: |
| Unity fader, filter off | 0.458 | 0.479 | 0.460 | 0.460 |
| Muted fader | 0.000 | 0.479 | 0.000 | 0.000 |
| Unity fader, 120 Hz low-pass | 0.007 | 0.479 | 0.007 | 0.007 |

An imported programmable preset set its red channel from the MilkDrop bass register. Its canvas center stayed red through mute in the baseline build. With the update, the pixel went from red (255, 0, 0) to black (0, 0, 0) when muted, then returned to red when the fader reopened.

With line-in active, loading a local file previously stopped the visualizer, as did subsequently playing that file to its end. The frame counter advanced zero times in each 500 ms observation. With the update it advanced 30 times in each observation and the input stayed connected.

## Timing at 1080p

| Route and build | Pulse matches | Median offset | p95 offset | Worst offset | p99 frame interval | Estimated missed refreshes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Local file before | 39/39 | 15.06 ms | 23.79 ms | 28.19 ms | 16.8 ms | 0 |
| Local file after | 39/39 | 9.67 ms | 20.60 ms | 22.48 ms | 16.8 ms | 0 |
| Line-in before | 39/39 | 12.17 ms | 21.23 ms | 21.46 ms | 16.8 ms | 0 |
| Line-in after | 39/39 | 10.29 ms | 21.23 ms | 21.73 ms | 16.8 ms | 1 |

The after line-in run included a 33.3 ms interval. Each timing row describes one run. More repetitions would be needed to attribute millisecond-scale changes in timing to the implementation. [Before browser results](before-browser.json) · [After browser results](after-browser.json)

## Regression checks

The combined source passed all 384 workspace tests and all 42 production playground browser tests. The beat-pilot regression also passed three targeted repeats and exercised a change of beat phase against a simulated 140 ms output delay. [Beat-pilot regression](../../apps/playground/browser/beat-pilot.spec.ts)

The paused-jog browser regression simulated an output timestamp lag of 450 ms and confirmed that the delayed scratch continued drawing while the transport remained paused. [Paused-jog regression](../../apps/playground/browser/files.spec.ts)

## Reproduce

Run from the worktree root with dependencies installed, Chrome available to Playwright, and ffmpeg with libmp3lame on PATH. Build each revision separately and supply its build directory to the same browser probe. For the baseline build and DSP source, use a separate checkout of `f3d4429`. The browser JSON includes SHA-256 hashes of the production JavaScript bundles.

```sh
bun run build
bun verification/audio-sync/dsp.mjs packages/audio/src/platter.ts
node verification/audio-sync/browser.mjs apps/playground/dist /tmp/mleko-audio-results.json
```

## Measurement boundaries

- The DSP probe starts the production platter from rest and sends it 48 kHz sine waves in 128-frame blocks. It compares output RMS to input RMS over seconds two through three. This isolates normal-speed playback from the MP3 encoder, browser effects and output device.
- The browser uses the built First Light playground in headless Chrome at 1920 × 1080 and DPR 1. Each run plays a new 24-second stereo MP3 and opens a generated line-in stream. Each carries 39 bursts of 1 kHz tone, 52 ms long. The generated stream staggers the pulse times within groups of four. Each Web Audio context has a silent sink. The updated player uses its render-head fallback on that sink. Wired device timestamp compensation is outside this browser measurement.
- A parallel AudioWorklet timestamps the first input sample above 0.025. The probe samples the same audio context's clock immediately after the GPU queue submission carrying the first First Light waveform above 0.025. File measurements tap the gain connected to the playback destination. Line measurements tap the playground's incoming MediaStream source. A pulse is paired if exactly one visual onset falls within 200 ms. The report retains event counts and the signed difference (visual submission minus audio sample time). Percentiles use nearest rank.
- Frame intervals come from the playground's animation callbacks. A missed-refresh estimate rounds each interval to whole 60 Hz periods. Hardware capture latency, acoustic output, display scanout, long-session drift and heavy presets require separate testing.
- For the fader and filter checks the browser plays a steady 1 kHz tone. It samples the post-fader audio and the uploaded waveform at each frame after settling. Each value is the median of per-frame peaks over 600 ms. First Light applies its own waveform scale and smoothing, so compare *changes* in each signal relative to unity.
- For continuity, active line-in takes priority and a two-second file is loaded and played to its worklet end notification. The probe counts rendered frames for 500 ms after loading and another 500 ms after the file ends.
