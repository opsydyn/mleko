# Pressure playback measurements

## What changed

The comparison player now processes saw and square in parallel. The native CLI still plays a single oscillator. These tests used Linux x86-64 in a shared guest, Rust 1.101.0, Node 24.22.3 and a muted headless Chromium instance. The machine has no physical audio interface.

## Repeatability

Retain the Wasm module from revision 6de7c25 as a reference. Run these commands in the built player directory, using its actual path.

```sh
node compare-engine.mjs /path/to/previous/acid_pal.wasm
node compare-engine.mjs /path/to/previous/acid_pal.wasm dist/scalar.wasm
node timing.mjs /path/to/previous/acid_pal.wasm
node demo.mjs
node verify.mjs
```

- Both the SIMD and fallback modules agreed with the older module bit for bit. Each comparison covered two complete 3,894,085-frame passes with four simultaneous outputs each. A separate 1,947,042-frame mono replay changed oscillators, banks, A/B and live controls mid-phrase. Both the audio and score position matched.
- The Direct and Sweep WAVs, 6,424 control moves and loudness JSON matched the previously delivered demo byte for byte. The native 48 kHz Pressure WAV matched its pre-change CLI render byte for byte.
- The existing Filter bank still agreed with the 24-bit reference renders within 1.75 quantisation steps. The native stress test also compared the paired ladder against two independent f64 histories for 100,000 frames with alternating extreme cutoff and resonance values.

## Render time

Use `node timing.mjs` with the reference argument. Alternate execution order over four runs per build. Each pass renders the whole original 81.13-second score in 30,423 calls with 128 frames at 48 kHz. The last call is padded by the transport. Change oscillator and A/B every 375 calls and cutoff every 16 calls. Read thread CPU time around the render loop, including control calls. Measure elapsed wall time around each render and PCM copy separately. Unpaced measurements include scheduling delays but exclude device output.

| Pass | Earlier thread ms | Paired thread ms | Earlier median µs | Paired median µs | Earlier p99 µs | Paired p99 µs |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 7951 | 4609 | 232.2 | 137.1 | 576.0 | 327.9 |
| 2 | 8257 | 5158 | 232.5 | 137.3 | 714.4 | 610.3 |
| 3 | 7987 | 4648 | 232.3 | 137.1 | 648.1 | 333.7 |
| 4 | 7727 | 4527 | 232.1 | 137.1 | 541.4 | 280.5 |

Median thread time across passes decreased from 7,969.4 to 4,628.6 ms, a **41.9% reduction**. The median of the four block p99s moved from 612.1 µs to 330.8 µs. The slowest individual blocks took 68.88 ms and 25.58 ms respectively. The new build still has occasional long stalls on this host.

| Adjacent render calls grouped | Nominal interval ms | Earlier groups above interval | Paired groups above interval |
| --- | ---: | ---: | ---: |
| 1 × 128 frames | 2.667 | 67 | 35 |
| 2 × 128 frames | 5.333 | 15 | 9 |
| 4 × 128 frames | 10.667 | 5 | 2 |

These are sums of adjacent call durations over four passes, evaluated before sorting. They measure available processing headroom. A device can miss a deadline before a fast call even starts. Only the playback runs below report underrun events.

## Low-frequency response

Run `cargo test --locked --release --lib bass_response -- --nocapture` from the package root. Set the core crossing to 2,500 Hz, feed a 0.000001 impulse to the 4× coupled ladder, set amplifier and return gains to cancel and measure two seconds at the final 48 kHz output. This includes the output FIR and DC blocker. Compare the magnitude at each frequency with 128 Hz **at the same resonance**.

| Resonance | 32 Hz dB | 64 Hz dB | 256 Hz dB |
| ---: | ---: | ---: | ---: |
| 0% | −8.7977 | −2.8185 | −0.5756 |
| 10% | −2.8810 | −0.5596 | +0.0368 |
| 50% | −0.0844 | −0.0850 | +0.1147 |
| 100% | −0.2956 | −0.1266 | +0.0990 |

The continuous approximation in [ADR 0006](../adr/0006-filter.md), multiplied by the output high-pass s/(s + 2π × 25), predicts these ratios within 0.002 dB. This checks the numerical implementation. A flatter ratio at higher resonance can coincide with less absolute bass, because feedback also attenuates 128 Hz.

[Robin Whittle’s manual](https://www.firstpr.com.au/rwi/dfish/Devil-Fish-Manual.pdf), p. 6, reports a 5 dB loss at 32 Hz on a stock TB-303. It does not give the same set of filter positions and reference frequency for that observation. The results show why a single compensating gain is poorly constrained. The voice and trims remain unchanged. There is no stock hardware calibration claim.

## Browser output

Run `python3 check_browser.py --demo --take --edit --performance` and separately `python3 check_browser.py --output-check` inside `player/`. Playwright supplied the file at an intercepted secure origin and blocked outside requests. Chromium ran muted. A tap on the worklet output checked for signal. Browser counters were sampled before and after each performance.

The 81.13-second score with eight live changes reported **3 underruns totalling 32 ms**. The request and browser base latency were both 512 frames. The [previous player](phase-1-takes.md#browser-scheduling) also recorded three on its final run, 25 on another run and six on a copy-only control. The lower CPU cost did not establish a reduction in missed output events.

The separate output check plays the same 1,947,042-frame B Sweep saw performance in each new context. The second run used the final wording for a mismatched base latency. Each pass completed in a visible tab. All four reported 32 ms output latency at 48 kHz.

| Run | Requested frames | Browser base in frames | Worklet frames | Underruns | Lost ms |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 512 | 512 | 128 | 7 | 74.7 |
| 1 | 256 | 481 | 128 | 0 | 0 |
| 2 | 512 | 512 | 128 | 6 | 63.9 |
| 2 | 256 | 481 | 128 | 14 | 140.3 |

The browser treats the requested value as a latency hint. The single clean pass at a 481-frame base cannot validate a 256-frame period. The player and output check use the same synthesizer and audio worklet. The check reports unavailable counters as N/A and saves them as JSON null. It excludes cancelled passes and retains completed passes with underruns.

## Native output

Run `tools/check-jack.sh 512` and `tools/check-jack.sh 256` separately from the package root. Each run uses a fresh synchronous dummy server, a native single-oscillator player and a monitor for all 3,894,085 frames. This environment lacks physical audio devices and real-time scheduling privileges. The periods are 10.667 and 5.333 ms at 48 kHz.

| Min–max frames | Callbacks | Xruns | Gaps above two periods | Longest gap ms | Worst fill µs | Longest producer refill ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 512–512 | 7,606 | 6 | 5 | 82.896 | 864.809 | 15.422 |
| 256–256 | 15,212 | 19 | 17 | 76.855 | 2,522.718 | 46.218 |

Both tests **failed the zero-xrun assertion**. The client and monitor agreed on the counts and JACK logged timer misses. Neither run starved the queue or exceeded a fill budget. The monitor found zero samples differing from the direct render by more than one f32 epsilon in either run. A synchronous graph can preserve a sequence while delivering it late. Fill time excludes the wait before the callback starts. The [earlier control runs](phase-1-takes.md#native-scheduling) also found occasional long gaps. These data do not establish the cause of every missed deadline.

The Mac adapter passed cross-target type checking for aarch64-apple-darwin. Two offline tests covered report validation and JSON output on failed passes. On macOS, `python3 tools/check-coreaudio.py --passes 2 --report pressure-mac.json` records the stream statistics from two full performances per setting. Start at low volume. Actual Core Audio playback and physical loopback remain unverified.

## Regression checks

- Rust release tests passed for the default build (30) and all features (41). Three external JACK tests were excluded from the ordinary suite. The monitored audio test ran separately as described above. The other two exercise MIDI loopback.
- Formatting and Clippy passed with warnings denied on all native targets and features and on the Wasm player library. All seven Node tests passed.
- Chromium exercised all five knobs, demo playback, blind switching, recording, replay, patch storage, A/B export, take import, live step editing and transport. The scalar fallback also played after a simulated SIMD rejection. The output check covered cancellation, both complete passes, JSON download and widths down to 320 px.
- With networking offline, both files produced signal at an intercepted secure origin in Chromium 156. Hiding the browser playback counters made the diagnostic display N/A. This managed browser blocks direct file navigation by policy. The [listening guide](../../player/README.md) includes a local server command for that case.
