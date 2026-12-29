# Pressure Steps · Pattern memory and live switching

## Listen

Start at low volume. On a fresh page choose **29 Accents → Steps → Run**. The order is **A A B C A B D C** at 142 BPM, with 52% swing. A–D are the original Pressure patterns from bars 17, 29, 33 and 38. The bar 29 patch stays at 192 Hz, 94% resonance, 11% Env Mod, 210 ms decay and 100% Accent. The notes are dry. The exported pair stays at one setting so you can hear the effect of spacing between hits.

Each 27.04-second comparison plays Direct, then Fitted. Each voice gets 649,014 frames. The second half starts at 13.52 seconds. Listen for these moments in either oscillator.

| Direct | Fitted | What changes |
| ---: | ---: | --- |
| 0.00 s | 13.52 s | Two passes of A, including the two-note accent groups |
| 3.38 s | 16.90 s | B leaves space, then plays a pair and a group of three accents |
| 6.76 s | 20.28 s | An accented slide at the end of C leads back into A |
| 11.83 s | 25.35 s | The last step of D slides down an octave into the first step of C |

The live player uses the original full-performance trims. Each export gets a fixed gain for the entire take. An independent FFmpeg EBU R128 check measured all four final WAVs at −22.0 LUFS. There is no per-note level correction.

| Voice | Gain after live trim | Sample peak | Maximum native difference in 24-bit steps |
| --- | ---: | ---: | ---: |
| Saw Direct | +0.109 dB | −4.238 dBFS | 1.095 |
| Saw Fitted | −1.294 dB | −4.191 dBFS | 1.095 |
| Square Direct | +0.128 dB | −6.395 dBFS | 1.014 |
| Square Fitted | −1.430 dB | −5.446 dBFS | 0.962 |

Run these commands from the package root after [building the player](../../player/README.md#build-from-the-acid-pal-worktree). The last check uses NumPy and Python 3.12 or later. It reads the exported score, invokes the native CLI separately for each voice, and fits one gain to each complete waveform before measuring the largest absolute difference. There is no realignment.

```sh
cargo build --release --locked
(cd player && node bank-demo.mjs)
python3 tools/verify_bank.py player/dist/Pressure-Bank.zip
```

See the [slide and repeated-accent measurements](../research/303-probe.md#fitted-repeated-accents-and-slides). The model passed the circuit timing and qualitative sweep checks. Single-note hardware data cannot tell us the correct amount of charge left after three quick accents. This update preserves the existing Direct and Fitted voicings.

## Timing and playback

The [Rust scheduler](../adr/0012-pattern-bank.md) passed 1,024 consecutive wraps at the original absolute tick positions, including starts at the last score bar. The final queued order wins. Tests cover a gate decision on each side of the last note-off, a slide across ties, overwriting the sounding slot, repeated patterns, a return to the score and dispatch within a 128-frame block. The allocation test found zero allocations or deallocations on the measured rendering paths.

The browser test plays the factory chain in a visible, muted headless Chromium tab. Use `CHROMIUM=/usr/bin/chromium python3 check_browser.py --bank-check` in the player directory, adding `--frames-256` for the smaller request. Begin sampling the playback counter at the second bar. Stop after three further passes through the order. Observe each position, the voice, lack of cached frames, quantum size and analyser output. The tab continues normal meter updates during the test. Elapsed times include polling uncertainty. The following individual observations are from a shared Linux guest, before the final guard against copying over an audible pad. No copies occur during this test.

| Requested frames | Browser base frames | Measured s | Underruns | Lost ms |
| ---: | ---: | ---: | ---: | ---: |
| 512 | 512 | 40.640 | 0 | 0.0 |
| 256 | 481 | 40.605 | 0 | 0.0 |
| 512 | 512 | 40.597 | 17 | 181.3 |

All three used 48 kHz and 128-frame worklet calls. The separate `--fitted --control` run used a constant source through a copy-only worklet at a 512-frame base. It reported 4 underruns and 42.7 ms lost in 81.152 seconds. This demonstrates missed deadlines on this host even without synthesis. It does not identify the cause of each miss. The interactive tests also showed underruns. **Reliable xrun-free playback remains unverified**, and a 256-frame request here did not produce a 256-frame base. Offline audio is independent of the device clock.

## Native checks

The macOS adapter and player passed a cross-target Rust check for Apple Silicon. This Linux environment had no Core Audio device. For a physical check, extract the comparison archive, set a low output level and run the following from the source package on macOS. Replace the example path with the extracted score's path.

```sh
python3 tools/check-coreaudio.py --fitted --score /path/to/Saw/Pressure.line.json --loops 6 --passes 2 --report pressure-bank-mac.json
```

Each pass plays 48 consecutive bars. The checker uses the native validator's played length, tempo and the actual device rate. At 48 kHz the expected counts are 7,606 callbacks at 512 frames and 15,212 at 256. Requested and delivered frames must agree. The report also checks budget overruns, missing periods, driver notifications, interruptions, scheduling denial and queue starvation. The script refuses to overwrite a report. Five offline report tests passed, including 44.1, 48 and 96 kHz cases.

## Regression coverage

- 36 native default release tests and 52 all-feature release tests passed. Three external JACK integration tests were excluded. Earlier [native device measurements](phase-1-loops.md#native-device-periods) remain the latest JACK evidence. Native and Wasm Clippy passed with warnings denied.
- The player passed 13 Node tests. A live four-bar sequence including cross-bar glides and accents agreed exactly across all four signals with its finite score through the start of the final 5 ms fade. The exported browser test with a custom four-bar square sequence also matched native output within one 24-bit step after gain alignment.
- The full Pressure score, the automated take with overrides and the repeated two-bar test with edits agreed bit for bit with the pre-bank 015f2cb SIMD and scalar builds. The four full-length signals matched the earlier native WAVs within two 24-bit steps. The original two-bar listening reels also passed sample comparisons.
- Chromium exercised the Effect Knobs panel, bank recall after reload, session-only storage, invalid files, import confirmation, copy, live switching, chain repeats, native score export and A/B download. Other runs covered the scalar fallback, transport, auto A/B, blind reveal, knob recording, old take import and scratch editing. The tests block outside requests and include 320-pixel layouts.
