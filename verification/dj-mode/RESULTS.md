# DJ mode verification

The layout decision and reference image are in [ADR 0008](../../docs/adr/0008-dj-mode-program-output.md). The browser tests use the production playground build.

![The running DJ desk mixing two generated test tracks and two live shader presets.](program-desktop.png)

The desktop capture shows the browser rendering the mix. Beat count can correct a half-time or double-time detection for the selected track independently of playback speed. Loading a new track resets its correction.

## Disco mode

The live browser capture shows a centred mix of two local test tracks and two rendered presets in native fullscreen. The overlay operates the same transports and crossfader as the DJ desk. The browser tests exercise keyboard and touch-sized controls, focus restoration, fullscreen denial, GPU loss, preset colours and the return to the original canvas. [Live Disco capture](disco-live.png) · [Interaction tests](../../apps/playground/browser/disco-mode.spec.ts)

Chrome ran the two demanding blur presets on a 1920 × 1080 Program surface for two minutes. The test toggled the overlay eleven times. It submitted 7,205 frames, with a p99 and maximum interval of 16.8 ms. All 119 master-audio pulses paired with a visible marker and all 238 pixel readbacks agreed. Median audio onset to GPU submission was 12.69 ms and p95 was 22.63 ms on the silent 48 kHz output. The timing window begins after entering fullscreen. Like the existing renderer’s other canvas resizes, changing output dimensions reallocates the preset feedback textures. [Capture with bundle hashes and toggle timestamps](disco-1080p.json)

## One-press tempo matching

The production DJ desk loaded 135-second MP3 pulse trains at 128 and 124 BPM. Deck A’s tempo fader was at +0.32% and the crossfader at centre. In Chrome, two worklet taps timed each deck’s pulses on its own channel of the 48 kHz stereo master. A quiet copy of B on the left supplied input to the track analyser and remained below the pulse detector’s threshold. The capture used a silent audio sink. Each measurement omits the first observed pulse from the mean interval because the tap can connect partway through it.

| Measured at the master | Deck A | Deck B |
| --- | ---: | ---: |
| Four seconds before matching | 128.41010 BPM | 123.99719 BPM |
| Two minutes after matching | 128.40959 BPM | 128.40961 BPM |
| Pulses captured after matching | 257 | 257 |

Match A set B’s pitch fader to +3.55613%. The two measured beat periods diverged by 0.011 ms per minute in magnitude on these steady tracks. This measures relative tempo. The DJ chooses the starting beat and can nudge or adjust either fader afterward. Accuracy on other recordings depends on their detected local BPM and the selected beat counts. [Timestamped measurements](match-bpm.json) · [Production browser test](../../apps/playground/browser/match-bpm.spec.ts)

The standard test uses a short deterministic decoder fixture. For the long run, set `WIDMO_MATCH_FIXTURES` to a directory containing `A.mp3` and `B.mp3` and run the same browser test. The captured files used 48 kHz stereo, 192 kbps MP3, 880 Hz decaying pulses beginning 200 ms in, and 50 ms pulse windows. A was on the left, and B was on the right with a 1% left copy.

## Combined build with the projectM warp change

The merge with main commit `c8f2c0f` includes the inverse-zoom warp shader. On the combined production build, 50 alternating local track and preset replacements completed in 255.23 seconds at 1920 × 1080. The test used the hour-long rehearsal’s MP3 and preset fixture hashes, with five seconds between replacements. Across 15,314 submitted frames the longest interval was 16.8 ms. All 715 mixed-pixel checks agreed, with zero skipped readbacks and zero page errors. The workspace passed all 13 checks, including 53 Chrome browser tests. A separate full unit run passed all 396 tests. The one-hour measurements below identify the earlier DJ build by its bundle hashes. [Combined-build capture](merged-local-set.json)

## Frame pacing after the deck-replacement investigation

Two effects accounted for the earlier repeat pattern. The test driver constructed each replacement MP3 on the page thread. Selecting a local file removed the swap-associated stalls in a controlled pair of CPU profiles. During steady playback, the DJ scheduler also skipped a refresh roughly every 46 seconds as the display and nominal 60 Hz clocks moved apart. The revised scheduler follows the display at nominal 60 Hz and preserves a 60 fps target on faster displays. [Controlled reproduction, profiles and scheduler regression](file-selection/README.md)

Chrome 158 on Apple Metal rendered a second hour at 1920 × 1080 using the same preset and audio fixture hashes, a silent 48 kHz output, and all 50 alternating off-air deck replacements. Both runs exercised the seek, tempo change, preset warm-up and return to centre. The first column includes the injected-file overhead. The controlled runs above isolate that effect from the scheduler change.

| Measurement | Original rehearsal | Corrected scheduler and local files |
| --- | ---: | ---: |
| Submitted frames | 215,870 | 216,017 |
| Full-hour p99 frame interval | 16.8 ms | 16.8 ms |
| Longest frame interval | 50.1 ms | 16.8 ms |
| Near-33 ms intervals | 91 | 0 |
| Three-refresh intervals | 24 | 0 |
| Tested mixed pixels / disagreements | 12,659 / 0 | 12,207 / 0 |
| Longest gap between detected master pulses | 1.017 s | 1.017 s |
| Steady ten-minute matched onsets | 592 / 592 | 592 / 592 |
| Median / p95 steady audio-to-submission offset | 11.96 / 21.98 ms | 12.13 / 22.23 ms |
| Fitted offset slope, first ten minutes | −0.0383 ms/min | +0.0394 ms/min |

The corrected hour had zero late submissions during track replacement, preset loading, control operations or steady play. Drift is reported for the ten-minute steady mix, when both tracks share a pulse phase. These measurements end at GPU submission. Absolute speaker-to-display latency and physical headphone isolation remain unqualified. The final build passed 396 unit tests and 53 Chrome browser tests as well as typecheck, lint, format and dead-code checks. [Corrected hour capture](local-file-set.json) · [Hour analysis and action markers](local-file-set-summary.json) · [Ten-minute checkpoint](local-file-10m.json)

## Original release candidate, one hour at 1080p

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
