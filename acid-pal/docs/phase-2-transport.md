# ACID PAL · Shared transport

**Phase 2.5** adds a native Rust command called `perform`. Use it for the local Evolution synth and one external MIDI destination. ACID PAL sends clock as master. Select a receiver's external sync source when you want its sequencer to follow. The browser studio continues to work offline and has no hardware permissions.

## First run

Start at low monitor volume. Use a dedicated MIDI destination with echo and thru loops disabled. Mute any unwanted local patterns. **Both `--clock` and `--clock-only` send Start and Stop and may start connected equipment.** Leave both off for notes alone.

Build from the folder containing Cargo.toml. On a Mac or Linux with ALSA use a default float32 audio output.

```sh
cargo build --release --locked --features live
pal=target/release/acid-pal
score=compositions/ap-001/pressure-evolution.json
"$pal" ports
```

Choose one command below after replacing the port name. The first runs a hardware sequencer's own pattern alongside the local synth. The second plays the bass part on the T-8 without starting its sequencer. The third adds sync to the notes for an S-1. Add `--controls` only if you intend to change the current S-1 patch.

```sh
"$pal" perform "$score" --port "PORT NAME" --clock-only --buffer-frames 512
"$pal" perform "$score" --port "PORT NAME" --profile t-8 --buffer-frames 512
"$pal" perform "$score" --port "PORT NAME" --profile s-1 --clock --buffer-frames 512
```

Use Ctrl-C to cancel. Check the receiver locally if a cable comes loose. A disconnected receiver can miss a release or Stop. Select a port again before restarting. See [device profiles and channels](phase-2-midi.md) for optional drum and controller mappings.

## Keep the groove

Pressure Evolution plays for 36 bars at 144 BPM. The MIDI clock is straight and the score's notes carry the 52% swing. Keep additional swing off on a receiver playing those notes. A hardware sequencer playing its own pattern determines its own groove. The first pulse and local downbeat coincide at zero offset. Start arrives one pulse earlier, about 17.36 ms at 144 BPM.

Use `--midi-offset-frames` to compensate for a measured difference. Record both outputs into the same interface. Compare several isolated attacks with matching envelopes and a known common downbeat. If the external return lands 4 ms late at 48 kHz, try `--midi-offset-frames -192`. If it lands early, use a positive value. Record again. A constant adjustment can correct a stable delay. It cannot remove changing jitter, repair lost audio, or correct a receiver running at the wrong tempo.

The internal sound and notes share the existing score. Changes to oscillator and filter timbre on a receiver depend on its own configuration. Human selection and approval in the studio are unchanged.

## JACK on Linux

Use the JACK build with a running server. Supply the full port names from `acid-pal ports` for MIDI and `jack_lsp` for the mono audio destination. The audio output is silent until both connections succeed.

```sh
cargo build --release --locked --features jack
target/release/acid-pal perform compositions/ap-001/pressure-evolution.json \
  --audio-port "AUDIO DESTINATION" --port "MIDI DESTINATION" \
  --clock-only --strict-clock
```

The running server sets the period. An explicit `--buffer-frames` must match. For live use, `--strict-clock` stops the performance on an xrun or when a callback arrives at least one MIDI pulse later than expected. Without that option, the transport continues through wall-clock delays if every graph frame still arrives in sequence. A missing or repeated block, broken routing or a rate change always stops it. The portable CPAL path automatically stops on a driver xrun or a full pulse of MIDI dispatch lateness.

## Measure on a Mac

The diagnostic below plays the local synth at requested periods of 512 and 256 frames and sends only transport messages. Choose an isolated IAC destination first or a dedicated receiver. The test checks the callback sizes and count, every expected host dispatch, queue status, timing and reported xruns. A failed clock test prevents an automatic restart at the next period. The JSON report contains numerical diagnostics and no port names.

```sh
python3 tools/check-coreaudio.py --score compositions/ap-001/pressure-evolution.json \
  --clock-only-port "PORT NAME" --report pressure-clock.json
```

A successful report verifies host dispatch. Measure a physical return separately for electrical jitter and device response. The actual Mac device path is still unverified.

## Reproduce on Linux

The following are separate, private synchronous JACK2 dummy runs. Run each command on an otherwise idle host. The wrapper fails on any logged server xrun, including setup and gaps between tests. The unplug check deliberately prints a routing error. Prefix a run with `ACID_JACK_RT=1` only on a real-time-enabled host.

```sh
tools/check-jack.sh 512 idle
tools/check-jack.sh 256 idle
tools/check-jack.sh --perform 512
tools/check-jack.sh --perform 256
tools/check-jack.sh --midi 512
```

The separate `jack_stall` test deliberately pauses only its own sender for 75 ms and checks that the held key is released and transport stopped after resumption. Run it alone on a dedicated synchronous dummy server with a 512-frame period. Keep this forced stall out of regular xrun measurements.

```sh
cargo test --locked --release --features jack --test jack_stall -- --ignored --nocapture
```

## Measurements

The following measurements are from Phase 2.5. The [consolidation run](phase-2-acceptance.md#transport-measurements) records a further pass at each period and includes a command to check saved logs.

Linux x86-64 cloud guest, Rust 1.101.0 and JACK2 1.9.22. The private synchronous dummy graph used 48 kHz, non-real-time scheduling and no physical devices. The guest had no sound device, a real-time priority limit of zero and insufficient locked memory for JACK. Two 85-second server-only controls logged one timer xrun at 512 frames and twelve at 256, with no clients. CPU quota throttling counters stayed unchanged across those two controls.

The full test used the original 36-bar Pressure Evolution score, the S-1 note profile, `--controls` and `--clock` with no device offset. A receiver recorded the mono samples and the offset of every incoming packet in the same JACK callback. It matched every float sample bit for bit against a separate offline render and verified each packet's bytes, order and relative frame. Each pass contained **2,880,000 samples and 4,962 packets**. Those include 391 note pairs, 722 controllers, 3,456 pulses, Start and Stop. The first pulse and audio origin were both 833 frames after Start.

Every measured pass preserved all samples and packets with no measured fill above budget. Every suite failed the zero-xrun check. The first runs preceded additional diagnostic fields and the optional strict clock guard. The repeats used the final sender with the guard off so the entire minute could be measured. These independent runs show variability in this guest. They do not establish a speedup or a reliable buffer size.

| Frames | Pass | Longest fill, ms | Longest sender gap, ms | Sender xruns during song | Server xruns across suite | Final clock phase, ms | Worst interval error, ms |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 512 | First | 1.714 | 87.027 | 4 | 4 | +130.944 | 80.494 |
| 512 | Repeat | 1.884 | 59.951 | 4 | 5 | +94.712 | 43.211 |
| 256 | First | 1.619 | 92.430 | 17 | 18 | +283.157 | 102.387 |
| 256 | Repeat | 2.230 | 18.006 | 11 | 13 | +60.619 | 21.160 |

The fill budget is 10.67 ms at 512 or 5.33 ms at 256. A short fill measures the work time once the process is running. A large gap measures how late it ran. Sender xruns are client notifications while armed. Server counts also cover setup, the unplug check, the clock-only test and time between tests. The receiver's final phase compares elapsed wall time at the last Clock with the scheduled interval since the first Clock. The worst interval error is the largest absolute difference between successive callback arrival intervals and expected pulse intervals. Both include callback granularity. Neither measures USB arrival, DAC time or the sound of a physical synth.

The two-bar 142 BPM clock-only check verified 194 transport messages, no notes or controllers, and a 173-frame advance with all 162,254 audio frames intact. Disconnecting only the audio destination delivered the held key's release and Stop to the MIDI receiver. During the isolated 75 ms suspension test the sender observed an 80.037 ms callback gap and zero client xrun notifications. Strict mode still released the note and stopped without starting another note. The fault server logged a deliberate missed deadline. Fault results are excluded from the normal table.

**Remaining validation.** Reliable playback at 512 frames or less, physical MIDI response and the Mac device path remain open. The Apple Silicon Rust check verifies compilation only. The [design decision](adr/0023-shared-transport.md) describes the callback and queue boundaries.
