# Phase 1 listening and scheduling checks

Pressure at 142 BPM, 48 kHz. The [player](../../player/README.md) and [decision record](../adr/0008-sweep-and-takes.md) describe the two comparison banks. This Linux x86-64 guest provides a virtual JACK server and muted Chromium. It has no physical audio device, no real-time priority allowance and no matched stock TB-303 recording.

## Listening pair

`node demo.mjs` generates the 24-bar performance heard on **Demo**. It uses the actual score downbeats from the Wasm module, a 60 Hz control sampling grid and 6,424 target changes after rounding and dropping repeats. Both mono 24-bit files have 1,947,042 samples, starting at bar 17 and ending just before bar 41. The browser applies a single per-file gain in the export worker.

| Saw oscillator | Export input LUFS | Gain dB | Independent FFmpeg LUFS | FFmpeg true peak, linear |
| --- | ---: | ---: | ---: | ---: |
| A Direct | −21.759 | −0.241 | −22.005 | 0.663 |
| B Sweep | −21.724 | −0.276 | −22.005 | 0.659 |

To check a WAV independently, read the last integrated loudness and true peak in the metadata output.

```sh
ffmpeg -nostdin -v error -i Pressure-B-Sweep-Saw.wav \
  -af 'ebur128=metadata=1:peak=true,ametadata=mode=print:file=-' -f null - \
  | grep -E 'lavfi.r128.(I=|true_peak=)' | tail -2
```

At bar 29 the three consecutive accents begin on steps 9, 10 and 11. Relative to A, the exported B has the following energy differences in 960-sample windows starting at the swung trigger plus the indicated offset. Compute ten times log base ten of the ratio of sums of squares. The RMS of B minus A over the whole excerpt is 31.45 dB below the RMS of A.

| Step | 0–20 ms | 40–60 ms | 80–100 ms |
| --- | ---: | ---: | ---: |
| 9 | −0.062 dB | +0.152 dB | +1.746 dB |
| 10 | +0.110 dB | +0.244 dB | +2.077 dB |
| 11 | +0.121 dB | +0.274 dB | +2.071 dB |

The later portion of each note changes more than the attack. The [straight hardware probe](../research/303-probe.md) controls for different settings and swing. Neither experiment establishes the ratio of currents in a real TB-303.

## Original full score

The uninterrupted 3,894,085-frame Accent pass with automatic controls measured −22.005 and −22.000 LUFS for saw A and B, and −22.000 for both square paths. FFmpeg's true peaks in linear units were 0.676, 0.676, 0.526 and 0.524. The B trims are −0.831 dB for saw and −2.156 dB for square. A uses the preceding filter revision's B trims. The highest absolute differences against the existing Filter bank's four matched mono WAVs were 1.5, 1.5, 1.5 and 1.75 quantisation steps at 24 bits in saw A, saw B, square A and square B order. Reproduction instructions are in the [previous comparison](phase-1-filter.md).

## Native scheduling

**The zero-xrun target is open at both 512 and 256 frames.** The deadlines are 10.667 and 5.333 ms. These were separate real-time-length runs of the full 81.13-second score on a private synchronous JACK2 dummy server in non-real-time mode. Each entry counts the same xrun reported to both client and monitor once. A server can also report misses outside the client lifetime.

| Configuration | Frames | Xruns | Longest callback gap ms | Worst fill µs | Longest producer refill ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Earlier player build 4051659 | 512 | 14 | 80.007 | 509.208 | unmeasured |
| Earlier player build 4051659 | 256 | 33 | 112.084 | 4570.987 | unmeasured |
| Trial with 10 ms producer sleep | 512 | 19 | 79.882 | 658.967 | 72.044 |
| Trial with 10 ms producer sleep | 256 | 36 | 99.656 | 658.518 | 46.763 |
| Original 2 ms sleep, vCPU 3 | 512 | 4 | 58.715 | 2023.524 | 19.618 |
| Original 2 ms sleep, vCPU 3 | 256 | 14 | 75.651 | 266.293 | 19.255 |
| vCPU 3 repeat 1 | 512 | 11 | 94.555 | 89.617 | 46.221 |
| vCPU 3 repeat 2 | 512 | 12 | 78.160 | 117.495 | 14.302 |

The player received 7,606 callbacks at 512 or 15,212 at 256. In all eight trials the queue never emptied, the timed fill stayed within its budget and every captured sample matched direct rendering. Each monitor test still failed its xrun assertion. The synchronous graph can deliver the right sequence late. A 10 ms sleep reduced wakeups without demonstrating improved reliability, so the implementation retains 2 ms. CPU affinity was a test condition only. These data cannot establish a specific cause or a stable improvement from affinity.

The stream now prints minimum and maximum delivered buffer sizes, the number of callback-start gaps exceeding two previous periods, real-time denial notifications and producer wall time separately. A false denial flag only indicates that CPAL did not report this event. JACK ran with real-time scheduling disabled. Producer times include pre-emption and exclude the initial prefill. The [previous server-only test](phase-1-filter.md) also saw timer xruns.

Run these from the package directory. CPU 3 must be available for the affinity experiment.

```sh
tools/check-jack.sh 512
tools/check-jack.sh 256
taskset -c 3 tools/check-jack.sh 512 2
taskset -c 3 tools/check-jack.sh 256
```

The live adapter type-checked for aarch64-apple-darwin. On macOS, start at low volume and run `python3 tools/check-coreaudio.py --passes 2` on the intended interface. This plays Pressure twice per setting. It checks actual periods, completed frame coverage, reported overloads, missed budgets, gaps and starvation. The parser was exercised with Linux reports and synthetic fields. Core Audio playback and physical loopback remain unverified.

## Browser scheduling

The live worklet runs at 48 kHz in 128-frame batches. Browser base latency was 10.667 ms, equivalent to 512 frames, in the runs below. That figure excludes part of the device path. The reported playback latency during the full run was about 32 ms.

In a separate unpaced Node 24.22.3 run, 30,423 worklet-size render and copy calls took 8.324 s of wall time in total. The median was 0.2323 ms, p99 1.1619 ms, worst 6.3375 ms. 34 calls exceeded the 2.6667 ms nominal interval. This measurement includes pre-emption. The calls were timed individually without an audio device. They do not count browser underruns.

`check_browser.py` starts muted headless Chromium and serves the bundled file on an intercepted secure origin. Other requests are rejected. A tap on the worklet verifies audio and silence. Each full pass covers 3,894,085 frames with knob edits and switches at eight bar positions. The control is a separately launched browser, constant signal, copy-only worklet and the same analyser and requested latency, with no synth or moving UI. The differences below are between the browser's cumulative playback counters immediately before and after each test. These trials were sequential with uncontrolled guest scheduling. A control count cannot be subtracted from a performance to assign causes.

| Test | Reported underruns | Reported duration |
| --- | ---: | ---: |
| Pressure, full pass before adding the diagnostic score constructor | 25 | 266.7 ms |
| Copy-only control, 81.15 s of context time | 6 | 64.0 ms |
| Pressure, final build | 3 | 32.0 ms |

The last pass began with seven underruns already counted from the preceding transport, export, layout and editing tests, then finished at ten. The two instrument builds produced byte-identical demo WAVs, knob movements and level reports. The wide spread in underrun counts warrants an actual device test. The copy-only control also missed deadlines on this guest.

## Regression checks

On Linux, 29 default release tests and 39 all-feature release tests passed. Three external JACK tests are excluded from the ordinary all-feature suite. The monitored audio test was invoked separately above and remained red. The two MIDI loopback tests were outside this change. Formatting and Clippy with warnings denied passed, including the Wasm library check.

The allocation counter covers recording, replay, live cell updates and a scratch wrap after initialisation. The grid test checks 1,024 passes against the absolute clock, including legato across the seam. A captured two-bar pass reproduced identical floating-point output in 509-frame blocks and after import in 256-frame blocks. All seven Node tests passed. These include invalid take rejection and the level, frame length and format of both exported banks.

In Chromium, the embedded demo played directly from a fresh page. The integration test also moved every knob, recorded a two-bar take, replayed it, stored and recalled a patch, switched X/Y and revealed the mapping, downloaded both WAVs, reloaded the JSON and edited a scratch loop during playback. It verified nonzero output, pause and stop silence and layouts down to 320 px. No outside requests were made. The secure test origin is separate from direct file opening on a particular machine.
