# Pressure Motion • Phase 1

## Listen

Start at low volume. The Saw and Square A/B WAVs each play eight bars of **A Direct**, then the same performance through **B Fitted** at **13.521 seconds**. Each reel is 27.042 seconds long. Both voices come from the ACID PAL synthesizer. B retains the earlier [fit to isolated hardware notes](../research/dinsync.md). This comparison adds a new performance and leaves both voicings unchanged.

| Listen for | A Direct | B Fitted |
| --- | ---: | ---: |
| First pattern and its octave and accent variation | 0.00 s | 13.52 s |
| Three consecutive accents as resonance rises | 4.23 s | 17.75 s |
| The opening pattern again with a brighter, shorter envelope | 6.76 s | 20.28 s |
| Glide from the end of F into C, then a long filter close | 11.83 s | 25.35 s |

In the standalone player choose **Steps → Demo**. For hands-on comparison press **B** or **A** during playback. Turn one knob to override just that movement. At the end the editor restores your patterns and held controls. To try Square, open the motion file from the Square folder in the Steps recording row and press **Replay**. Opening a file replaces the previous Steps take, so save any take you want to keep first.

## Performance and matching

The order is **A E B C A B F C** at 142 BPM. A–D use Pressure bars 17, 29, 33 and 38. E and F use variations of A and D with seeds 17 and 31. All eight bars share the patch from bar 29. The performance records 3,503 targets for cutoff (141–810 Hz), resonance (53–98%), envelope modulation (9–68%), decay (113–440 ms) and accent (52–100%). Each pass contains 649,014 frames at 48 kHz.

The export measures gated integrated loudness, then applies one constant gain per voice. The audio stays dry. Independent FFmpeg EBU R128 measurements of the mono 24-bit masters gave the following results.

| Master | Integrated LUFS | Sample peak dBFS | True peak dBTP |
| --- | ---: | ---: | ---: |
| Saw A | −22.0 | −3.86 | −3.7 |
| Saw B | −22.0 | −3.30 | −3.3 |
| Square A | −22.0 | −5.95 | −5.9 |
| Square B | −22.0 | −4.39 | −4.4 |

The recorded signal and replay were identical on all four paths using different block sizes. Each gain-adjusted export matched its corresponding live signal after 24-bit quantization. After fitting a single gain, independent Rust renders differed by at most 1.10 counts on the 24-bit scale. The original Pressure score and its Direct and Fitted voices were preserved. The live player uses fixed audition trims. Use the WAVs for the measured comparison.

## Output checks

**Reliable xrun-free playback remains unverified.** This shared Linux guest has no physical audio device. Two full passes per period ran through the private synchronous JACK2 dummy driver with monitor ports enabled, using B Fitted Saw with motion at 48 kHz. Every captured pass matched all 649,014 offline frames. All four failed the strict xrun check. Synchronous capture can preserve sample order even when the server runs late.

| Period | Pass | Callbacks | Xruns | Gaps over two periods | Longest gap | Longest fill |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 512 | 1 | 1,268 | 2 | 2 | 87.51 ms | 0.223 ms |
| 512 | 2 | 1,268 | 1 | 1 | 46.88 ms | 0.082 ms |
| 256 | 1 | 2,536 | 5 | 5 | 26.95 ms | 0.078 ms |
| 256 | 2 | 2,536 | 4 | 3 | 87.32 ms | 1.113 ms |

The queue never ran dry and no measured fill exceeded its period (10.67 or 5.33 ms). The client and monitor xrun counts agreed. JACK ran without real-time scheduling and reported that it could not lock memory. A player build started near the end of the final pass. These observations do not establish the cause of each late period or predict performance on a dedicated machine.

The muted Chromium tests ran in a visible headless tab with 128-frame worklet calls at 48 kHz. The live panel test observes browser counters between the first playing snapshot and completion. The separate output check warms the context, measures the full pass and saves a report only after verifying the rendered frame count. The browser selects its actual buffer. Base latency rounded to frames is not a hardware period measurement.

| Test | Requested frames | Base frames | Underruns | Lost ms |
| --- | ---: | ---: | ---: | ---: |
| Live panel during development build | 512 | 512 | 23 | 245.3 |
| Live panel after build | 512 | 512 | 4 | 42.7 |
| Live panel after build | 256 | 481 | 11 | 110.2 |
| Standalone Motion output check | 512 | 512 | 2 | 21.4 |
| Standalone Motion output check | 256 | 481 | 3 | 30.1 |

These are individual observations under variable host load. Use **Pressure-Motion-Check.html → Run Both → Save JSON** with other playback stopped to obtain a local report. The checker records the browser's own underrun counters when available. It reports N/A when they are missing.

## Reproduce

From the Rust package directory with the [player dependencies](../../player/README.md#build-from-the-acid-pal-worktree) installed, build and verify the demo. The ZIP contains both reels and two folders of audio and editable material.

```sh
cargo build --release --locked
cd player
npm run build
npm test
node motion-demo.mjs
cd ..
python3 tools/verify_bank.py player/dist/Pressure-Motion.zip
```

The hardware adapter passed a Rust cross-target check for Apple Silicon. Physical Core Audio validation is still needed. On macOS, set the output low, extract the files and use the paths from the same folder. This example plays six repeats per pass and checks both requested periods twice.

```sh
python3 tools/check-coreaudio.py --fitted --score /path/to/Saw/Pressure.line.json \
  --motion /path/to/Saw/Pressure.motion.json --loops 6 --passes 2 --report motion-mac.json
```

On Linux, use the same file pair with the private JACK test. Each command collects two one-pass captures and fails on any reported xrun.

```sh
export ACID_TEST_SCORE=/path/to/Saw/Pressure.line.json
export ACID_TEST_MOTION=/path/to/Saw/Pressure.motion.json
tools/check-jack.sh --fitted 512 2
tools/check-jack.sh --fitted 256 2
```

## Regression checks

- Rust release builds passed 38 default tests and 57 all-feature tests. The standard suite excludes three JACK tests that need an external server. The separate measurements above exercise the playback monitor. Native and WebAssembly Clippy passed with warnings denied.
- The original process-wide allocation counter reported four calls once on a plain score and zero on an unchanged rerun. The counter now isolates the executing thread. A positive control detects one allocation and one release before the measurements. The tested transport, movement, queue and live player paths measured zero heap calls on that thread.
- Six Core Audio report tests and three calibration tool tests passed. The 16 Node checks include validation, repeated pads, recording and 1,200 seeded variation trials. Browser checks exercise recording, save, reload, damaged file rejection, replay with live overrides, restoration of the edited bank, early finish, exports and narrow layouts.
- The previous 549849c player and the new WebAssembly builds produced bit-identical results for the full Pressure score, the automated performance with overrides and the edited two-bar repeat tests on both SIMD and scalar paths.
