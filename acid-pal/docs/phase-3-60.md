# Countercurrent · ACID PAL 3.60

## Listen

Play **Countercurrent.mp3** for the full two-minute performance. Listen for a high sliding question, a low answer and a gradual stretch into different octaves. The breakdown keeps two short notes. As the filter opens again, the high line comes back exactly as it started.

| Time | Bar | Listen for |
| ---: | ---: | --- |
| 0:06.76 | 5–6 | The high figure from saved bar 9 calls. The lower figure from bar 49 answers. |
| 0:13.52 | 9 | The busy figure from bar 34 takes over at the first peak. It returns with Echo in bar 13. |
| 0:27.04 | 17 | The breakdown reduces bar 21 to D2 and D3. |
| 0:33.80 | 21 | The original sliding hook returns. |
| 0:40.56 | 25–26 | Both sides of the conversation add echoes. |
| 0:47.32 | 29–30 | Glide changes the approach to the final notes. |
| 0:54.08 | 33–34 | The two lines stretch apart in octaves. |
| 1:00.85 | 37, 41 | The peak figure goes through its own Glide and Octave variations. |
| 1:14.37 | 45, 49 | Another two-note break, then the lead. |
| 1:27.89 | 53–54 | The opening exchange returns intact. |
| 1:41.41 | 61, 65 | Final breakdown and return. |
| 1:54.93 | 69–70 | Last exchange with echoes. |

The original AP-001 jam uses 72 bars at 142 BPM and 52% swing. The square-wave player is scripted. Astra's local Rust conductor follows those notes through Hypnotic, Psychedelic and Peak Time. The two performances use the same source history, backing, 268 MIDI messages, 5,760 control updates and 2,958 mixer changes. A uses Lead Only. B uses four figures. Each version responds to 27 player calls. B adds six exchanges between remembered motifs, five peaks, three breakdown fragments and three literal returns.

## Compare

**Countercurrent A-B.mp3** starts with a short player solo. Each pair plays A then B with a quarter-second gap. The WAV excerpts measure −23 LUFS within 0.03 LU each before encoding. The full prints and studio projects keep their dynamics. Both 24-bit mono WAVs use the same −3 dB trim. A measures −25.43 LUFS and −3.36 dBTP. B measures −24.68 LUFS and −3.12 dBTP.

| Passage | A starts | B starts | What changes |
| --- | ---: | ---: | --- |
| Dialogue | 0:01.94 | 0:05.57 | The two remembered voices trade bars. |
| Peak | 0:09.20 | 0:12.83 | The sliding hook gives way to a busier 13-attack line. |
| Breakdown | 0:16.46 | 0:20.09 | Four low notes give way to two notes an octave apart. |
| Octaves | 0:23.72 | 0:27.35 | The two motifs answer one another in different registers. |

For an interactive comparison, open **Chain-3.60.html** in a current browser. Press **Open** and select **Countercurrent-Dialogue.history.json**. Press **Play A/B** in Moments and use the A and B keys to switch while the same two bars loop. Esc stops. Peak, Breakdown, Return and Octaves have their own files. Return compares the single motif's developed echo with the repertoire's literal lead in bars 21–22. Each project opens undecided. To keep your vote, hear each side for at least 0.4 seconds without switching, stop, choose Prefer A or Prefer B, then use History → Save History. Open either full take JSON for Replay.

## Jam with Astra 6.3

1. Start the studio fresh. Use **History → Load Pick** to borrow **Repertoire.history.json**. Close History. This demo history contains five moments from Afterimage. The four comparisons are scripted and labelled `demo`. Your current song and journal remain intact.
2. Choose **Repertoire · 4** or **Lead Only** in Moments. Press **Use Memory**. You can change the selection until you arm the input.
3. Press **Rec → Live Evolve → Direct → Space → Memory → Develop → Keys**. A MIDI input also works. Space and Develop are optional. Leave bars 4–6 clear for the opening exchange. The lit slot, source bar and role identify the sounding motif. Lead Only waits until bar 9 for its first opportunity.
4. Play over a call to interrupt the answer. Repeat a melodic bar on the same grid, even transposed, to take over the jam. It needs at least three attacks and two different pitches. The conductor also respects held notes, early pickups, manual cues and written gaps. Breakdown and peak times depend on your playing.
5. Press **Keep Bar** on a favourite response. Wait for the bar to end and press **Stop**. Save History to carry the version forward. **Forget** resets the live memory. **Drop Pick** releases borrowed material. **Clear Pick** withdraws a vote in the original history.

For your own set, compare different favourite versions of equal length, tempo and sample rate. Each pair contributes one explicit choice. Astra takes up to four distinct playable figures with more wins than losses. Net wins, total wins and the latest win determine their order. Transposed or re-articulated copies share one slot. The top two trade phrases. With four figures the lighter of the remaining two supplies the breakdown, and the busier one owns the peak. A literal return leaves the variation cycle intact. See [ADR 0077](adr/0077-motif-repertoire.md) for the two- and three-figure rules.

In the local MCP server, request `jam_context` with `memory` enabled. Inspect `memory.motifs` for the ranked recordings and `memory.favourite` for the lead. The reviewer filter applies before ranking. Listening choices grant no approval. MCP has no voting tool and receives no live audio.

## Reproduce

From Source/acid-pal, use the Rust toolchain with wasm32-unknown-unknown, Node 24, installed player dependencies, Python, FFmpeg and Playwright with Chromium. Use fresh output directories. Repertoire.history.json is at the archive root.

```sh
export ACID_PAL_REPERTOIRE="$(realpath ../..)"
export ACID_PAL_COUNTERCURRENT=/tmp/countercurrent-360
export ACID_PAL_DIST=/tmp/countercurrent-360-studio
cargo build --locked --release --features arrangement --bin acid-pal --example countercurrent
target/release/examples/countercurrent "$ACID_PAL_REPERTOIRE" "$ACID_PAL_COUNTERCURRENT"
python3 tools/countercurrent.py "$ACID_PAL_COUNTERCURRENT"
cargo test --release --locked --features arrangement --lib --bin acid-pal --test allocations --test arrangement --test mcp --test history --test song_review --test punch
cargo clippy --locked --features arrangement --all-targets -- -D warnings
cargo clippy --locked --features session --lib -- -D warnings
cargo fmt --all -- --check
cd player
npm run chain
node moment-demo.mjs
node --test midi-input-test.mjs personality-test.mjs scene-merge-test.mjs history-test.mjs chain-test.mjs
ACID_PAL_GALLERY_CHECK=1 python3 check_song_history.py
ACID_PAL_REPERTOIRE_CHECK=1 python3 check_song_history.py
ACID_PAL_REPERTOIRE_CHECK=lead python3 check_song_history.py
```

The input journal contains the complete source recording. To regenerate the scripted picks independently, build the studio, set ACID_PAL_AFTERIMAGE to the 3.59 render folder and ACID_PAL_REPERTOIRE to a fresh, empty directory. Run `node repertoire-demo.mjs` from player. Each new journal gets fresh IDs. Use the supplied history to reproduce the exact cue IDs.

## Verification

178 Rust release tests and 75 Node tests passed, including previous performance fixtures. Formatting, strict Clippy and the Effect Knobs TypeScript build passed. The tests cover reviewer filtering, duplicate and transposed motifs, withdrawals, ranking ties, interrupted answers, manual cues, held notes, pattern capacity, live takeover, Forget and allocation-free performance.

All 5,841,127 samples per performance matched across native Rust and WebAssembly at 24-bit precision. Both take files matched byte for byte. Native replay checked 512-frame blocks. WebAssembly generated the music again with varying blocks of up to 509 frames. Three independent Countercurrent runs agreed on all 20 output files. The 20 Afterimage outputs also reproduced byte for byte.

Muted Linux Chromium opened all five comparison projects, switched sides with the keyboard and exported the histories unchanged. In a new session it borrowed four motifs, recorded the first question and reply from the exact saved rows, checked the controls at widths from 390 to 1,180 pixels and tested Forget. Loading the source and choosing the route preserved the destination journal. Recording left the backing score unchanged.

Lead Only recorded the original hook once at bar 9 with the same backing. All three muted recording checks ran at 48 kHz with 512-frame blocks. None reported a graph jump.

| Recording | Blocks | Underruns |
| --- | ---: | ---: |
| Repertoire while other builds and renders ran | 1,018 | 5 |
| Repertoire, isolated | 1,033 | 1 |
| Lead Only, isolated | 1,460 | 4 |

**The zero-underrun target remains open.** These short runs have different durations and UI actions. They cannot establish a performance difference between modes or verify delivery on an audio device. The Timing folder includes the browser reports. Physical MIDI, audio hardware and TB-303 listening checks remain outstanding. Native Mac work stays deferred.
