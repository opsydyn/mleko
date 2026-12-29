# Pressure Motion • Resonance and accents

## Listen

Set the volume low. Open **Pressure-Resonance.html** locally and press **Play**. Use **A Previous** for the Fitted voice from 06644ef and **B Revised** for the calibration in 711ca78. Both are ACID PAL synthesis. Switch voices during a note, or select **Blind** to randomize X and Y. The panel uses Effect Knobs. It plays the four matched masters in sync with an 8 ms crossfade when you switch. The display clock has no part in note timing.

The Saw and Square A/B WAVs each play A, then B, with the change at frame 649,014 (13.521125 seconds). The complete file lasts 27.04225 seconds. The individual WAVs have no crossfade. Try these points in either reel.

| Listen for | A Previous | B Revised |
| --- | ---: | ---: |
| Body of the darker opening notes at high resonance | 0.00 s | 13.52 s |
| The attack and tail of three consecutive accents | 4.23 s | 17.75 s |
| The same opening pattern with a brighter, shorter envelope | 6.76 s | 20.28 s |
| The slide into the last bar and the filter closing | 11.83 s | 25.35 s |

For manual control open **Pressure-Resonance-Live.html** and choose **Steps → Demo → B Fitted**. Turn one knob to take over that movement. In the live editor and the Direct-vs-Revised folder, A is the unchanged Direct voice. Use the main matched comparison to judge the calibration change.

## Matching and timing

All eight bars run at 142 BPM in the order A E B C A B F C. The same 3,503 movements cover cutoff, resonance, envelope modulation, decay and accent. The previous and revised exports have byte-identical score, motion and Direct WAVs for each oscillator. The A masters match the Fitted files in the previous Pressure Motion release byte for byte. The B masters agree with native synthesis to within 1.12 counts at 24 bits after fitting a single gain. Recording, replay and export agree for every path in the [Motion test](phase-1-motion.md). All passes are mono 24-bit PCM at 48 kHz.

We matched each full pass with one constant gain. No added compression, limiting, or gain changes between notes. The exporter targets −22 LUFS. An independent FFmpeg EBU R128 scan of the four final WAVs gave the following results.

| Master | Integrated LUFS | Sample peak dBFS | True peak dBTP |
| --- | ---: | ---: | ---: |
| Saw A | −22.005 | −3.30 | −3.30 |
| Saw B | −22.005 | −3.15 | −3.11 |
| Square A | −22.005 | −4.39 | −4.38 |
| Square B | −22.005 | −4.22 | −4.22 |

## What changed in B

The previous model lost too much body as resonance rose at low cutoff. B changes the low-frequency return, resonant feedback and peak position. It gives the amplifier a more distinct accent attack and a lighter tail. The separate filter accent sweep now rises earlier on the accent knob and flattens near maximum. The [voicing decision](../adr/0015-resonance-and-accents.md) preserves the glide, envelope timing, fourfold oversampling and sequencer clock.

We compared six candidates on 320 isolated notes from [Din Sync’s TB-303](https://dinsync.blogspot.com/2010/02/tb-303-reference-recordings-for-x0xb0x.html), then checked the chosen settings on 80 reserved notes from that same session. These settings were used to evaluate the first fit too. Smaller mean absolute errors are closer to this instrument.

| Reserved measurement | Previous | Revised |
| --- | ---: | ---: |
| Level change with resonance | 0.711 dB | 0.342 dB |
| Change in spectral bands with resonance | 0.813 dB | 0.605 dB |
| Accent lift | 0.396 dB | 0.283 dB |
| Spectrum of accented notes | 1.094 dB | 0.947 dB |
| Overall normalized spectral bands | 0.899 dB | 0.750 dB |

The darkest settings benefited most. Some more open settings got worse, including the resonance level error for group E (0.357 to 0.438 dB). The archive covers one low pitch on one unit. Closely spaced accents, slide behavior and variation between instruments still need separate listening tests. See the [method and full results](../research/dinsync.md#second-calibration-for-pressure-motion). No hardware audio is embedded or redistributed.

## Native output at 48 kHz

**The strict xrun test still fails at both periods in this environment.** A period of 512 frames gives 10.67 ms per callback. At 256 frames the budget is 5.33 ms. For a finite performance that fits within 32 MiB of mono PCM, a request of 512 frames or less now [prepares the entire pass](../adr/0014-small-periods.md) before starting the stream. Preparation for this performance cost 478–651 ms. The callback copies audio, and a cancellation fades at the read position. There are zero producer refills during playback. Use `--stream` for a quicker start.

We played the revised Fitted saw with all five movements through a private synchronous JACK2 1.9.22 dummy driver on shared Linux. Each pass used 1,268 callbacks at 512 frames or 2,536 at 256. The monitor captured all 649,014 frames correctly every time. Both clients reported the same xruns. No fill exceeded its period and no queue ran dry. Synchronous capture can preserve the signal through a late cycle.

| Frames | Pass | Xruns | Gaps over two periods | Longest gap ms | Longest fill ms | Preparation ms |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 512 | 1 | 3 | 2 | 46.440 | 0.997 | 608 |
| 512 | 2 | 2 | 0 | 20.886 | 0.322 | 651 |
| 512 | 3 | 2 | 2 | 34.231 | 0.191 | 523 |
| 256 | 1 | 6 | 3 | 35.873 | 1.554 | 495 |
| 256 | 2 | 0 | 0 | 8.287 | 0.364 | 478 |
| 256 | 3 | 6 | 5 | 24.559 | 0.148 | 536 |

Additional trials with the previous voice gave 1 and 0 xruns at 512, then 6 and 9 at 256 while streaming. With full preparation they gave 1 and 4, then 4 and 3. Pinning the prepared run to one virtual CPU gave 4 and 0, then 2 and 3. These short trials under varying load show no reliable reduction in server xruns. Affinity is unchanged.

JACK used normal scheduling. The real-time priority limit was zero. JACK could not lock memory. There is no physical sound device in the guest. A fresh 85-second run of the same 512-frame server with no clients logged three xruns. These observations point to scheduling outside the fill routine as one source of deadline misses. There is no per-event attribution. Physical output and Core Audio remain unverified.

## Browser output at 48 kHz

Muted Chromium played B Saw in a visible headless tab with external requests blocked. The listening copy uses four native Web Audio buffer sources. We recorded the difference in browser underrun counters between scheduling the first source and its end event in a fresh context for each pass. The separate live output checker runs the actual Wasm synth with a 128-frame AudioWorklet and checks the rendered frame count. No offline speed figures are counted as output results.

| Path | Requested frames | Base latency in frames | Reported underruns per pass | Missed audio |
| --- | ---: | ---: | --- | ---: |
| Matched player | 512 | 512 | 0, 0, 0 | 0 ms |
| Matched player | 256 | 481 | 0, 0, 0 | 0 ms |
| Live output check | 512 | 512 | 1 | 10.7 ms |
| Live output check | 256 | 481 | 3 | 30.0 ms |

The browser chose a base latency of 481 frames for a 256-frame hint. The actual hardware period cannot be inferred from this metric. The live worklet rendered all 649,014 frames in each pass. The clean listening runs cover the measured environment and duration only. Playback load and scheduling vary between runs.

## Reproduce

Use the [build guide](../../player/README.md#build-from-the-acid-pal-worktree). From the Rust package directory, the following commands build the live tools, replay the original movements, compare A to B and check the result. For the previous input use the supplied archive in Source or the previous 06644ef Motion export.

```sh
cargo build --release --locked
cd player
npm run build
npm test
node motion-demo.mjs
node motion-ab.mjs /path/to/Pressure-Motion-previous.zip
python3 check_audition.py
python3 check_audition.py --measure 512
python3 check_audition.py --measure 256
python3 check_browser.py --motion-output
cd ..
python3 tools/verify_bank.py player/dist/Pressure-Motion.zip
```

The browser checks require Playwright for Python and Chromium. **Pressure-Resonance-Check.html → Run Both → Save JSON** also measures the live synth on a local device without installing test tools. Keep the page visible and stop other playback.

For native tests use the score and motion together from Direct-vs-Revised/Saw in the release. On Linux the private dummy server checks captures, both clients and the server log. Any xrun fails the test. Prefix a playback command with `ACID_TEST_STREAM=1` to force streaming. On a host with real-time scheduling support, `ACID_JACK_RT=1` requests it and rejects a silent fallback.

```sh
export ACID_TEST_SCORE=/path/to/Direct-vs-Revised/Saw/Pressure.line.json
export ACID_TEST_MOTION=/path/to/Direct-vs-Revised/Saw/Pressure.motion.json
tools/check-jack.sh --fitted 512 3
tools/check-jack.sh --fitted 256 3
tools/check-jack.sh 512 idle
```

On macOS lower the output volume first. The Core Audio code passed an Apple Silicon cross-target check. This command records three passes at each requested period on the actual device.

```sh
python3 tools/check-coreaudio.py --fitted --score /path/to/Direct-vs-Revised/Saw/Pressure.line.json \
  --motion /path/to/Direct-vs-Revised/Saw/Pressure.motion.json --passes 3 --report motion-mac.json
```
