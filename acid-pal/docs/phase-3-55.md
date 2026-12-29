# Direct Duet · ACID PAL 3.55

**Three-Views.wav** plays the same three bars three times. Listen for the player's square-wave slides at 0:00, Astra's saw-wave responses at 0:05.32 and the two lines together at 0:10.64. The excerpts measure −23.00, −23.03 and −23.00 LUFS respectively. The continuous demo runs 1:14 in **Direct Duet.mp3** and **Direct-Duet.wav**.

To play the recording through the instrument, open **Chain-3.55.html**, press **Open**, select **Direct-Duet.take.json** and press **Replay**. The studio starts on the 44-bar backing so you can also play your own take straight away. **Take 01** still loads the earlier Pressure Chain exercise.

## Play now

1. Press **Rec** or **Play**, then **Live Evolve**. The input strip opens with **Direct** selected. Starting the transport by itself leaves input off.
2. Choose **Keys** and play **A S D F G H J K** for C2, D2, E♭2, F2, G2, A♭2, B♭2 and C3. Hold **Shift** for an accent. Overlap keys to slide. Release the most recent key to glide back to the previous held note.
3. To use a hardware keyboard, switch input **Off**, click **MIDI In**, allow MIDI access, choose a device with **Next**, then press **Arm**. Use a current desktop Web MIDI browser such as Chrome or Edge. Serve the extracted files on localhost if the browser restricts local files. No permission is needed for Keys.
4. Play into bar 2. Your square-wave voice plays as soon as the worklet can render it. **You** shows the held note. Keep playing through **Astra Reply** on bar 3. Leave a bar open to hear how the sequenced line changes. Repeat a figure and change the accent or overlap. Watch **Pulse**, **Accent** and **Legato** as the eight-call memory develops.
5. Turn the five knobs to shape Astra's voice. The player's patch stays fixed. The default balance rises to 54% player and 46% sequencer while you play. It returns to the full sequencer level on release. **Forget** releases held notes and resets the learned style while keeping the input armed. **Off** disconnects. **Cut Queue** ends guidance. **Stop → Save Take** saves both voices.
6. To trade turns on a single voice, choose **Exchange** while disarmed and re-arm. The 303 plays the captured call the next bar and answers one bar later if you leave space. This is the [3.54 workflow](phase-3-54.md).

The player has last-note priority across channels 1–16, MIDI pitches 12–96 and accents from velocity 96. A zero-velocity note-on releases its key. The grid shapes the reply. It does not quantize the monitor. Two attacks on the same grid cell leave the later attack in the learned row. Manual fills, reserved responses, unsafe slide entrances and a full bank can skip an answer. The performer can keep playing through the last bar.

Astra's live response is the local Rust policy for Astra 6.3. The instrument sends no controller stream, permission, device name or audio to a model. A recorded take retains the performed note events, including MIDI channel, and five control lanes. A saved score and score MIDI file carry the sequenced part only. Keep a **Save Take** copy for the duet. The full WAV and section exports include both voices. Older strict readers can reject the new optional monitor track. A take without direct events keeps its previous representation.

## Hear the interaction

The demo uses original scripted controller input over a new order of AP-001's *The Harmonica*. At 142 BPM with 52% swing, every one of the 21 calls prompted a response in the following bar. Nine of those bars carry fresh playing over the response.

| Time | Bar | Listen for |
| --- | ---: | --- |
| 0:02 | 2 | The backing rests while the player introduces the hook. |
| 0:03 | 3 | The first Hypnotic reply lands. |
| 0:08 | 6 | The player overlaps a response as the route heads toward Psychedelic. |
| 0:15 | 10 | Both parts climb toward Peak Time. |
| 0:27 | 17 | The first breakdown opens space for the shorter call in bar 18. |
| 0:34 | 21 | The original figure returns. |
| 0:54 | 33–35 | Three successive overlapping turns supply the listening comparison. |
| 1:01 | 37 | The second breakdown drops the energy. |
| 1:08 | 41 | The earlier motif returns for the close. |

The full 48 kHz mono 24-bit prints share a −3 dB trim. The mix measures −24.68 LUFS integrated and −3.17 dBTP. **Player.wav** and **Astra.wav** are pre-mix solos. The moving balance in the performance means adding them at unity will give a different result. **Cues.json** contains the 234 input messages, 3,520 control updates and a bar map. **Listening.json** records the levels and comparison gains. The recording stores 9,182 actual control changes.

## Reproduce

From Source/acid-pal, use the project Rust toolchain with wasm32-unknown-unknown, Node 24, installed player dependencies, Python 3.11+, FFmpeg and Playwright with Chromium. Use a new directory for the render. The standalone HTML needs none of the build tools.

```sh
cargo build --release --locked --features arrangement --example direct_duet --bin acid-pal
target/release/examples/direct_duet /tmp/acid-355
python3 tools/direct-duet.py /tmp/acid-355
cargo test --release --locked --features arrangement --lib --bin acid-pal --test allocations --test arrangement --test mcp --test history --test song_review --test punch
cargo clippy --locked --features arrangement --all-targets -- -D warnings
cargo fmt --all -- --check
cd player
export ACID_PAL_DUET=/tmp/acid-355
export ACID_PAL_DIST=/tmp/acid-355-studio
npm run chain
node --test midi-input-test.mjs personality-test.mjs scene-merge-test.mjs history-test.mjs chain-test.mjs
node stress-worklet.mjs --direct
ACID_PAL_MIDI_CHECK=1 ACID_PAL_DIRECT_CHECK=1 python3 check_song_history.py
ACID_PAL_MIDI_CHECK=1 python3 check_song_history.py
ACID_PAL_MIDI_TIMING=1 python3 check_song_history.py
ACID_PAL_BUFFER="$ACID_PAL_DUET"/Direct-Duet.take.json python3 check_song_history.py
python3 check_chain_isolation.py "$ACID_PAL_DIST"/ACID-PAL-Chain.html "$ACID_PAL_DIST"/isolation.json --periods 512 --modes engine clock
```

## Verification on Linux

The selected release suites passed 140 Rust tests and 53 web tests, including the earlier demo fixtures from 3.51–3.54. The web count depends on which demo folders are configured. TypeScript, formatting and strict Clippy passed. Checks include zero heap operations on measured audio paths, immediate playing without UI polls, cancellation, held keys, full recording storage, lane punches, replay at 44.1 and 96 kHz and a sample comparison of the exported duet WAV. Chromium also opened the complete take, cancelled preparation, restarted buffered playback and reached the last frame with the take bytes unchanged.

The script draws each input from a local note sequence. No physical device was connected. Two complete renders produced identical starter, cue, take and waveform files. Rendering in blocks up to 128 frames and replaying at 512 matched all 3,569,577 float samples. Repeating the input and control events in WebAssembly with blocks up to 509 frames reproduced the native take bytes and every listening WAV sample after the same gain and rounding.

The first scripted attack reached the renderer at frame 86,544. The first nonzero 24-bit sample in the player's solo was frame 86,558, 14 samples later. That measures the synth onset after dispatch. A real keyboard adds input, browser dispatch, audio block and output latency.

### Rendering budget

The offline worklet stress pass held the monitor open across overlapping notes, posted 80 knob updates per burst and exercised the transferable status packet. It checked identical PCM and take bytes at all three sizes. These measurements time the processor call in Node. They exclude device delivery and main-thread input latency. See Timing/direct-stress.json.

| Block | Budget | Median | 99th percentile | Maximum | Calls over budget |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 128 | 2.67 ms | 0.14 ms | 0.55 ms | 6.49 ms | 7 / 6,144 |
| 256 | 5.33 ms | 0.30 ms | 1.17 ms | 3.78 ms | 0 / 3,072 |
| 512 | 10.67 ms | 0.66 ms | 2.00 ms | 10.51 ms | 0 / 1,536 |

### Delivery at 512 frames

The browser ran muted. Four eight-bar passes used Live Evolve at a fixed viewport, stopping on entry to bar 9. Keys played two figures on the middle two passes. All four used actual 512-frame blocks at 48 kHz and reported zero graph frame jumps. Chromium reported underruns in every pass. See Timing/direct-timing.json.

| Run | Keys | Browser underruns | Reported lost time |
| ---: | --- | ---: | ---: |
| 1 | Off | 1 | 10.7 ms |
| 2 | Direct | 2 | 21.3 ms |
| 3 | Direct | 1 | 10.7 ms |
| 4 | Off | 1 | 10.7 ms |

A second experiment used the 40-second Pressure Chain take. The engine rendered with display updates withheld. A silent worklet then replayed the same telemetry schedule with the same display isolation. Both processed 3,750 blocks of 512 frames and returned 658 readouts. The engine pass reported ten underruns in two groups, totaling 106.7 ms. The silent pass reported zero. Neither pass reported a main-thread long task or cgroup throttling. One pair cannot identify the cause. See Timing/isolation.json.

Separate browser recording checks exercised two simulated ports, filtering, a held note across an answer, unplugging, keyboard accents, Off, Forget, Cut and the captured note data. They resized the UI to 390, 780 and 1180 pixels and took screenshots. An initial Direct check and the final Direct check each reported two underruns. Exchange reported three. These runs include layout and capture work. Their timing files are first-direct-recording.json, midi-timing.json and exchange-recording.json.

**The 512-frame reliability target is still open.** Repeat longer passes on a physical interface with the same MIDI source, measure loopback latency and compare the underrun counters with the monitor active and idle. Physical USB MIDI, device latency and native Mac work remain unverified. The [design decision](adr/0072-direct-duet.md) explains the two clocks, the mix ramps and the bounded recorder.
