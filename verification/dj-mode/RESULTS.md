# DJ mode verification

The layout decision and reference image are in [ADR 0008](../../docs/adr/0008-dj-mode-program-output.md). The browser tests use the production playground build.

![The running DJ desk mixing two generated test tracks and two live shader presets.](program-desktop.png)

The desktop capture shows the browser rendering the mix. Beat count can correct a half-time or double-time detection for the selected track independently of playback speed. Loading a new track resets its correction.

## Release candidate, one hour at 1080p

Chrome 158 played two decks on one 48 kHz silent output and rendered both demanding three-level blur presets into the Program canvas. The first ten minutes kept the crossfader centred. For the remaining fifty minutes, the test moved the fader to one side each minute, replaced the off-air track and preset, sought and changed its tempo, restarted it and returned the fader to centre. All 50 replacements completed. The raw file identifies the exact JavaScript bundles by hash. [Hour capture](release-set.json) · [Hour analysis](release-set-summary.json)

| Measurement | Release candidate |
| --- | ---: |
| Duration / submitted Program frames | 3,600.015 s / 215,870 |
| Median / p95 / p99 frame interval | 16.7 / 16.7 / 16.8 ms |
| Intervals from 33.2 through 33.5 ms | 91 |
| Three-refresh intervals / longest interval | 24 / 50.1 ms |
| Brightness checks on the actual blended pixel | 12,659 |
| Marker disagreements / readback or page errors | 0 / 0 |
| Detected master pulses / longest interval between onsets | 4,977 / 1.017 s |

All 24 three-refresh intervals fell within two seconds of a scripted deck replacement. The event groups include file loading, GPU preparation, seeking and fader movement. The measurements locate the stalls within that sequence but do not assign a cause to one of its operations. Render cadence is measured at GPU submission. The pulse counter verifies continuity of the test signal at its onset spacing and cannot detect every sub-pulse audio glitch.

In the first ten minutes, all 592 master-audio onsets matched Program pixels. The median offset was 11.96 ms, p95 was 21.98 ms and the fitted slope was −0.0383 ms/min. This window had 12 two-refresh intervals and a 33.4 ms maximum. For comparison, the earlier single-deck file run measured 11.60 ms median, 22.00 ms p95 and three near-33 ms intervals in ten minutes. Once the tracks were changed, their pulses were independently phased. The hour-wide evidence measures cadence, master onsets and composite-pixel agreement. [Ten-minute checkpoint](release-10m-raw.json) · [Timing and per-minute results](release-10m-summary.json) · [Single-deck baseline](../audio-sync/LONG-RUN.md)

The capture was saved successfully. The probe initially threw while printing its final frame count after the save. The reporting statement was corrected and exercised in a separate short run. The raw hour file was analyzed independently. To reproduce with the worktree build:

```sh
bun run build
node verification/audio-sync/long-browser.mjs apps/playground/dist /tmp/dj-set.json 3600 dj-set
python3 verification/dj-mode/set-analysis.py /tmp/dj-set.json /tmp/dj-set-summary.json
```

## Audio

Chrome 158 rendered a four-channel offline destination at 48 kHz. Master A appeared on channels 1–2 and pre-fader B on channels 3–4, with zero sample error on all four channels. A stereo destination refused private cue. A-only, B-only and restored-neutral stereo output matched the input exactly. The equal-power midpoint differed from the calculated stereo signal by at most 2.98 × 10⁻⁸ full scale. This qualifies digital routing. Physical headphone isolation requires a wired four-output interface. [Raw results](offline-audio-chrome.json) · [Browser test](../../apps/playground/browser/dj-audio.spec.ts)

| Input and playback rate | Linear reference | DJ resampler |
| --- | ---: | ---: |
| 18 kHz at 1.08× | −3.65 dB | +0.00017 dB |
| 20 kHz at 0.92× | −4.21 dB | −0.00055 dB |
| 20 kHz at 1.5×, unwanted alias | −2.73 dB | −84.35 dB |
| 20 kHz at 2×, unwanted alias | 0.00 dB | −103.20 dB |

The reference uses linear interpolation at the same fractional positions. The last two rows probe alias rejection beyond the ±8% tempo slider range. [Measurements](tempo-response.json) · [Reproduction](tempo-response.mjs)

## Browser behavior

The suite verifies independent transports, continued playback across view changes, failed track and preset replacement, GPU loss with audio continuity, and reopening Program. WebGPU readbacks gave RGB (255, 0, 0) at A, (188, 0, 188) at centre and (0, 0, 255) at B. The off-air feedback continued advancing and reversing the fader returned to A. [Transport tests](../../apps/playground/browser/dj-mode.spec.ts) · [Program pixel tests](../../apps/playground/browser/dj-program.spec.ts)

## Development capture

An initial ten-minute 1920 × 1080 run recorded 592 audio pulses. The p99 frame interval was 16.8 ms, the maximum was 33.4 ms, and 12 intervals were between 33.2 and 33.5 ms. Other browser regressions ran during this capture. The first observer predicted a black marker from Deck B alone at 39 readbacks where the actual blended pixel was 188. Because that observer could skip a change on A, this run does not establish sync drift. The subsequent observer reads both deck signals and their output mix. [Initial raw capture](1080p-raw.json) · [Probe](../audio-sync/long-browser.mjs)

The earlier single-deck physical capture has an unresolved camera timing bias. No fresh physical speaker-to-display timing was measured for DJ mode. [Physical measurement limits](../audio-sync/LONG-RUN.md)

## Dual-deck timing after correcting the observer

On the integration build, two playing decks drove 19 render passes per submitted Program frame at 1920 × 1080. Every one of the 592 independent master-audio onsets paired with a bright Program pixel. The median offset to GPU submission was 11.98 ms, p95 was 21.96 ms, and the fitted slope was +0.0231 ms per minute. Across 35,998 frame intervals, p99 was 16.8 ms, 13 intervals were 33.2–33.5 ms, and the longest was 33.4 ms. The capture uses a silent 48 kHz browser output and measures submission time. The machine also performed brief development checks during this pass. [Raw capture](integration-10m-raw.json) · [Per-minute analysis](integration-10m-summary.json)
