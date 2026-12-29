# Pressure — filter revision and small periods

All tests here use the original 48-bar Pressure score at 142 BPM. A is the unmodified 29a0370 render. B is the [revised VCF](../adr/0006-filter.md). There are no note, gate, timing, oscillator, panel automation or mastering changes.

## What changed in the sound

The earlier return was a single 18 Hz high-pass with an aggressive resonance taper and a compensating gain boost. The new input, output and return networks use a component simulation as a reference. Raising resonance reduces the passband gain. At full resonance the fundamental stays closer in level to the ringing peak than it did with the previous voice. The difference is greatest during sweeps. A real TB-303 has not been measured here.

For both revisions, drive the isolated VCF with a 0.000001 impulse at 192 kHz. Transform two seconds of output before the VCA and the return trim. Within 0.6–1.5 times the indicated crossing frequency, locate the largest bin and subtract the level at 73 Hz. Estimate Q from the two closest bins outside −3 dB relative to that peak. Values are rounded, at maximum resonance. Q describes how narrow the ring is. Lower Q gives a broader, shorter ring.

| Core setting | A peak / B peak | A above 73 Hz | B above 73 Hz | A Q | B Q |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 200 Hz | 203.5 / 211 Hz | 21.66 dB | 6.77 dB | 14.54 | 2.38 |
| 500 Hz | 503.5 / 507 Hz | 29.86 dB | 13.06 dB | 34.72 | 5.02 |
| 1000 Hz | 1002.5 / 992.5 Hz | 35.15 dB | 17.07 dB | 62.66 | 8.04 |
| 4000 Hz | 3996.5 / 3896 Hz | 43.45 dB | 22.44 dB | 166.52 | 14.98 |

The transfer test computes the transform directly at 8, 10, 73, 250, 970 and 2000 Hz. All 18 comparisons at the paper's tuning agree with the chosen continuous-time model within 0.015 dB. That tolerance concerns the equation, with a calibrated feedback limit. The paper's hardware-independent reference has much greater uncertainty.

## Audition levels

Fixed gain per WAV, mono EBU R128 integrated loudness, no compression or limiting. The 24-bit files all run 3,894,085 frames at 48 kHz. The first B takes and the final release renders matched byte for byte. The B saw also matched across 29 consecutive idle-priority renders during the scheduling stress run.

| Take | Original LUFS | Trim dB | Result LUFS | Result dBTP |
| --- | ---: | ---: | ---: | ---: |
| Saw A | −17.377 | −4.623 | −22.000 | −6.50 |
| Saw B | −21.359 | −0.641 | −22.005 | −3.40 |
| Square A | −16.841 | −5.159 | −22.000 | −7.13 |
| Square B | −20.050 | −1.950 | −22.000 | −5.58 |

The short comparisons alternate A and B on bars 17–18, 29–30 and 37–38. Each two-bar extract has its own static match to −22 LUFS and 3 ms edge fades. The full takes use one gain throughout so local loudness changes remain audible. The comparison script measures all outputs again, writes levels.json and refuses a take that would need limiting. A separate PCM check confirmed that each sample of each full take is within one 24-bit quantisation step of the original multiplied by its stated gain. See the [listening guide](../../compositions/ap-001/pressure.md).

## Playback at 512 and 256 frames

Tests used Linux x86-64 in this shared guest, CPAL 0.18.2, JACK2 1.9.22 dummy stereo monitor at 48 kHz and Rust release builds. The 512-frame deadline is 10.667 ms. Each run played one full 81.13 s performance. An xrun, late application fill, starved queue or sample discrepancy fails the test. The revised monitor independently counts server notifications and checks the period and callback count. It aligns the first audible sample, then compares all frames with the floating-point offline transport within one f32 epsilon. The reported fill excludes time spent waiting to be scheduled and driver work outside the Rust closure.

| Run | Period | CPU selection | Total fill ms | Worst fill µs | Longest callback gap ms | Player / monitor xruns | Differing frames |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| A, original async | 512 | default | 25.432 | 3834.761 | 90.137 | 3 / — | 844 |
| A, sync | 512 | 1 | 17.207 | 825.605 | 54.963 | 6 / — | 0 |
| A, sync | 512 | 4 | 21.524 | 268.939 | 39.771 | 1 / — | 0 |
| A, revised callback, sync | 512 | 3 | 5.973 | 543.738 | 49.044 | 9 / 9 | 0 |
| B, sync | 512 | 2 | 9.200 | 853.680 | 39.393 | 4 / 4 | 0 |
| B, sync, isolated run | 512 | 0, 2, 4 | 8.242 | 112.010 | 77.466 | 3 / 3 | 0 |
| B, sync, repeat | 512 | 4 | 7.709 | 153.566 | 61.183 | 1 / 1 | 0 |
| B, sync, concurrent render | 512 | 4 | 6.018 | 75.510 | 74.294 | 4 / 5 | 0 |
| B, sync, first 256 | 256 | 4 | 11.116 | 89.738 | 33.600 | 2 / 2 | 0 |
| B, sync, repeat | 256 | 4 | 15.009 | 864.865 | 46.231 | 13 / 14 | 0 |

The first 256-frame Rust test completed and reported two xruns. Editing its wrapper while it ran caused a shell parse error afterwards. The repeat used the finished wrapper throughout. No measurements are pooled between runs.

The application queue never emptied and no timed fill exceeded its period. The producer uses the original bounded 8192-frame reserve. The consumer now handles contiguous mono and stereo spans directly, including ring wrap, with a separate cancellation ramp. Callback counters stay local until completion. The monitor touches its capture storage before activation. The live queue test also simulated a recurring 100 ms pause of the **producer**, with continuous reads at 128, 256 and 512 frames. All outputs matched direct rendering, including the tail. A stopped producer eventually causes explicit failure and silence.

JACK's synchronous graph preserved the sample sequence in these trials. Elapsed time still matters. The largest callback gaps exceeded a period by tens of milliseconds. [JACK2's timed driver](https://github.com/jackaudio/jack2/blob/v1.9.22/common/JackTimedDriver.cpp) reports a miss when its next wake-up deadline has already passed. The microseconds in its diagnostic are the time since the beginning of that processing cycle. They do not measure the entire gap including a late wake-up. The monitor can see events outside the player's lifetime. The 512-frame repeat on vCPU 4 logged two server events, of which both active clients saw one.

**Server-only control.** The same synchronous server at 512 frames on vCPU 4 logged five timer xruns in 85 seconds with no clients connected. A separate 190 s diagnostic on all five vCPUs measured the excess elapsed time around 5 ms sleeps. Each CPU experienced a worst excess of 48–67 ms. The probes ran separately from playback and measure software wake-ups only. CPU affinity alone did not fix the problem. Trials had varying background load, so the table cannot isolate an exact speedup.

The guest has no physical audio device. The real-time priority limit was zero. JACK reported RR priority 10 denied, the threads stayed in the normal time-sharing class, and the server could not lock its memory. Reducing the server port limit to 64 still exceeded the 8 MiB memory lock limit. The callback cannot make a late server wake up. A low-latency pass still requires a real-time capable host and validation at the intended interface. No server errors have been discounted, no period was silently increased and no audio was resampled to mask a missed cycle.

## Reproduce the timing tests

Run from the package root with JACK2, Rust and the development libraries in the README. Each invocation starts and cleans up a named dummy server. The idle test runs with no audio clients. To reproduce an affinity trial on a machine with that vCPU, prefix the command with `taskset -c 4`. Leave affinity alone for the default test.

```sh
tools/check-jack.sh 512 idle
tools/check-jack.sh 512 2
tools/check-jack.sh 256
```

On a host configured for real-time audio, `ACID_JACK_RT=1 tools/check-jack.sh 512 2` requests real-time scheduling and rejects a reported denial at startup. On the target Mac, check the actual period via `play --buffer-frames 512` with the live feature, then repeat at 256. Check both the output stream and a physical loopback. A virtual monitor cannot verify the D/A path.

## Regression checks

Release tests passed on Linux with 29 tests in the default build and 33 each with live and JACK. The two separately invoked MIDI loopback tests passed at 512 frames. The receiver got all 478 messages including 384 clocks at the planned relative JACK frame offsets. Interrupting playback released the note. The server logged one xrun during that separate run, so correct frame offsets alone cannot establish wire timing. Across the clocks, final callback phase error was +3.648 ms. Absolute interval error was 3.758 ms median, 8.824 ms p99 and 19.681 ms maximum.

The monitored audio tests above remain red. The explicit real-time mode failed at startup as intended on this host. Formatting, Clippy with warnings denied in all three configurations and the Apple Silicon live cross-check passed. Core Audio and physical MIDI still require hardware verification.
