# Phase 3.26 · Record a jam

## Listen

Start at low volume. Recorded-Jam.wav is a 16-bar, 142 BPM mono performance at 48 kHz. The Rust sequencer plays Ghost on bars 2–5, Slingshot on 7–10 and Rattler on 12–15. Listen for the original line on bars 1, 6, 11 and 16. The filter opens through the middle while resonance and accent move independently. These are scripted launches of the existing Jam 01 replies. No external model is needed.

Open Chain-3.26.html locally. Choose **Open** and load Recorded-Jam.take.json, then **Replay** for the exact gestures. The WAV is a 24-bit listening copy. The sample comparison uses the unquantized engine output.

For an editable version, open Recorded-Jam.history.json. Bars 2–15 have been promoted. Open **Versions**, go one version older to **Session**, confirm **Restore** and use **Replay** to hear the captured performance again. Restore creates a new entry.

## Play your own pass

1. Load Jam-01.history.json and press **Rec**. Launch replies with the three buttons. Queue several or use Cut Queue to return to the written line after the current bar.
2. Turn the five performance knobs and press **Stop**. **Save Take** exports the exact pass. The take includes the partial final bar and release.
3. Select complete bars with **In** and **Out**. **Promote** saves the active take and any alternate in History, then makes a new editable song version. The active side supplies the notes and the held values at each selected downbeat. Between-beat movements remain in the take. The score interpolates between written points, so transitions into and out of a selection can sound different.
4. Use **Save History** to keep both versions outside this browser. Saving just a score omits the original performance. Promotion does not accept a proposal or award listening credit.

The bank holds 64 patterns. A queued answer must fit together with earlier queued bars. Repeated notes with identical timing and articulation reuse a slot. Cancelled bars consume no slots. Locked songs, partial selections and invalid slide transitions cannot be promoted.

## Reproduce

Build the CLI with `cargo build --release --locked --features arrangement` for histories containing promotion records. Build the player from the player directory with `npm run studio` and `node chain.mjs`. With a fresh output prefix run `node record-live.mjs Jam-01.history.json Recorded-Jam`. It checks all twelve reply bars, replays at 509 frames after recording at 256, compares every sample and reopens the promoted history. The raw .f32 file is mono float32 at 48000 Hz.

The Chromium test uses ACID_PAL_RECORD pointing to Jam-01.history.json and ACID_PAL_BIN pointing to the arrangement CLI. Run `python3 check_song_history.py` from player. Hardware timing at 512 frames or below and physical TB-303 calibration remain open. Mac-specific work is deferred.
