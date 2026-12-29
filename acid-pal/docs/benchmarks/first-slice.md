# First slice measurements

Tested on Debian 13 x86-64, Xeon Platinum 8573C guest, Rust 1.101.0 release build. These are short single-host observations. The cloud guest had no physical sound card, MIDI interface, Mac SDK or Roland hardware.

19 standard tests passed in the default debug build and in release builds with `live` and `jack`. Both optional JACK integration tests passed separately at 512 frames. Formatting and Clippy (warnings denied) passed. The live targets also passed a cross-target Cargo check for Apple Silicon on Linux. No native Mac binary was linked or executed.

## WAV and clock

Ran the [README commands](../../README.md) for two consecutive passes of the two-bar score. Each file contains 324,507 mono PCM frames at 48 kHz, 24 bits (6.7605625 seconds). Independently decoded with ffprobe and FFmpeg's ebur128 true-peak mode. The original was byte-identical on a repeat render on this machine.

| Take | Peak / RMS (linear) | LUFS / dBTP | Render wall time | DSP total | DSP p50 / p99 / max, µs |
| --- | --- | --- | --- | --- | --- |
| Original | 0.806006 / 0.158076 | −16.3 / −1.9 | 123.509 ms | 119.761 ms | 44.068 / 106.510 / 394.578 |
| Seed 303, 15% | 0.882251 / 0.153310 | −16.7 / −1.1 | 131.958 ms | 127.544 ms | 44.093 / 149.548 / 1020.561 |

Each render timed 2,536 calls to Transport::fill with Instant, 128 frames except the last. Zero calls exceeded their own frame duration (2.667 ms for a full block). The wall timer includes PCM conversion, writes and finalisation, excluding score compilation and file creation. Offline measurements cannot detect driver underruns.

- Timing tests compare every scheduled event to absolute beat time at six tempi from 40 to 300 BPM, four swings and 44.1, 48 and 96 kHz over 256 bars. Rounding stays within half a frame. Buffer sizes 128 and 509 produce identical PCM. This measures gate dispatch. The envelope, filter and 63-tap 4× decimation FIR have their own response times.
- A single-test allocator wrapper observed zero Rust allocations and deallocations during four bars of stereo fill including first use and bar changes. This excludes setup, backend internals and OS services.
- Golden RMS windows cover the first two bars at 48 kHz with absolute tolerance 0.00002 (under 0.01 dB in these windows). Oscillator crossings, filter response, 18 ms glide, short decay, repeated accents, release, silence, stopping and extreme patches have separate tests. A stress case reached −1.099 before the final soft knee was added. All tested corners now stay below full scale.

## Live audio and MIDI

Used JACK2 1.9.22 dummy driver in non-real-time mode. The guest could not lock the server's memory. Separate runs for stereo playback and MIDI. To repeat with development libraries installed, start the server in one terminal and use the second terminal for Cargo.

```sh
jackd --no-realtime -d dummy -r48000 -p512 -w10667
```

```sh
cargo test --locked --release --features jack --test loopback -- --ignored --nocapture --test-threads=1
cargo run --locked --release --features jack -- play compositions/ap-001/line.json --loops 2
```

The two ignored-by-default tests create a temporary MIDI input. One interrupts the sender after the first onset and checks note-off and Stop. The other compares every received byte and frame relative to Start against the compiled sequence. Both passed at 512 frames. No physical MIDI destination was exercised.

| Period / wait µs | Audio blocks | Maximum fill µs | Over budget | CPAL xrun notifications | MIDI |
| --- | ---: | ---: | ---: | ---: | --- |
| 128 / 2667 | 2536 | 8065.931 | 1 | 4 | Initial midir/JACK path received 473/478 |
| 256 / 5333 | 1268 | 2863.580 | 0 | 2 | Initial midir/JACK path received 477/478 |
| 512 / 10667 | 634 | 2195.800 | 0 | 0 | Direct JACK received 478/478 |
| 512 / 10667 repeat | 634 | 413.841 | 0 | 1 | Direct JACK received 478/478 |

The smaller-buffer trials also logged receiver xruns. The period and adapter both changed, so packet loss cannot be attributed to one factor. [ADR 0003](../adr/0003-midi-scheduling.md) explains the timestamp change. On the final play run, 120.161 ms was spent in the measured fill sections. A Python parent measured the playback subprocess via getrusage(RUSAGE_CHILDREN). 0.148613 user + 0.033070 system seconds over 6.900144 wall seconds is 2.63% of one CPU, including startup and shutdown, excluding jackd. Small average CPU use does not guarantee glitch-free output.

Both direct JACK runs matched every planned frame, including all 384 clocks. The final clock had zero **frame** error relative to its scheduled integer frame. Also took an Instant at receipt in the process callback. Compared intervals with 60 / (142 × 24) seconds, using the first clock as origin. In the repeat, median / p99 / max absolute interval errors were 3.749 / 7.842 / 11.523 ms, final callback phase −1.996 ms. Callbacks deliver batches at period boundaries. These are wake-up measurements, not the frame timestamps within the buffer or physical wire jitter.

## Open verification

On an Apple Silicon Mac, verify the live build, default float output, rate changes, interrupt and device removal. Repeat long playback under load at several buffer sizes with Core Audio xrun and allocation instrumentation. Capture a CoreMIDI virtual loopback, then a physical return with an independent timestamp source. Measure missing events, latency, interval jitter and phase drift, and compare scheduled CoreMIDI packets with the current immediate sender. On each Roland unit check sync settings and chart-supported notes first, then velocity, legato and Stop against the [matrix](../research/phase-0.md). Level-match saw and square takes against a reference instrument and judge repeated accents, pitch trajectory, resonance and groove by ear. Circuit accuracy, external sync and stage readiness remain unverified.
