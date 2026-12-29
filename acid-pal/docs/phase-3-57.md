# Long Memory · ACID PAL 3.57

Play **Memory A-B.mp3** first. The first sound is the player's bar 2 on the square voice. Listen for the upward slide and the accented descent. Three pairs follow. In each pair, A leaves Memory off and B lets Astra play that figure on the saw. Both sides keep Space on. The seven WAV excerpts measure −23 LUFS within 0.01 LU before encoding. Each has a fixed gain, a 2 ms edge taper and no extra processing. There is a quarter-second gap between clips.

| Passage | Memory off | Memory on | Listen for |
| --- | ---: | ---: | --- |
| Bars 25–26 | 0:01.94 | 0:05.57 | The hook returns after the first breakdown. |
| Bars 49–50 | 0:09.20 | 0:12.83 | The same slides cut through a Peak Time lift. |
| Bars 65–66 | 0:16.46 | 0:20.09 | The final return leads into the closing phrase. |

**Long Memory.mp3** is the two-minute performance. **Long-Memory.wav** and **Memory-Off.wav** are the complete mono 24-bit, 48 kHz prints with a common −3 dB trim. The full passes preserve their musical dynamics. The comparison reel is the loudness-matched version. Open either take in the bundled studio and press Replay to follow the original jam or turn the mixer controls. Buffer plays a fixed render. Opening the studio by itself loads the 72-bar backing for a new performance.

## Try it live

1. Download **Chain-3.57.html** and open it in a current browser. Start **Rec** or **Play**, then engage **Live Evolve**.
2. Choose **Direct** and enable **Memory** before arming **Keys** or a MIDI input. Add **Space** for shorter answers. Keys works without granting access to a device.
3. In bar 3 play **Shift+S**, **G**, **F** on steps 3, 7 and 11. In bar 5 play **A**, **Shift+F**, **D** on the same steps. This moves the figure down two semitones and shifts the accent. Let go after each note.
4. Look for **MOTIF · BAR 03** and **HEARD ×2** after the second statement. Let bar 8 pass without a new call and release the keys. In the starter, the figure can return in bar 9. Watch **RECALL · BAR 03** and the live sequencer row. The accent is back on the first note.
5. **Forget** releases held notes and clears both the recent playing style and the longer memory while keeping the route armed. Use **Off** to change the route. Stop and **Save Take** to keep both voices and their automation.

The local Rust conductor for Astra 6.3 listens to human note events during this pass. It does not stream audio or contact a model. A figure needs at least three attacks across two pitches. Keep the same attack steps and intervals when repeating it. Transposition, gate, slide and accent changes are fine. The original statement supplies the notes and articulation. The strongest repeated figure among 16 candidates wins. Astra's own replies never vote.

Leave four bars between the latest statement and a possible return. A return needs an opening on a phrase boundary and at least eight bars since the previous return. A fresh call, pickup, held key, fill, reserved answer, written downbeat rest, unsafe slide or full pattern bank can prevent one. Astra cannot predict an attack played after the downbeat. The live memory is cleared on disconnect or stop. The take preserves the music you actually made. The source score, approvals and project history are unchanged.

## Listening map

The scripted player uses an original arrangement of AP-001's *The Harmonica*, at 142 BPM and 52% swing. Both runs follow Hypnotic → Psychedelic → Peak Time. They share all 506 MIDI messages, 5,760 panel updates and 2,315 mixer changes. Across 47 calls, Space freed 134 sixteenths in each pass. Only the five quoted rows differ between the two performances. Earlier filter state can still affect the following sound.

| Time | Bar | Event |
| ---: | ---: | --- |
| 0:01.69 | 2 | The player solos the original six-note figure. |
| 0:05.07 | 4 | The player repeats it an octave lower. |
| 0:06.76 | 5 | New accents and gates confirm the favourite. |
| 0:13.52 | 9 | First return on the way up. |
| 0:40.56 | 25 | First return after a breakdown, following 14 other calls. |
| 1:07.61 | 41 | Hypnotic re-entry after the second breakdown. |
| 1:21.13 | 49 | The figure moves back into Peak Time. |
| 1:48.17 | 65 | Final quotation after 42 other calls since bar 5. |

The full Memory pass measures −26.85 LUFS and −3.49 dBTP. The reference measures −27.18 LUFS and −3.47 dBTP. Listening.json gives every gain and cue. Cues.json and Memory-Off.cues.json carry the event scripts and per-bar decisions.

## Reproduce

Use Source/acid-pal with the pinned Rust toolchain, wasm32-unknown-unknown, Node 24 with the player dependencies installed, Python, FFmpeg and Playwright with Chromium. Choose a new output directory.

```sh
cargo build --release --locked --features arrangement --bin acid-pal --example long_memory
target/release/examples/long_memory /tmp/acid-357
python3 tools/long-memory.py /tmp/acid-357
cargo test --release --locked --features arrangement --lib --bin acid-pal --test allocations --test arrangement --test mcp --test history --test song_review --test punch
cargo clippy --locked --features arrangement --all-targets -- -D warnings
cargo clippy --locked --features session --lib -- -D warnings
cargo fmt --all -- --check
cd player
export ACID_PAL_RECALL=/tmp/acid-357
export ACID_PAL_DIST=/tmp/acid-357-studio
npm run chain
node --test midi-input-test.mjs personality-test.mjs scene-merge-test.mjs history-test.mjs chain-test.mjs
node stress-worklet.mjs --space --memory
ACID_PAL_MEMORY_CHECK=1 python3 check_song_history.py
ACID_PAL_MIDI_TIMING=1 ACID_PAL_SPACE=1 ACID_PAL_MEMORY=1 python3 check_song_history.py
ACID_PAL_MIDI_TIMING=1 ACID_PAL_SPACE=1 ACID_PAL_MEMORY=1 ACID_PAL_SMALL=1 python3 check_song_history.py
ACID_PAL_MIDI_TIMING=1 ACID_PAL_SPACE=1 ACID_PAL_MEMORY=1 ACID_PAL_SMALL=1 ACID_PAL_ECO=1 python3 check_song_history.py
python3 stress_clock.py /tmp/acid-357-clock.json --seconds 15
```

## Verification

All 158 Rust release tests and 64 Node tests passed. The main Node run covered 63 checks with the earlier demo fixtures enabled. The additional processor test delayed the middle attack of a transposed figure across a 4,096-frame forward jump. The monitor started the note on receipt. The recalled row kept its rhythm and the take bytes matched across 128, 256 and 512 frames. TypeScript, Rust formatting and strict Clippy checks passed. Both performances replayed exactly at 512 frames. WebAssembly recreated the two takes byte for byte and matched every 24-bit sample of both 5,841,127-frame prints while rendering in chunks up to 509 frames. Three independent renders matched across all 18 files. Seventeen outputs from 3.54–3.56 also matched their originals.

The first browser trial while the test suites were competing for CPU captured both calls but did not recognise a matching rhythm. The run yielded no timing export. With the other workloads finished, the keyboard test captured both figures on steps 3, 7 and 11. It verified the original pitches and accent in the recorded row at bar 9, checked widths from 390 to 1180 pixels, cleared a held key, simulated a device unplug and confirmed the original score bytes. That recording pass reported three underruns at 512 frames and no graph jumps. The screenshot is from this run.

## Timing evidence

**The zero-underrun target remains open.** Muted Chromium 156.0.8078.79 on Linux reported these events at 48 kHz with GPU acceleration disabled. Each four-pass group used the same order of eight-bar windows. The operator left Keys off, played with Keys twice and left Keys off again. The armed passes played a two-note gesture in bars 2 and 5. This exercises the live voice and the selected policy. The separate keyboard recording above tests a qualifying motif and its actual return.

| Build and route | Frames | Browser underruns by pass | Total | Graph jumps by pass |
| --- | ---: | --- | ---: | --- |
| 3.56 · Room to Play · Space | 512 | 2 / 15 / 3 / 0 | 20 | 0 / 0 / 1 / 1 |
| 3.57 · Room to Play · Space | 512 | 2 / 0 / 3 / 2 | 7 | 0 / 1 / 0 / 1 |
| 3.57 · Long Memory · Space + Memory | 512 | 2 / 1 / 4 / 0 | 7 | 0 / 1 / 1 / 0 |
| 3.57 · Long Memory · Space + Memory | 256 | 15 / 22 / 2 / 0 | 39 | 1 / 0 / 1 / 1 |
| 3.57 · Long Memory · Space + Memory · Eco | 256 | 4 / 0 / 3 / 3 | 10 | 0 / 0 / 0 / 1 |

The Eco row uses 256-frame render blocks with a 512-frame output hint and slower display refresh. The first two rows used the same Room to Play starter. The 3.57 build for that comparison uses ACID_PAL_ROOM instead of ACID_PAL_RECALL. Its timing command omits ACID_PAL_MEMORY. The observed fall from 20 events to 7 is a small sample with a large outlier. It cannot establish a lasting improvement. A 3.57 Room to Play pass with no browser underruns still reported a forward graph jump of 2,048 frames.

A separate minimal worklet with no studio or synth reported 0 / 2 / 1 browser underruns during 15-second windows at 256/256, 256/512 and 512/512 requested graph/output frames respectively. The clock test cannot attribute any particular failure to the engine, UI or host.

The worklet now remembers the last 16 runs of continuous graph time. An input delivered after a clock jump can still land on the right swung step. The transport never seeks. Timing exports separate forward and backward graph distances from output underruns. Slow status reports and browser underruns temporarily halve the routine panel redraw rate, keeping status polls, the cursor and human controls independent. See ADR 0074 for the precise rules.

The isolated Node worklet stress run used both voices, Space, Memory, control bursts and a simulated contiguous graph clock. Each size produced identical PCM and the same 106,941-byte take. These wall times include host scheduling and do not measure device delivery.

| Frames | Blocks | Budget ms | P99 ms | Max ms | Over budget |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 128 | 6144 | 2.667 | 1.071 | 4.053 | 9 |
| 256 | 3072 | 5.333 | 2.900 | 6.649 | 2 |
| 512 | 1536 | 10.667 | 5.883 | 34.055 | 2 |

The Timing folder also includes the first stress run without a graph clock, the recording pass and the raw browser reports. Dedicated audio hardware, physical MIDI latency and TB-303 listening validation remain outstanding. Native Mac work stays deferred.
