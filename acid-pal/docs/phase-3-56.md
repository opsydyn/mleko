# Room to Play · ACID PAL 3.56

Start with **Space-AB.wav** or **Space A-B.mp3**. At 0:00 Astra plays its usual Direct replies. At 0:13.77 the same eight bars return with Space enabled. Listen for the held A in the last few seconds of each pass. In the second pass Astra steps out for bar 31. Both excerpts measure −22.99 LUFS before MP3 encoding.

**Room to Play.mp3** and **Room-to-Play.wav** contain the full 81-second performance. For a hands-on comparison, open **Chain-3.56.html** in a current desktop browser. Choose **Open** and select **Room-to-Play.take.json** or **Space-Off.take.json**. Press **Replay** and try the mute and solo buttons. **Follow Take** clears your temporary mix changes. **Buffer** prepares the complete recording before playing it. The HTML starts with an editable backing for your own jam. **Take 01** still opens Pressure Chain.

## Play a duet

1. Open **Duet Mix** if the two strips are folded. Green controls shape Astra's sequenced line. Amber controls shape the player's square-wave voice. Each has cutoff, resonance, envelope modulation, decay, accent, level, mute and solo. **Reset Mix** restores the player patch, levels and routing. The original **Reset** releases Astra's five knobs back to automation.
2. Press **Rec** or **Play**, then **Live Evolve**. Choose **Direct**, enable **Space**, then press **Keys**. Space is off by default. To change it while playing, turn input **Off** and select the new setting before rearming.
3. Try **A S D F G H J K** for C2, D2, E♭2, F2, G2, A♭2, B♭2 and C3. Hold **Shift** to accent. Overlap two notes to slide and release the newer key to glide back. Alternatively, click **MIDI In** in a secure Web MIDI browser, grant input access, choose a controller with **Next** and press **Arm**. Use notes 12–96. Velocity 96 and up gives an accent.
4. Repeat a short figure across several bars. The local Astra policy protects the occupied steps from the most recent call and familiar positions heard in both preceding calls. Denser playing shortens the response. Holding a note through a downbeat protects the first beat. Continue holding through another downbeat with no new attacks and Astra can leave you a whole bar. The Space readout counts the sixteenth cells cleared in that bar.
5. Try both solos. One solo isolates the selected line. Both solos rejoin the two lines. Mute always wins on its own strip. Muting the player keeps the input active so you can hear the reply alone. Fills, queued turns, slide safety and pattern capacity retain priority. **Forget** releases the player and clears learned phrases. **Cut Queue** ends guidance.
6. Use **Stop → Save Take** to keep both voices, the performed pattern order, automation and mixer changes. A saved score or sequenced MIDI file contains Astra's notes. The mix and the player's input live in the take. The WAV carries the audible mix. Mixer setup before playback is local to the open studio. Recording captures that starting setup. A control punch preserves the mixer and player tracks. Use this build to open the new takes because older strict readers may reject the mixer field.

Astra 6.3 uses the local Rust policy for live timing. No model receives audio, MIDI or the device name. Space makes a downbeat decision from what you played. It cannot predict an unexpected new note later in the same bar. Exchange retains the original single-voice call and answer with Space disabled.

## Listening map

The demo uses a scripted player and 48 bars from an original arrangement of AP-001's *The Harmonica*. It runs at 142 BPM, 52% swing and 48 kHz. Each pass uses the same 500 MIDI events, 3,840 updates to Astra's panel and 1,673 recorded mixer changes across all eleven additional lanes. The two takes have identical input, automation and mixer logs. Astra received 33 calls. Space removed 130 occupied sixteenths from replies and 11 more from the written row under a sustained A.

| Start | Bar | What to listen for |
| --- | ---: | --- |
| 0:02 | 2 | The player solos the square patch. |
| 0:03 | 3 | Astra answers the first call with four fewer occupied cells. |
| 0:14 | 9 | The player mutes as the saw opens up. |
| 0:27 | 17 | The first breakdown brings the filter down. |
| 0:29 | 18 | Astra mutes for a bar. |
| 0:34 | 21 | A familiar motif comes back. |
| 0:41 | 25 | The eight-bar listening comparison starts here. |
| 0:49 | 29 | The player's A enters late in the bar and stays held across two downbeats. |
| 0:51 | 31 | The player gets the bar as a new run starts. |
| 0:54 | 33 | Astra solos at Peak Time. |
| 1:01 | 37 | The second breakdown relaxes the phrase. |
| 1:08 | 41 | A final return leads into the close. |

The original mono 24-bit renders preserve a common −3 dB trim. Space off measures −26.05 LUFS integrated and −2.73 dBTP. Space on measures −27.51 LUFS and −2.77 dBTP. The short comparison uses one fixed gain per excerpt and a quarter-second gap. See **Listening.json** for gains and freed steps, **Cues.json** for the main pass and **Space-Off.cues.json** for the reference.

## Reproduce

Use Source/acid-pal, the repository Rust toolchain with wasm32-unknown-unknown, Node 24 with the player dependencies, Python 3.11+, FFmpeg and Playwright with Chromium. Render to a new directory. The standalone HTML needs no build tools.

```sh
cargo build --release --locked --features arrangement --bin acid-pal --example room_to_play
target/release/examples/room_to_play /tmp/acid-356
python3 tools/room-to-play.py /tmp/acid-356
cargo test --release --locked --features arrangement --lib --bin acid-pal --test allocations --test arrangement --test mcp --test history --test song_review --test punch
cargo clippy --locked --features arrangement --all-targets -- -D warnings
cargo clippy --locked --features session --lib -- -D warnings
cargo fmt --all -- --check
cd player
export ACID_PAL_ROOM=/tmp/acid-356
export ACID_PAL_DIST=/tmp/acid-356-studio
npm run chain
node --test midi-input-test.mjs personality-test.mjs scene-merge-test.mjs history-test.mjs chain-test.mjs
node stress-worklet.mjs --space
ACID_PAL_MIX_CHECK=1 python3 check_song_history.py
ACID_PAL_MIDI_TIMING=1 ACID_PAL_SPACE=1 python3 check_song_history.py
ACID_PAL_MIDI_TIMING=1 ACID_PAL_SPACE=1 ACID_PAL_SMALL=1 python3 check_song_history.py
ACID_PAL_MIDI_TIMING=1 ACID_PAL_SPACE=1 ACID_PAL_SMALL=1 ACID_PAL_ECO=1 python3 check_song_history.py
```

## Linux checks

The selected suites passed 151 Rust and 57 web tests. The web total includes the existing 3.51–3.55 demo fixtures. Formatting, TypeScript and strict Clippy passed. Rebuilding the 3.54 and 3.55 demos reproduced all ten original source, cue, take and audio files byte for byte. Tests exercise every nonempty sixteenth occupancy mask in each personality and verify that removed notes leave valid ties and slides. The measured input, downbeat, mixer, capture and replay paths had zero heap operations in the Rust callback tests.

For each new pass the offline Rust recording used blocks of at most 128 frames. A 512-frame replay matched all 3,894,085 float samples. A separate WebAssembly pass took the same controller packets, Astra gestures and mixer changes in chunks up to 509 frames. It matched the native take bytes and the complete listening WAV after the same trim and 24-bit rounding.

### Render budget

The Node stress test held the player across overlapping notes, enabled Space, and sent sixteen rapid changes to each of sixteen controls every 8,192 frames. The worklet kept the last target per control and processed all active lanes in one render call. Every block size produced the same audio and serialized take. See Timing/space-stress.json.

| Frames | Budget | Median | 99th percentile | Maximum | Over budget |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 128 | 2.67 ms | 0.14 ms | 0.99 ms | 4.45 ms | 9 / 6,144 |
| 256 | 5.33 ms | 0.29 ms | 1.46 ms | 4.41 ms | 0 / 3,072 |
| 512 | 10.67 ms | 0.64 ms | 2.67 ms | 5.83 ms | 0 / 1,536 |

### Browser delivery

Each series used muted Chromium and eight bars per pass. Live Evolve ran throughout. The first and last passes ran unarmed. In the two middle passes the script selected Direct with Space, played overlapping A and F keys in bars 2 and 5 and held F across each answering downbeat. These use longer holds than the earlier 3.55 timing script. Compare the actual block sizes, browser underrun counts and graph continuity in Timing/space-timing.json and Timing/space-256-timing.json.

| Worklet size | Output request | Unarmed | Space | Space | Unarmed | Graph jumps | Lost time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 512 | 512 | 3 | 6 | 0 | 1 | 1 | 106.7 ms |
| 256 | 256 | 0 | 0 | 3 | 0 | 1 | 30.0 ms |
| 256 Eco | 512 | 0 | 4 | 0 | 0 | 1 | 42.7 ms |

The four middle columns count browser underruns per pass. The two rightmost columns sum each series. Eco here requests 512 frames of output buffering and reduces display updates. See Timing/space-256-eco-timing.json. A request for a particular block or output size cannot set the physical device latency.

The separate recording test checked all eleven new controls, learned replies, simultaneous monitoring, a temporary override, Follow Take, and score and take preservation. It checked layout at 390, 780, 940 and 1180 pixels. The initial run reported eight underruns during recording and zero on replay. The final run reported three during recording and two on replay. These checks included resizing and a screenshot. See Timing/first-mix-timing.json and Timing/mix-timing.json.

**Reliable playback at 512 frames or less remains open.** These short virtual-device passes show variability despite the isolated render budget. They cannot establish a preferred physical buffer size or the cause of the dropouts. A physical controller, interface loopback test and extended device run are still needed. Native Mac work remains deferred. See the [design decision](adr/0073-space-mixer.md) for the mixer rules, timing and take format.
