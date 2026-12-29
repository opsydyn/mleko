# Pressure Evolution • ACID PAL Phase 1

## Listen blind

Start at low volume. Download **Pressure-Evolution.html** and open it in a current browser. Press **Play**. Switch **X** and **Y** during a note. **1** and **2** select saw and square. The order stays fixed for that trial across both oscillators. Pick a favorite before pressing **Reveal**. The selected signal continues on the same beat. **Blind** draws a fresh assignment. This is a listening aid, with no formal ABX scoring.

For a 20-second comparison use **Pressure-Evolution-Quick-Blind.wav**. Each two-bar phrase plays twice in the same order as the full reels. The first pair starts at 0:00.00 with saw accents, the second at 0:06.67 with saw slides and the third at 0:13.33 with the bright square. Each change is 3.33 seconds apart. These excerpts retain their full-master gains with a 3 ms fade at each cut.

Each full blind WAV plays one full minute followed immediately by the other. Use the first and second minute columns below for either reel. Both WAVs share the same hidden order, chosen independently of the player. Open **Reveal.txt** only after listening to the WAVs. The four signals come entirely from ACID PAL.

| Start | First minute | Second minute | Listen for |
| --- | ---: | ---: | --- |
| 01 Dark | 0:00.00 | 1:00.00 | A low D line, a leap to the octave and the weight of the return |
| 09 Accents | 0:13.33 | 1:13.33 | A single hit, a pair, then three successive hits as resonance rises |
| 17 Slides | 0:26.67 | 1:26.67 | The falling octave and changes in emphasis under a held gate |
| 21 Peak | 0:33.33 | 1:33.33 | Rising cutoff and long slide chains, brightest from bar 25 |
| 29 Return | 0:46.67 | 1:46.67 | The quieter, repetitive figure and its last accented turn |

For the new voice under your own fingers, open **Pressure-Evolution-Live.html**. Pick the oscillator and request **512** or **256** before pressing Play. Drag a knob to take it over. **HOLD** returns that knob to the score. **RESET** releases all five. Cutoff, resonance, envelope modulation and accent follow downbeat targets. Decay starts at 244 ms. The five controls share 5 ms transitions.

## Recording and matching

The score develops the original Pressure line into 36 bars at 144 BPM with 52% swing. It has 140 slide destinations and 167 accent flags, with 31 accented destinations. Both voices use the same sample clock and events. Each mono 24-bit master has 2,880,000 frames at 48 kHz. Each full reel has 5,760,000 frames. The old voice is the previous Fitted calibration at 662aa43. Both untrimmed Fitted renders matched that binary byte for byte.

One constant gain per full minute preserves local dynamics. There is no added compression, limiter, effect or beat correction. FFmpeg ebur128 measured all four masters. The table is grouped by voice and gives no information about which comes first. Each blind change in the player crossfades over 8 ms. Full WAV reels change at frame 2,880,000 without overlap.

| Voice | Gain dB | Measured LUFS | True peak dBTP |
| --- | ---: | ---: | ---: |
| Saw Fitted | −2.216 | −22.000 | −3.06 |
| Saw Evolution | −2.387 | −21.999 | −3.17 |
| Square Fitted | −3.173 | −22.000 | −4.19 |
| Square Evolution | −3.364 | −22.000 | −4.31 |

Muted Chromium decoded all four embedded masters exactly. The single-voice Wasm signal after the same fixed gain agreed with the Evolution WAVs to within 1.48 saw and 1.68 square counts on the 24-bit scale. The live synth and WAV exporter have different rounding points. Manual knob overrides change the level.

## Accents and slides

In Evolution the charge left by the resonance-dependent accent sweep also feeds the amplifier. Its direct attack and tail have been rebalanced. At maximum resonance with three consecutive accents at 144 BPM, the smoothed sweep tap peaked at 0.124, 0.163 and 0.172 in normalized model units. It still read 0.090 after 20 ms of sliding into an unaccented note. These are model readings. The source recordings have no such sequence. See the [circuit decision](../adr/0016-evolution.md) and [reference analysis](../research/dinsync.md).

The [Din Sync TB-303 reference](https://dinsync.blogspot.com/2010/02/tb-303-reference-recordings-for-x0xb0x.html) contains isolated low-C notes at approximate dial positions from one instrument. The 80 reserved settings come from the same session and were used to check the previous calibration. We used the other 320 notes to compare candidates. Smaller mean absolute errors are closer to these recordings.

| Measurement | Fitted | Evolution |
| --- | ---: | ---: |
| Accent lift on 320 development notes | 0.314 dB | 0.300 dB |
| Accent lift on 80 reserved notes | 0.283 dB | 0.252 dB |
| Accented spectral bands on reserved notes | 0.947 dB | 0.938 dB |
| Resonance level change on reserved notes | 0.342 dB | 0.342 dB |
| Accent lift, all settings | 0.308 dB | 0.291 dB |
| Overall normalized spectral bands, all settings | 0.681 dB | 0.682 dB |

The improvement is specific to the level of accented notes. Overall spectral error increased slightly. Repeated accents and glide sound have no hardware ground truth in this archive. No reference recording is embedded in ACID PAL.

Both versions use a continuous gate and a 22 ms pitch-voltage time constant. The new oscillator integrates frequency over four substeps during slides. For an upward octave from MIDI 38 at 48 kHz, the absolute phase error after 60 ms fell from 0.000697 to 0.000000074 cycles relative to numerical integration of the same analog model. This is a small numerical correction. It preserves the onset times and avoids retriggering the envelopes.

## Timing and xruns

**The zero-xrun target remains open.** The test machine is a shared Linux guest with no physical audio interface and a real-time priority limit of zero. All tests ran at 48 kHz. The two live paths process audio differently, so their underrun counts are reported separately.

### Native playback

The private JACK2 1.9.22 synchronous dummy server ran a complete minute of Evolution saw at each requested period. The native transport prepared each 11 MiB mono performance before connecting the stream. The driver delivered exactly the requested callback size. In both runs the queue had zero refills and no starvation. No measured fill exceeded the callback budget. Each monitor recording agreed with the native offline reference across all 2,880,000 frames.

| Period | Calls | Budget | Longest fill | Longest callback gap | Gaps over two periods | Xruns |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 512 | 5,625 | 10.67 ms | 3.081 ms | 74.634 ms | 3 | 6 |
| 256 | 11,250 | 5.33 ms | 1.285 ms | 48.987 ms | 5 | 4 |

The playback and monitor clients agreed. Synchronous capture can preserve the samples through late server cycles. JACK could not lock memory. A [previous server-only control](phase-1-resonance.md) recorded three xruns in 85 seconds at 512 frames with no clients. The gaps show that callback scheduling contributes to the problem. The specific cause of each xrun is unknown. Preparing the audio took 2.40 seconds at 512 frames and 2.10 seconds at 256 frames. This is a startup cost. The native playback CLI also supports `--stream` to shorten startup. Physical output on a real-time host is still unverified.

### Browser playback

The [single-voice worklet](../adr/0017-single-voice.md) keeps one oscillator, one fourfold oversampled ladder and one amplifier. It reuses a preallocated block. The five-minute stress run used 180 bars with continuous envelopes across the five repeats. Each control received a new value roughly every 40 ms. We read Chromium's playback statistics around each complete pass in a visible, muted headless tab with external requests blocked. The browser chose its own base latency. A request of 256 does not establish that a device ran at that period.

| Path | Requested frames | Base frames | Duration | Underruns | Missed audio |
| --- | ---: | ---: | ---: | ---: | ---: |
| Live, 37,540 control updates | 512 | 512 | 300 s | 16 | 170.6 ms |
| Live, 7,510 control updates | 256 | 481 | 60 s | 0 | 0.0 ms |
| Live during builds, 15,610 control updates | 256 | 481 | 120 s | 50 | 501.0 ms |
| Matched player | 512 | 512 | 60 s | 0 | 0.0 ms |

We repeated the 256-frame request for two minutes while building and testing the release. This was an intentional load test. The 60-second live run at that setting had no concurrent build. A single clean run does not establish sustained reliability.

The 512-frame worklet test completed 14,400,000 frames with 128-frame render calls and accepted every posted control change. The host reported playback misses even though the sample clock reached its destination. The matched player decodes four 24-bit masters before opening audio and uses browser buffer sources. Its test switches voices and oscillators while playing.

### Offline cost

We ran three 60-second passes of each Wasm path in alternating order in Node 24.22.3 on x86-64, without a device or playback pacing. Both used the Evolution score, 22,500 blocks of 128 frames per pass and the same five moving controls. The editor used the paired Direct and Fitted voices with SIMD, selecting Fitted saw for output. The live page used the scalar Evolution saw. This measures the cost of these two configurations, including their different voicings.

| Wasm path | Thread CPU per pass in seconds | Median block | Median of per-pass 99th percentiles |
| --- | ---: | ---: | ---: |
| Four-path editor | 4.798, 4.246, 3.973 | 0.1432 ms | 0.9188 ms |
| Evolution live | 2.069, 2.006, 1.812 | 0.0738 ms | 0.3606 ms |

Median thread CPU fell 52.8%. The slowest single live block in these offline trials took 4.86 ms of wall time, longer than a 128-frame quantum at 48 kHz. These timings describe computation and host delays. Only output counters measure observed underruns.

A separate V8 sampling profile of the single voice attributed at least 3,924 of 6,221 samples (63%) to the nonlinear ladder. Both the oversampling factor and the two solver iterations are intact. The allocation test measures the Rust render and override calls, excluding setup, control-port messaging and the rest of the browser.

## Repeat the measurements

Start in the Rust package directory. See the [build guide](../../player/README.md#pressure-evolution) for Node, Rust, FFmpeg, Chromium and Python setup. Use a new folder for generated audio. By default the script makes a fresh random assignment. To reproduce the exported order, read Reveal.txt and pass the first voice with `--first`.

```sh
cargo build --release --locked
cargo test --release --locked --all-features
cargo test --release --locked evolution -- --nocapture
python3 tools/evolution.py player/dist/evolution
python3 tools/evolution_cues.py player/dist/evolution
cd player
npm run build
npm test
node evolution.mjs
python3 check_evolution.py --full
python3 stress_solo.py --frames 512 --loops 5
python3 stress_solo.py --frames 256 --loops 1
node solo-timing.mjs
node solo-timing.mjs --profile
cd ..
```

For private JACK2 dummy output, run each period separately on Linux. These checks fail on any reported xrun, including server startup. Use `ACID_JACK_RT=1` on a host with real-time scheduling enabled. The test rejects a denied real-time request.

```sh
export ACID_TEST_SCORE=compositions/ap-001/pressure-evolution.json
tools/check-jack.sh --evolution 512 1
tools/check-jack.sh --evolution 256 1
```

The Apple Silicon adapter passed a cross-target build check. The following test requires macOS and a physical output. Set volume low. It records counts, observed callback sizes, timing and failures for both requested periods.

```sh
python3 tools/check-coreaudio.py --evolution --score compositions/ap-001/pressure-evolution.json \
  --passes 3 --report evolution-mac.json
```
