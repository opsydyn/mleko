# ACID PAL · Chain Studio

## First listen

Download **ACID-PAL-Chain.html** and open it in a current desktop browser. Start with the volume low. Choose **Take 01** and **Replay** to hear Pressure Chain. The file includes the bank, take, Effect Knobs UI, Rust voice and export tools. It works offline. If local file playback is blocked, place the HTML in its own directory, run `python3 -m http.server 8030 --bind 127.0.0.1` there and open `http://127.0.0.1:8030/ACID-PAL-Chain.html`.

**Pressure Chain** runs for 40 seconds at 144 BPM with 52% swing. A fill interrupts the first repetition at bar 3. Pattern 10 takes over at bar 6, gives way to a one-bar fill and returns. A second latch comes in at bar 15. Listen for the sweep as all five controls move, then the return to score automation at bar 21. The last two fills use slots 18 and 19. The WAV has 1,920,000 mono samples at 48 kHz and 24 bits.

## Try a performance

1. Select **Demo** to load the full 36-bar Pressure Evolution score. Press **Rec**. Playback starts at bar 1, even if you selected a later bar for editing.
2. Choose **Fill** and tap **04** before the next downbeat. The display shows the queued pattern and destination bar. It plays once and returns to the current latch or the written chain.
3. Choose **Latch** and tap **10**. It repeats from the next downbeat. Turn cutoff and resonance. Try a fill while the pattern repeats.
4. Press **Chain** to return at the next bar. Time keeps moving during a latch. **Cancel** withdraws a pending change. The latest valid cue wins. Invalid slides leave the previous cue intact.
5. Press **Stop** or let the song finish. Use **Replay** to hear the performed order and all five control lanes. Choose **Save Take** to keep the performance. Check the download before clearing a take or closing the page.

Each pass has a fixed end. To play for longer, double the arrangement before recording. During Replay, temporary turns override recorded values and expire when replay ends. **Auto** holds the current value and **Hold** releases it. **Reset** releases all five controls. A locked score can play and record control changes. Unlock a working copy before changing the notes or order.

| Key | Action |
| --- | --- |
| Space | Play or stop |
| R / T | Record / replay |
| Esc | Stop playback or cancel export |
| 1–8 | Select or launch the first eight slots on the current bank page |
| Shift + 1–8 | Select or launch the other eight slots |

## Write a chain

Stop playback and clear any attached take to edit. Select a **Bar Chain** position first, then a **Pattern Bank** slot. **Assign** replaces that bar. **Insert** adds a bar immediately after it. **Delete** removes the bar and keeps the slot. **One Bar** replaces the whole order with the selected pattern. **×2** duplicates the current chain. **Undo** and **Redo** keep up to 64 edits. Bank pages A–D hold up to 64 patterns. The order holds up to 256 bars.

Selecting a step reveals its pitch and gate. Use **Acc**, **Slide**, **Tie** and **Rest** to edit the articulation. A slide must lead to a note, including on the boundary back to the first bar. Editing a slot changes every occurrence. To change one repeat, choose **Copy**, edit the new slot and press **Assign**. **Vary** uses a repeatable seed, starting at 303. An edit leaves the old score intact if any transition becomes invalid.

Changing a bar's pattern keeps its position on the automation timeline. Extending the chain repeats the previous timeline. Changing tempo, swing or oscillator updates the editable score. Manual dial movements belong to a recording.

## Files

| Control | Result |
| --- | --- |
| Open | Import a score up to 1 MiB or an ACID PAL studio take up to 8 MiB. |
| Save Score | Download the editable score and its planned order. |
| Save Take | Download a self-contained performance with the actual pattern order, control changes and any early stop. |
| Clear | Press twice to remove the take from memory. Saved files stay on disk. |
| DAW ZIP | Export the attached take if present. Otherwise render the editable score. |

To edit your performed order, **Save Take**, open the downloaded take, then **Clear**. Its embedded score remains. Clearing immediately after a new recording returns you to the arrangement you started with.

Import the WAV at bar one. **Chain.mid** carries the full note order and tempo on channel 1. **Bars.csv** gives sample positions, exclusive end frames and recorded lengths. After an early stop, the WAV ends with a 5 ms fade while the MIDI and score retain the complete order. **Chain.json** reopens for editing. The ZIP includes **Performance.take.json** when exporting a take. Use that file to recover the knob movements.

## Build and arrange

From the `acid-pal` package, use current stable Rust, Node 24 and npm. Keep the sibling `packages/effect-knobs` and `vendor/pleat` directories. Once dependencies are cached the build works offline.

```sh
rustup target add wasm32-unknown-unknown
npm --prefix player ci
npm --prefix player run chain
npm --prefix player run test:chain
cargo test --release --locked --features arrangement
```

The build writes to `player/dist` by default. Set `ACID_PAL_DIST` to an absolute path for a separate output directory. The demonstration is generated by the same Wasm instrument that runs in the browser. The build checks the recorded samples against a replay using a different block size.

The CLI can also write orders. This example repeats four bars twice. It requires revision zero and a fresh output path.

```sh
cargo build --locked --release
target/release/acid-pal arrange compositions/ap-001/pressure-evolution.json eight.json --expect 0 --order 13,13,2,4 --repeat 2
target/release/acid-pal check eight.json
target/release/acid-pal render eight.json eight.wav --evolution
```

## Verification

On Linux with ALSA development files, build the independent CLI renderers. The browser checks require Python Playwright and local Chromium and WebKit installations. Set `CHROMIUM` to use a specific executable. The harness supplies the HTML bytes at a secure localhost origin, permits in-memory worker scripts and rejects external requests. It exercises layouts at 390, 820 and 1180 pixels, records a pass and compares both kinds of export against Rust.

```sh
cargo build --release --locked --features studio,arrangement --bins
target/release/acid-pal-studio --self-check
python3 player/check_chain_pack.py player/dist/Pressure-Chain.zip
python3 player/check_chain.py
ACID_TEST_WEBKIT=1 python3 player/check_chain.py
ACID_TEST_FULL_TAKE=1 python3 player/check_chain.py
python3 player/check_chain_clock.py
```

Choose **512** or **256** while stopped. The browser receives a latency hint. **FR** reports the actual worklet block size and **XR** shows underruns since the start signal. **N/A** means there is no usable counter. Audio requires a 48 kHz AudioContext with AudioWorklet and WebAssembly.

Press **Timing** after stopping to download the last 32 passes on this page as JSON. Each pass includes the mode, requested latency in frames, observed block size range, block count, rendered length, reported latencies in seconds and the browser's underrun counters at start and finish. Missing values are `null`. A worklet block size alone cannot tell you the hardware buffer size. Reloading the page clears these local measurements.

With Linux JACK2 and its development files installed, run these tests separately on an otherwise idle machine. Each test uses a private 48 kHz dummy server. The first two run the Rust chain with 35 cue changes over 60 seconds. They measure callback wall time and compare the captured samples against a 128-frame replay after deactivation. The last two run for 85 seconds each without an audio client. The script exits unsuccessfully on a timing failure.

```sh
bash tools/check-jack.sh --chain 512
bash tools/check-jack.sh --chain 256
bash tools/check-jack.sh --chain 512 idle
bash tools/check-jack.sh --chain 256 idle
```

## Measurements from this build

Pressure Chain has 1,956 recorded control changes and eight cue commands. Rendering at 256 frames and replaying at 509 gave identical floating-point samples. FFmpeg measured −19.9 LUFS integrated and −0.8 dB true peak. The independent Rust CLI matched the web export for all 24-bit PCM samples, MIDI bytes and bar positions.

The Linux suite passed 139 Rust tests with 12 JACK-dependent tests excluded from the normal run. The 16 player tests and four Chain Studio JavaScript tests passed. The full Phase 1 reference comparison matched all 19,358,895 bytes in 12 files. A separate build from a clean directory with cached dependencies regenerated identical HTML, score, take, MIDI, WAV and ZIP files.

The Chromium and WebKit checks compared the entire recorded order with the next downbeat acknowledged for each cue. Both reopened a saved take, exported the performance, replayed it and recovered its order for editing. Both used 128-frame worklet blocks at 48 kHz. WebKit had no underrun counter. One preliminary Chromium recording with a 256-frame request reported an underrun. A subsequent short Record and Replay showed zero. These were headless Linux browser sessions.

Two full Chromium replays of **Take 01** with a 512-frame request reported **13 and 6 underruns** respectively. A separate silent worklet on the same browser build reported zero. Each ran 15,000 blocks and 1,920,000 frames. Both studio runs downloaded a ZIP identical to the build output. Use the WAV for uninterrupted listening. The silent comparison removes both the UI and synth, so it cannot identify which part of playback needs work. The next diagnostic is to measure each separately under the same load.

The Rust timing runs below used JACK2 1.9.22 in synchronous non-real-time mode in a Linux cloud guest. Each captured 2,880,000 frames and 14,064 knob changes. The server also reported that it could not lock memory.

| Frames | Callbacks | 99th percentile fill | Longest fill | Over budget | Longest gap | Client xruns | Server xruns | Replay mismatches |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 512 | 5,625 | 1.692 ms | 14.707 ms | 1 | 69.746 ms | 3 | 4 | 0 |
| 256 | 11,250 | 0.812 ms | 3.247 ms | 0 | 64.452 ms | 16 | 16 | 0 |

**Both timing runs failed.** The client counts cover its connection. The server log includes setup and shutdown. The 256-frame budget was 5.33 ms. Every fill fit, but twelve callback gaps exceeded twice the period. Comparing sample values alone misses those interruptions.

JACK also logged six overruns at 512 and nine at 256 in separate 85-second idle runs. These lasted 7–16 microseconds. The longest server overrun during a live pass exceeded 42 milliseconds. The host can miss a cycle on its own. These tests cannot attribute all the live gaps to the host or establish reliable device performance.

This is an independent web studio. Use score and take files to exchange work with the previous studio. Native Mac development is deferred. Physical output, Core Audio timing, TB-303 comparison and external MIDI timing remain open.
