# Afterimage · ACID PAL 3.59

## Listen

Play **Afterimage A-B.mp3** first. The opening bar is the new player's solo. Four pairs follow. In each pair, the only change in the setup is the scripted A/B choice saved in a previous session. A chose the original hook. B chose a version with an accented octave slide at the end. Listen to how that ending shapes the new answers.

| Return | A starts | B starts | What changes |
| --- | ---: | ---: | --- |
| Literal | 0:01.94 | 0:05.57 | The chosen ending returns on steps 12–14. |
| Echo | 0:09.20 | 0:12.83 | The Psychedelic answer also changes the last step. |
| Glide | 0:16.46 | 0:20.09 | Both phrases slide. Listen closely to the approach on step 12. |
| Octave | 0:23.72 | 0:27.35 | Peak Time lifts the tail and changes how the slide starts. |

The nine WAV excerpts measure −23 LUFS within 0.02 LU each before encoding. They use fixed gains, 2 ms edge tapers and a quarter-second gap. The studio plays the actual recorded dynamics.

**Afterimage.mp3** is the complete 60-bar B performance. At 1:09 the player introduces a different figure. A second statement an octave higher tells Astra to follow the new idea. At 1:21 the original lower statement comes back, and at 1:35 Astra answers it with Echo.

## Try a choice

1. Open **Chain-3.59.html** in a current browser. Use **Open** to load **Afterimage-Echo.history.json**. Literal, Glide and Octave also have their own two-bar comparison files.
2. Press **Play A/B** in Moments. Use **Hear B** or the A and B keys to switch. Listen to each for at least 0.4 seconds without switching. Press **Stop A/B** or Esc.
3. Press **Prefer A** or **Prefer B**. The chosen version and its original bar appear beside the controls. **History → Save History** exports the choice, both recordings and the working song. Use **Open** to return to this file later. Save Take and Save Project have different scopes.
4. Press **Use Memory**, then **Rec → Live Evolve → Direct → Memory → Develop → Keys**. Alternatively, arm a MIDI input. You can enable Space before arming. Leave bar 8 and the next downbeat clear. The first return can play in bar 9. Keep playing to give Astra new material.
5. Press **Keep Bar** to mark a response, then stop after the bar ends. The saved moment is a separate version. Compare it with another of equal length and tempo. A different sample rate requires another choice.

To revisit an earlier song's hook inside a fresh Afterimage jam, start the studio and use **History → Load Pick** on **B.history.json**. This borrows the Glide figure from bar 41. **A.history.json** borrows the original instead. These two histories contain scripted demo choices. **Glide.history.json** is the undecided pair that generated them. Loading a pick leaves the current backing and journal intact. Use **Drop Pick** to release a borrowed figure. Borrowed figures expire when you load another song.

## What Astra remembers

A preference compares two favourite versions. Each pair has one current choice, regardless of slot order. Replaying, switching, saving or restoring a passage never counts as a vote. After changing a choice, save History again. A fresh session always starts with Use Memory off.

Astra ranks eligible versions by wins minus losses. A positive balance is required. More wins and then the latest winning decision settle ties. With just one saved favourite you can explicitly play its motif without giving it any votes. A passage can still win a comparison even if it lacks a playable motif.

Astra uses the first melodic bar of the recorded sequencer part within that passage. It needs at least three attacks across two pitches and a self-contained slide ending. Both voices and automation stay in the A/B recording. Only the notes, accents, gates, rests, slides and ties of the chosen sequencer bar become a figure for the new jam. Its tempo and sound come from the new session.

Fresh playing, held notes, reserved cues, written gaps and safe slide landings retain priority. A repeated live figure takes over after two matching statements at the same positions, including transpositions. **Forget** releases live memory. **Clear Pick** withdraws the current pair's preference. The withdrawal stays in the journal alongside the original choice. Neither action approves an arrangement. The local Rust conductor works offline. See ADR 0076 for review, scoring and MIDI details.

## Performance map

Both original AP-001 performances run at 142 BPM and 52% swing on the same Industrial → Psychedelic → Peak Time route. They share 440 MIDI messages, 4,800 control updates and 1,989 recorded mixer changes. The performer is scripted. Each take has 4,867,606 frames at 48 kHz.

| Time | Bar | What happens |
| ---: | ---: | --- |
| 0:13.52 | 9 | The saved figure returns intact. |
| 0:27.04 | 17 | Echo |
| 0:40.56 | 25 | Glide |
| 0:54.08 | 33 | Octave |
| 1:07.61 | 41 | The saved original returns. |
| 1:09.30 | 42 | The player introduces an eight-note figure. |
| 1:12.68 | 44 | The player repeats it higher, with different accents. |
| 1:21.13 | 49 | Both performances quote the player's bar 42. |
| 1:34.65 | 57 | Both develop that figure with Echo. |

Only the rows at 9, 17, 25, 33 and 41 differ. The oscillator and filter carry their earlier state forward, so matching notes later in the song can still produce different samples. The full mono 24-bit prints share a −3 dB trim. **Afterimage-A.wav** measured −25.86 LUFS and −3.43 dBTP. **Afterimage.wav** measured −25.55 LUFS and −3.54 dBTP. Open either take JSON in the studio for Replay.

## Reproduce

Use Source/acid-pal with the pinned Rust toolchain, wasm32-unknown-unknown, Node 24 and the player dependencies, Python, FFmpeg and Playwright with Chromium. Set PAIRS to the folder containing the undecided Glide.history.json from the archive. Use fresh output directories.

```sh
export ACID_PAL_PAIRS="$(realpath ../..)"
export ACID_PAL_PICKS=/tmp/acid-359-picks
export ACID_PAL_AFTERIMAGE=/tmp/acid-359
export ACID_PAL_DIST=/tmp/acid-359-studio
cargo build --locked --release --features arrangement --bin acid-pal --example afterimage
python3 tools/afterimage-pairs.py "$ACID_PAL_PAIRS/Glide.history.json" "$ACID_PAL_PICKS"
target/release/examples/afterimage "$ACID_PAL_PICKS" "$ACID_PAL_AFTERIMAGE"
python3 tools/afterimage.py "$ACID_PAL_AFTERIMAGE"
cargo test --release --locked --features arrangement --lib --bin acid-pal --test allocations --test arrangement --test mcp --test history --test song_review --test punch
cargo clippy --locked --features arrangement --all-targets -- -D warnings
cargo clippy --locked --features session --lib -- -D warnings
cargo fmt --all -- --check
cd player
npm run chain
node moment-demo.mjs
node --test midi-input-test.mjs personality-test.mjs scene-merge-test.mjs history-test.mjs chain-test.mjs
ACID_PAL_GALLERY_CHECK=1 python3 check_song_history.py
ACID_PAL_PREFERENCE_CHECK=1 python3 check_song_history.py
ACID_PAL_BORROW_CHECK=1 python3 check_song_history.py
```

For manual operation, the CLI accepts `history PROJECT prefer A_ID B_ID a|b|clear --expect HEAD --tip TIP --actor NAME --id OPERATION` with full IDs. The MCP server exposes the ranked figure through `jam_context` with `memory` enabled. Its four tools cannot submit a preference.

## Verification

170 Rust release tests and 72 Node tests passed, including previous performance fixtures. TypeScript, Rust formatting and strict Clippy passed. Tests cover history replay, preference replacement and withdrawal, reviewer filtering, stale inputs, same-bar collisions between historical and live material, invalid packets and allocation-free playback. The stdio MCP test verified the read-only view across a real CLI decision and its withdrawal.

The native Rust and WebAssembly runs matched both take files byte for byte and every 24-bit sample of both full prints. The native replay used 512-frame blocks. WebAssembly varied its block sizes up to 509 frames. Three independent Afterimage renders agreed on all 20 output files. The Long Memory and Second Nature demonstrations each reproduced all 18 original files. The gallery creates new project IDs on each export and verifies both embedded takes independently.

Muted Linux Chromium opened all four audition projects, switched A/B with the keyboard and exported unchanged bytes. In a fresh browser, a B choice from Glide returned the exact bar 41 row at bar 9 without new notes. The test cleared the live memory, withdrew the saved choice and reopened the journal. A separate test borrowed B, dropped it, loaded A and recorded the original A figure in bar 9 of a different song. Borrowing left the destination history unchanged.

**The zero-underrun goal remains open.** Both web recording checks requested 512 frames at 48 kHz. The first reported one underrun and one 1,024-frame graph skip across 1,563 blocks. The cross-song rehearsal reported three underruns and no graph jumps across 1,445 blocks. See Timing for both reports. These short, muted checks cannot validate hardware delivery. Audio hardware, physical MIDI latency and reference TB-303 listening still need verification. Native Mac work remains deferred.
