# Phase 3.2 · Performance recording

## First take

Open ACID PAL on a Mac with monitoring volume low. The [build guide](phase-3-studio.md#build-on-a-mac) covers the local build and system output requirements. The supplied development app targets Apple Silicon and macOS 13 or later. It is cross-compiled and signed ad hoc. A Mac runtime check and Apple's signature verification are still outstanding.

| Control | What happens |
| --- | --- |
| **Open File** | Open a local score, a Phase 2 score export or a saved desktop take. The score and take load together. |
| **Play** or **Space** | Start the score from bar one with your live oscillator and holds. |
| **Record** or **R** | Play from bar one and capture the five knobs, including holds already set at the start. |
| **Stop** or **Esc** | End the pass with a short fade. During recording this keeps the shorter performance. During WAV export it cancels the render. |
| **Replay** or **T** | Hear the recorded moves and oscillator. Turning a knob overrides its recorded lane temporarily. Press **Hold** to return it to the moving take, or **Reset** to release all five. Your live setup returns afterwards. |
| **Save Take** | Choose a new JSON filename. The file includes the score, oscillator and automation. |
| **WAV** | Render the stored performance as mono 24-bit PCM at its original sample rate. The render runs in the background. Temporary replay overrides are excluded. |
| **Clear** | Press again while **Sure?** is showing to drop the in-memory take. The score and files on disk stay intact. |

After recording, save or explicitly clear the take before loading another file or recording over it. Wave export leaves the JSON marked unsaved. The app asks before closing with unsaved work. Use a fresh name for each export. A failed import keeps the previous score and take.

This records the instrument's control movements. It never opens a microphone or records the system mix. Movement timing follows the actual render clock. If you turn a knob several times before the next audio block, one target may be all the synth hears. Stop includes the fade and cancels future notes at the original frame.

## Listen to Pressure Take 01

Download **Pressure-Take-01.html** and open the file in a current desktop browser. It contains four level-matched masters and the Effect Knobs controls. Press **Play**, jump to bar **05** or **20** and switch **X** and **Y**. Use **1** or **2** to change oscillator. **Reveal** keeps the selected sound playing and identifies the original score and the recorded take.

The same Pressure Evolution notes, slides, accent flags, 144 BPM tempo and 52% swing run throughout. The scripted performance uses all five controls. After four bars of the original score it opens the filter and changes the decay under the accents. The score takes over again at bar 13. Listen for the short, dark passage around bar 20 and the higher cutoff peak around bar 26. The original automation returns at bar 29.

Each one-minute take contains 10,193 applied control changes. The example records in 256-frame blocks, saves the actual targets on the audio thread's frame clock, parses the document and compares every sample of a 512-frame replay. Both oscillator passes matched all 2,880,000 frames at 48 kHz on Linux. For listening, FFmpeg measured the full WAVs and applied a constant gain to each. The app's native export keeps the raw level.

| Master | Integrated loudness | True peak |
| --- | ---: | ---: |
| Saw score | −21.999 LUFS | −3.17 dBTP |
| Saw take | −22.000 LUFS | −3.19 dBTP |
| Square score | −22.000 LUFS | −4.31 dBTP |
| Square take | −22.000 LUFS | −4.26 dBTP |

## Offline rendering

From the directory containing Cargo.toml, run the following with a saved file and a new output path. No audio device or window is needed.

```sh
cargo build --locked --release --features studio --bin acid-pal-studio
target/release/acid-pal-studio --render-take Performance.take.json Performance.wav
```

The versioned format is `acid-pal/studio-take/1`. Its `score` is a validated snapshot including revision and lock state. The separate `wave` is the oscillator heard during recording. `rate` is the original output rate. `stop_frame` is null for natural completion or the frame where a manual stop began. Each entry in `moves` has a zero-based frame, lane index and value. The lane order is cutoff in Hz, resonance, envelope modulation, decay in milliseconds and accent. Normalized controls use 0–1. A null value releases a hold. Changes must be strictly ordered by frame and index, with at most one entry per knob per frame.

Takes support 65,536 changes in one pass. If storage fills, audio and Stop keep working, the incomplete capture is rejected and the previous take remains. For a different playback sample rate, the host converts absolute frame positions and recalculates decay. Exact bit comparison applies at the original rate on the same engine and build. See [ADR 0026](adr/0026-studio-takes.md).

## Verification

Run the following on a machine set up for the [studio tests](phase-3-studio.md#verify-the-build). Reproducing the audition needs Python, FFmpeg, Node, the installed player dependencies and a new output directory. Set `CHROMIUM` to an installed executable if Playwright's own Chromium is unavailable.

```sh
cargo test --release --locked --features studio
cargo build --release --locked --features studio --bin acid-pal --bin acid-pal-studio --example pressure_take
npm --prefix player ci
npm --prefix player/native ci --ignore-scripts
npm --prefix player run studio
python3 tools/studio_take.py renders/take-01
python3 player/check_evolution.py renders/take-01 --take
```

The Rust tests check bit-for-bit recall at 44.1, 48 and 96 kHz, different periods, an early fade, a change on the downbeat, stalled UI, full capture storage, bad documents, manual overrides and callback allocations. They compare the CLI WAV samples with captured audio and cover cancellation and overwrite protection. The browser check compares all four embedded PCM buffers against the matched WAVs, tests blind switching and reveal, and checks narrow layout. On Linux, run `python3 player/check_studio.py` against the native host and private ALSA null device. Repeat with `ACID_TEST_WEBKIT=1` for Playwright WebKit.

On a Mac repeat the [physical timing protocol](phase-3-studio.md#measure-on-a-mac) in Play, Record and Replay at 512 and 256 frames. Use **⌘T** to copy each report. Test opening and saving through the native panels, closing with an unsaved take, cancelling a WAV export, releasing live overrides and losing the output device. These tests remain open. No result here clears the previous xruns or validates physical MIDI or a TB-303.
