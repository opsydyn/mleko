# Phase 2.4 · MIDI and hardware routes

Use **Save ZIP** in the [Effect Knobs studio](phase-2-variations.md) or [Agent review](phase-2-mcp.md). Unzip it and place `A-main.mid` and `B-preview.mid` at the same downbeat in a DAW. Route them through the same monophonic patch, one at a time. For the three Pressure Evolution endings, set **144 BPM** and compare **bars 29–36**. The 52% swing is already in the notes. Turn off extra quantization and groove.

Each MIDI file covers the same full performance as its WAV, even when listening to a short loop. The starter line plays twice. Pressure Evolution plays once. Files use channel 1 and carry notes, velocity, tempo and metre. The matched WAVs contain ACID PAL's actual filter, accent response, glide and audio gain. Listen to those for the sound of the internal voice.

If a merge conflicts, B is the unmerged source and the file is `B-source.mid`. If there is no B, the ZIP only includes A. Opening a project replays its journal. Saving leaves approval and branch revisions unchanged. Neither MCP nor the browser opens a MIDI device.

## Inspect and export locally

Use a recent Rust toolchain from the package root. The offline commands need no connected device. Each export creates a new file and refuses to overwrite an existing one.

```sh
cargo build --locked --release
pal=target/release/acid-pal
score=compositions/ap-001/pressure-evolution.json
mkdir -p renders
"$pal" midi profiles
"$pal" midi plan "$score" --profile s-1 --clock --controls
"$pal" midi export "$score" renders/main.mid --channel 1
"$pal" midi export "$score" renders/t8-bass.mid --profile t-8
"$pal" midi export "$score" renders/s1.mid --profile s-1 --controls
"$pal" midi export "$score" renders/t8-hat.mid --profile t-8-rhythm --hit closed-hat
"$pal" midi export "$score" renders/tr6s-clap.mid --profile tr-6s --hit clap
```

To export an auditioned candidate for a specific device, point `score` at the extracted `scores/preview.json`. For the two-bar starter example add `--loops 2` to match the ZIP. The CLI defaults to one pass. Use `midi plan` with `--events` for each tick, frame, nanosecond offset and packet. Change its frame grid with `--rate 44100` through `--rate 96000`. The musical ticks stay fixed.

## Select a receiver

The mappings use the [official implementation charts](research/phase-0.md#midi-reception-from-official-charts). Use `--channel 1` through `--channel 16` to override a default. Check the unit's own settings. The six drum numbers below correspond to `kick`, `snare`, `clap`, `tom`, `closed-hat` and `open-hat`, in that order.

| Profile | Channel | Notes | Optional controls |
| --- | --- | --- | --- |
| `generic` | Choose explicitly | Melodic | None |
| `t-8` | 2 | Bass, 12–96 | None |
| `s-1` | 3 | Synth | `--controls` |
| `t-8-rhythm` | 10 | Choose one hit, 36 / 38 / 50 / 47 / 42 / 46 | None |
| `tr-6s` | 10 | Choose one hit, 36 / 38 / 39 / 43 / 42 / 46 | None |

Melodic routes retain velocity 120 for accents and 78 for normal notes. A change of pitch during a slide sends the new note-on before releasing the old note at that same tick. Same-pitch slides hold one key. Portamento and velocity response depend on the receiver. Try mono and AUto portamento on the S-1. Check how the DAW handles simultaneous events. The T-8 chart does not guarantee a specific slide or accent threshold.

Each drum route plays a single short hit at each fresh attack in the line. Ties and slide destinations add no extra hits. A hat can trace the groove of an ending without creating a new drum pattern. TR-6S note assignments are configurable.

**S-1 controls change the receiving sound.** Save the patch first. The optional automation maps cutoff to CC 74, resonance to 71, filter envelope to 24 and decay to 75. It uses logarithmic positions for 40–6,000 Hz and 60–1,500 ms and linear positions for resonance and modulation. It samples at 24 points per quarter, suppressing repeats. Decay follows the fixed score patch. Only score automation is mapped. No browser gesture file, oscillator choice, drive setting or CC for accent is applied. These dial positions require listening on the receiver. See [the routing decision](adr/0022-midi-devices.md).

## Send from the native CLI

For simultaneous internal audio and outbound MIDI, use the [Phase 2.5 shared transport](phase-2-transport.md). The following `send` examples use MIDI alone.

Start at low volume with unwanted device patterns muted and echo or thru loops disabled. Verify the sync source, channel, patch and port. Build with `--features live` on macOS or ALSA. Use `--features jack` for JACK on Linux.

```sh
cargo build --locked --release --features live
target/release/acid-pal ports
```

Copy one exact destination name into the following command when ready to play. The example sends notes only.

```sh
target/release/acid-pal send compositions/ap-001/line.json --port "PORT NAME" --profile s-1
```

**Adding `--clock` sends Start, 24 straight clocks per quarter and Stop.** This can start other sequencers on the port regardless of note channel. It is independent of `--controls`. Ctrl-C attempts to release held keys and stops transport if started. A disconnected receiver can miss cleanup. Silence the device locally if needed. Recheck `ports` and start a new performance after reconnecting. JACK checks the destination while running. Portable drivers may report a failed send or silently lose a disconnected endpoint.

## Timing and verification

The type 0 file uses 4,800 ticks per quarter with the end marker at the complete bar boundary, including trailing rests. Pressure Evolution ends at tick 691,200. Standard MIDI tempo stores integer microseconds per quarter. Rounding 144 BPM to 416,667 µs gives 60.000048 seconds across 36 bars. Setting the session tempo to 144 BPM keeps the import aligned to the exact minute. Real-time clock messages never enter the file.

For Linux with JACK2 and a dummy driver, run each command separately. The script starts a private synchronous graph, checks message content and relative frame offsets at the receiver, and tests an interrupted note and a disappearing port. It exits unsuccessfully for any server xrun even when every byte and timestamp agrees. The expected disconnect test prints a routing error.

```sh
tools/check-jack.sh --midi 512
tools/check-jack.sh --midi 256
```

Measured on a Linux x86-64 guest with JACK2 1.9.22, dummy driver at 48 kHz, synchronous graph, non-real-time scheduling. Memory locking was unavailable. One five-test suite ran per period. The generic and TR-6S (clap) takes each play the two-bar line twice at 142 BPM. The S-1 take plays all 36 bars of Pressure Evolution at 144 BPM. Its 4,962 packets include 391 note pairs, 722 controllers, 3,456 clocks, Start and Stop.

The receiver compares each packet's bytes and frame offset against the plan. For a separate wall-clock check it timestamps the callback while reading each clock. The table gives absolute errors between consecutive callback timestamps and the expected clock interval. Final phase is the signed error of the last clock relative to the first. Callback block size and host stalls both affect these values.

| Frames | Route | Packets | Median error, ms | p99, ms | Max, ms | Final phase, ms |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 512 | TR-6S | 450 | 3.755 | 7.855 | 9.521 | −2.089 |
| 512 | Generic | 478 | 3.757 | 10.728 | 28.104 | +44.979 |
| 512 | S-1 | 4,962 | 3.996 | 7.390 | 90.767 | +152.360 |
| 256 | TR-6S | 450 | 1.628 | 4.567 | 4.969 | +0.923 |
| 256 | Generic | 478 | 1.645 | 5.663 | 14.405 | +15.563 |
| 256 | S-1 | 4,962 | 1.377 | 4.627 | 88.862 | +90.208 |

At both periods all five packet, frame, interruption and disconnect checks passed. Both complete timing runs **failed** the no-xrun requirement. The server logged four xruns at 512 frames and seven at 256 across the respective suites, including setup. On the S-1 route the largest callback interval errors exceeded 88 ms even with correct relative JACK frames. These are MIDI-only measurements without a hardware cable or audio client. A shorter four-bar S-1 test had shown two server xruns at 512 and zero at 256. The full minute exposed delays that the short test missed.

The frozen [Phase 1 reference](adr/0018-rust-reference.md) still matches all 12 files and 19,358,895 bytes. Native and browser exports matched exactly for the starter, Pressure Evolution and the three review proposals. The pre-existing review ZIP entries, including all matched WAVs, were unchanged. FluidSynth independently read the tempo, division and full duration of all 20 example MIDI files. The Apple Silicon target passed a Rust type check only. Physical Roland behavior, USB and DIN timing, CoreMIDI and Core Audio measurements, and reliable playback at 512 frames or less remain open.
