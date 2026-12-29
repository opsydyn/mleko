# Phase 1 — Pressure and playback

Measured in the Debian 13 x86-64 guest, Rust 1.101.0 release, JACK2 1.9.22 dummy output, 48 kHz stereo. No physical interface or real-time scheduling privileges. The server reported that it could not lock its memory. Keep these results separate from a Mac or hardware qualification.

**Two full monitored plays of Pressure at 4096 frames completed without a reported xrun, late fill or queue starvation.** Each capture matched all 3,894,085 frames of the offline reference within one f32 epsilon. Smaller periods still produced server xruns. At 85.33 ms per period the passing configuration suits listening in this guest, with too much latency for live playing.

## Audio changes

The [voice decision](../adr/0005-articulation.md) describes the stock gate timing, pitch glide, AC coupling and accent network. Tests exercise the RC response at 44.1, 48 and 96 kHz. With envelope modulation at 0.08, the simulated accented filter peak occurs within 10 ms at minimum resonance and after 30 ms at maximum resonance. This checks the direction and scale of the sweep. Human comparison with a reference instrument is still needed.

[Pressure](../../compositions/ap-001/pressure.md) was rendered twice from the same 48-bar performance, changing only the oscillator. Each 24-bit mono file contains 3,894,085 frames. FFprobe checked the stream format and FFmpeg ebur128 with true-peak analysis measured the levels.

| Take | Integrated | True peak | RMS | Wall ms | DSP p99 / max µs |
| --- | ---: | ---: | ---: | ---: | ---: |
| Saw | −17.4 LUFS | −1.9 dBTP | 0.141696 | 1947.692 | 288.126 / 4778.081 |
| Square | −16.8 LUFS | −2.0 dBTP | 0.154792 | 1804.550 | 178.909 / 2378.538 |

An offline render measures synthesis for 30,423 blocks, usually 128 frames. Four saw blocks and zero square blocks took longer than their audio duration. This cannot lose frames while writing WAV. It illustrates why synthesis no longer runs on a device deadline. A second render of each take produced identical WAV bytes. The repeat had zero over-budget blocks on saw and six on square, a reminder that wall time varies even with identical audio. For the short comparison, two passes of the earlier two-bar line measure −16.3 LUFS on the first slice and −16.4 LUFS on the revised voice, without level matching.

## Callback and server timing

The [bounded queue](../adr/0004-render-ahead.md) separates synthesis from device servicing. At 48 kHz its maximum reserve is 8192 mono frames (170.67 ms). The stop ramp begins at the next callback, without waiting for queued samples to play. A counting allocator saw no calls during direct transport, queue refill or consumption in the isolated Rust test. Tests also check wraparound, arbitrary block sizes, cancellation with a filled queue and deliberate starvation.

For the first comparison, play 16 repetitions of line.json (54.08 s) at 512 frames on the same server. The old binary was built from 84d1f67. The second run used the queue before voice changes. Further trials varied period and server mode. The full demo lasts 81.13 s. These are single runs subject to scheduling variation. Some early trials overlapped build work.

| Path | Period | Server mode | Worst fill µs | Longest interval between fills ms | CPAL xrun reports |
| --- | ---: | --- | ---: | ---: | ---: |
| Original, line | 512 | async | 10045.902 | unmeasured | 1 |
| Queued, line | 512 | async | 851.598 | 33.055 | 5 |
| Queued, line | 1024 | async | 414.907 | 60.612 | 3 |
| Queued, line | 2048 | async | 482.604 | 87.258 | 1 |
| Revised voice, Pressure | 512 | sync | 1172.441 | 83.563 | 4 |
| Revised voice, Pressure | 1024 | sync | 377.686 | 61.075 | 6 |
| Pressure with monitor | 2048 | async | 866.183 | 90.404 | 2 |
| Pressure with monitor, one vCPU | 2048 | async | 397.267 | 99.693 | 1 |
| Pressure with monitor | 4096 | async | 183.934 | 128.841 | 0 |
| Pressure with monitor, repeat | 4096 | async | 240.144 | 107.443 | 0 |

No measured fill exceeded its device period in these runs. The application queue never emptied. The 1024-frame sync run used 2.533 s user and 0.147 s system over 81.449 s wall time (3.29% of one CPU for the player process). The longest gap between callback starts far exceeded the work inside the callback. JACK recorded graph clients waiting to run and [timer deadline misses](https://github.com/jackaudio/jack2/blob/v1.9.22/common/JackTimedDriver.cpp). Neither a faster oscillator nor a longer application queue can deliver audio to a thread that has not been scheduled.

## End-to-end monitoring

The ignored jack_audio test connects only to the first system monitor on a dedicated dummy server. It captures the actual CPAL playback in preallocated memory and compares it with a fresh render after disconnect. It aligns at the first sample over 1e−6, then checks the entire timeline with a tolerance of one f32 epsilon. A pass also requires zero reported xruns, zero late fills and no application starvation. In the first unpinned 2048-frame trial, 2048 samples differed. The monitor was itself reported late, so this test cannot distinguish missing playback from missing capture in that run.

With the server, test and player all launched on vCPU 1 using taskset at 2048 frames, the monitor matched all 3,894,085 frames. The driver still reported one missed cycle (maximum callback gap 99.693 ms, maximum fill 397.267 µs). The test failed as intended. CPU affinity is not a requirement or a fix.

With default CPU affinity and a 4096-frame server period both 81.13 s runs passed. Each took 951 playback callbacks. Their total fill times were 14.678 ms and 13.678 ms respectively. Both runs recorded zero differing frames on system:monitor_1. This tests continuity in the JACK graph. It does not measure analogue output latency or guarantee that the guest will always meet this deadline.

To check the higher-latency audition setting, start a private server with no physical playback or other clients. The first command is for the server terminal. Run the remaining commands in the project terminal after the server is ready.

```sh
jackd --no-realtime -d dummy -m -r48000 -p4096
```

```sh
cargo test --locked --release --features jack --test jack_audio -- --ignored --nocapture
cargo test --locked --release --features jack --test loopback -- --ignored --nocapture --test-threads=1
cargo run --locked --release --features jack -- play compositions/ap-001/pressure.json --buffer-frames 4096
```

At 4096 frames one period is 85.33 ms. This is a playback setting for a heavily scheduled guest. It has too much latency for interactive playing. Driver defaults remain unchanged unless a period is explicitly requested. Test smaller buffers and a physical loopback on the intended interface before using this live.

## MIDI and build checks

In a separate loopback on the same 4096-frame server, all 478 packets including 384 clocks arrived with the planned bytes and exact relative JACK frame offsets. Interrupting the sequence while holding its first note produced the expected release and Stop. At this period several clocks arrive in a single callback. The receiving thread saw a final clock phase error of −2.916 ms and absolute interval errors of 17.606 ms median, 68.531 ms p99 and 111.501 ms maximum. Those measurements describe callback wake-ups. Wire timing still needs a physical loopback.

The default suite passed 26 tests. Release builds with live and JACK each passed 29 tests. The three JACK tests that require a server also passed when invoked separately as above. Formatting and Clippy with warnings denied passed in all tested feature configurations. The live targets passed cargo check for aarch64-apple-darwin. Core Audio and Core MIDI still need a run on a Mac.
