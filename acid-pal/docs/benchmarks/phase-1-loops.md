# Pressure — two-bar playback and automatic comparison

The [Effect Knobs player](../../player/README.md#alternate-two-bars) can switch between Direct and Fitted on every loop. The calibrated synthesis, gain trims and 48 kHz clock are unchanged. The [implementation decision](../adr/0011-pressure-loops.md) covers exact reuse and immediate knob control.

## Listening test

Choose 29 Accents, Auto A/B and Play. Switch oscillators with 1 and 2. Use Blind to hide the mapping. The voices keep the gain settings of the full 48-bar performance, so the level within a short phrase can differ. Press Auto A/B again to stay on one voice. Turn off 2 Bars to continue through the score.

Run `node loop-demo.mjs` from the built player directory to generate `dist/Pressure-Loops.zip`. Each gesture moves one control at 60 Hz with a half-cosine curve and a short hold at each end. The other controls stay at fixed positions. Each two-bar pass begins from a fresh articulation. The mono 24-bit, 48 kHz reels each contain 973,524 frames, about 20.28 seconds.

| Bars | A Direct at | B Fitted at | Movement | Fixed controls |
| --- | --- | --- | --- | --- |
| 17–18 | 0:00 | 0:03.38 | Cutoff 115 → 1,220 Hz | Resonance 88%, Env Mod 38%, Decay 270 ms, Accent 82% |
| 29–30 | 0:06.76 | 0:10.14 | Accent 32 → 100% | Cutoff 235 Hz, Resonance 94%, Env Mod 12%, Decay 190 ms |
| 37–38 | 0:13.52 | 0:16.90 | Resonance 20 → 99% | Cutoff 425 Hz, Env Mod 57%, Decay 210 ms, Accent 88% |

The script captures the alternating live engine offline. It compares every segment with an independent render of that take from the A/B ZIP worker code, using the same measured per-excerpt gain. All twelve 24-bit segments agreed byte for byte. FFmpeg EBU R128 measured −22.005 to −22.004 LUFS integrated with the highest true peak at −2.10 dBTP. No compressor or limiter is used. The tests use original ACID PAL synthesis only.

## Cost of unchanged repeats

Linux x86-64 shared guest, Rust 1.101.0, Node 24.22.3. Use `node loop-timing.mjs` in the built player directory. Run the same Wasm SIMD module with and without the two-bar buffer. Warm each with the first pass through bars 29–30. Alternate the order across four pairs. For each entry play twelve further passes, or 1,947,048 frames, switching between Direct and Fitted on each downbeat of the loop. Each pass through the benchmark uses 15,212 calls of up to 128 frames. Measure thread CPU around the unpaced loop. Time render and copy separately using elapsed wall time.

| Pair | Fresh CPU ms | Reuse CPU ms | Fresh median µs | Reuse median µs | Fresh p99 µs | Reuse p99 µs |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 2778.2 | 798.9 | 141.21 | 36.16 | 689.09 | 268.29 |
| 2 | 3284.5 | 955.8 | 141.38 | 36.17 | 1218.42 | 682.71 |
| 3 | 2984.9 | 918.7 | 148.20 | 36.01 | 815.05 | 691.07 |
| 4 | 2810.0 | 685.9 | 141.34 | 35.96 | 726.50 | 166.99 |

Median thread time fell from 2,897.4 to 858.8 ms, a **70.4% reduction** for unchanged repeats. The Wasm linear memory at initialisation grew from 3,080,192 to 17,432,576 bytes, an extra 13.69 MiB. Standalone native playback and the export worker keep their previous memory strategy. The first pass and an edited suffix require full synthesis. A change between checkpoints can require up to 127 extra frames of filter history on that call.

Across all four runs, 48 fresh and 12 reused calls exceeded the nominal 128-frame interval. Grouping adjacent calls in pairs gave nine and two groups over the 256-frame interval. In groups of four, zero fresh and one reused group exceeded the 512-frame interval. The worst single call with reuse was 7.81 ms, compared with 6.46 ms without it. These measurements include host scheduling delays and exclude the output device.

## Browser output

Run `CHROMIUM=/usr/bin/chromium python3 check_browser.py --loop-check` on Linux, or use a local Chromium executable. Playwright runs the actual Effect Knobs panel in a muted headless browser, with a tap on the worklet and outside requests blocked. Each pass opens a fresh context and an unchanged audio graph. The test supplies the latency hint and the option to bypass reuse before constructing the worklet. The panel alternates voices automatically. Sample browser playback counters on the first and thirteenth observed wraps. The meter polling interval limits the precision of the observation window. All passes used a 48 kHz context and 128-frame worklet blocks.

| Request in frames | Browser base in frames | Reuse | Observed s | Underruns | Lost ms |
| ---: | ---: | --- | ---: | ---: | ---: |
| 512 | 512 | Off | 40.592 | 4 | 42.7 |
| 512 | 512 | On | 40.565 | 3 | 32.1 |
| 256 | 481 | On | 40.605 | 5 | 50.1 |
| 256 | 481 | Off | 40.576 | 12 | 120.2 |

Each test confirmed the voice and number of reused samples against the musical cursor. These are single observations per condition on a shared host. All four runs missed deadlines. The count differences cannot establish a reliable reduction or a cause. The 256-frame hint produced a 481-frame base. A browser's reported base latency cannot verify a physical interface period.

## Native device periods

The streaming CLI runs a single oscillator through the bounded render-ahead queue. It has no loop reuse. The tests here select the new Fitted voice for both playback and the independent offline reference. Run each command separately from the ACID PAL package with JACK2 and the JACK development libraries installed.

```sh
tools/check-jack.sh --fitted 512
tools/check-jack.sh --fitted 256
```

Each command starts a private synchronous JACK2 1.9.22 dummy server at 48 kHz and monitors one complete 81.13-second Pressure performance. No physical output is used. The shared Linux guest has no real-time scheduling allowance. JACK ran in non-real-time mode and could not lock its memory. An xrun reported by both clients counts once.

| Delivered frames | Callbacks | Player / monitor xruns | Worst fill µs | Longest gap ms | Gaps over two periods | Longest refill ms | Differing frames |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 512 | 7,606 | 11 / 11 | 148.452 | 65.344 | 10 | 81.406 | 0 |
| 256 | 15,212 | 26 / 26 | 1,939.938 | 111.166 | 26 | 47.104 | 0 |

**Both runs failed the zero-xrun check.** The queue never starved and no timed fill exceeded its period. Long gaps between callbacks remain on this guest.

The 512 and 256 deadlines are 10.667 and 5.333 ms. A fill measures the time inside the Rust output closure. A gap includes time before the next callback begins. Refill time includes pre-emption on the separate producer thread. The monitor aligns the first audible sample and compares 3,894,085 frames against the offline reference within one f32 epsilon. A synchronous server can deliver every sample late. A matching capture cannot override a failed xrun test. The earlier [idle-server control](phase-1-filter.md#playback-at-512-and-256-frames) also recorded timer misses without a synth.

The Mac playback adapter passed cross-target type checking. A connected audio interface and Core Audio playback are unavailable here. On macOS, `python3 tools/check-coreaudio.py --fitted --passes 2 --report fitted-mac.json` plays the calibrated voice through the default output. It records the measured period range, misses, coverage, interruption and starvation. Start at low volume. Both scripts still select Direct when the option is omitted.

## Regression tests

- Release tests passed on Linux with the default build (34) and all features (48). Three tests requiring an external JACK server were excluded from the ordinary run. The monitored audio test ran separately as described above. The two MIDI tests were outside this playback check.
- The heap test exercised the worst permitted recovery distance, with no allocations or deallocations on the audio path. The sample comparisons included each knob, changes either side of a checkpoint, variable-length takes at the same bar, transport fades, loop exit beyond the buffer and scratch pattern editing.
- Formatting and Clippy with warnings denied passed on the native project and the Wasm player library. Offline Python tests passed for the device report (3) and the reference measurements (3). The nine Node tests included an automatic change inside a render block and an exact return to the same downbeat after two passes.
- Both SIMD and scalar builds agreed bit for bit with their respective 953def0 reference modules for all four 3,894,085-frame signals, a 1,947,042-frame performance with manual overrides, and 1,947,048 frames of two-bar looping with filter edits and a cue change. The SIMD full takes also agreed with the previous 24-bit native masters within two quantisation steps.
- Muted Chromium exercised automatic switching, blind reveal, knob edits, saved takes, matched export, import and scratch editing with no outside requests. The scalar fallback played after a simulated SIMD compile rejection. The layout was checked down to 320 pixels wide. The functional checks and the four timing trials above were separate runs.
