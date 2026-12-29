# ACID PAL Variations

Download **ACID-PAL-Variations.html** and open the saved file in a current browser. Start with the volume low. The file contains Effect Knobs, a Rust WebAssembly renderer and the AP–001 starter line. Nothing plays until you press **Play**.

For agent proposals, choose **Open** and load a `review-*.acid.json` file. The [Agent review guide](phase-2-mcp.md) covers the listening notes, independent loop matching, keyboard shortcuts and creation of new submissions.

## Hear the difference

1. Press **Play**. Switch **A** and **B** without losing the beat. A is main. B is the proposed merge of the selected take.
2. Press **1**, **2** or **3** to hear another take. Select a numbered step to see both notes and gates. Select it again to return to the legend. Dots mark accents, sloped links show slides and dashes show ties. Amber marks identify changed cells.
3. Use the amber **Bar** button to jump to the next affected bar. **Edit pattern** selects the stored pattern for the next generation. All occurrences of that pattern will change together. The screen follows playback.
4. Drag **Octave**, **Accent**, **Slide** or **Gate**, then press **Generate**. The knobs set how much of the pattern to edit. At zero, that kind of edit is disabled. The same score, pattern, seed and amounts give the same music. Pressing Generate again with unchanged settings advances the starting seed by three. Arrow keys adjust the focused knob.
5. **Approve** selects B and arms the reviewed take. **Merge** commits it to the session's main branch. Changing a dial or choosing another branch clears approval. **Undo** restores the preceding main score as a new revision. **Redo** reverses that restore.

**Space** plays or pauses. **Esc** stops and rewinds. The arrows next to the three takes page through older or newer branches. A conflicting branch is available for listening only. Its B side plays the source. The [branch guide](phase-2-branches.md) covers resolving conflicts and restoring arbitrary revisions with the CLI.

## Two listening examples

The short reel plays A first, then B at **6.761 seconds**. Listen for the higher D at step 7 of the first bar. The glide drops two octaves and continues into the next repeated D. The first attack is shorter. The later accents move the emphasis towards the end of the bar. The second pattern stays unchanged.

For the longer session, choose **Open** and select **Pressure-Evolution-Variations.zip** directly. Press **Play**, then **Bar** to hear the same pattern against three different parts of a 60-second performance. It enters at **1.667 s**, **6.667 s** and **50.000 s**. At any point, switch A/B or choose another take. Rendering a full minute can take a few seconds.

| Project | BPM | Edited pattern | Bars | Frames per side | A / B integrated LUFS | A / B true peak dBTP |
| --- | ---: | ---: | --- | ---: | --- | --- |
| AP–001 starter | 142 | 1 | 1, repeated on pass two | 324,507 | −22.005 / −22.004 | −3.388 / −4.055 |
| Pressure Evolution | 144 | 2 | 2, 5, 31 | 2,880,000 | −22.005 / −22.005 | −3.185 / −3.274 |

Both examples use the Evolution saw, seeds 303–305 and amounts 35%, 30%, 25%, 40%. The measurements are for main and take 303. FFmpeg's EBU R128 filter measured each exported 48 kHz mono 24-bit WAV separately. Each take uses one constant trim. The short reel concatenates the two matched PCM streams.

## Keep a copy

**Save ZIP** downloads the complete local journal, generator settings, scores, measured gain information and the current listening files. Each full WAV has a [channel 1 MIDI file](phase-2-midi.md) with the same score and repeat count. Open a saved ZIP or a v1 score JSON. A score starts a fresh history. Save before opening another project. The file you open stays untouched. Browser storage remembers the latest session when available. Use ZIP backups for anything you want to keep, especially if the panel says **Session only**.

The panel accepts ZIPs up to 96 MiB, a base and journal up to 1 MiB combined, up to 512 operations and at most two minutes of audio per side. Save and reopen the extracted `scores/main.json` to start a new history. An imported project ZIP must contain `branches/base.json` and any numbered entries under `branches/history/`. The CLI reads the extracted `branches` directory directly.

The studio checks that the journal has space for both Merge and one Undo. If a reopened branch lacks that space or changes only patterns outside the playing order, the panel offers the source for inspection and export with approval disabled. At the history limit Redo can be unavailable. A score made entirely of rests plays for its full duration. **UNITY** on the display means the panel applied no gain because it could not measure a loudness target.

## Build and reproduce

From the directory containing Cargo.toml, use Rust with wasm32-unknown-unknown installed and Node.js 22.18 or newer. Keep the sibling packages and vendor directories in the source bundle. The browser test uses Playwright for Python and Chromium. Set CHROMIUM to an installed executable if needed.

```sh
cargo build --locked --release
cargo test --locked --release --features variations --test studio --test transform
cd player
npm ci
npm run variations
python3 check_variations.py
node verify-variations.mjs
node verify-variations.mjs --evolution
```

The build writes the standalone HTML to `player/dist`. The browser test serves only that HTML through a local route in muted Chromium, checks playback, navigation, approval, conflicting edits and import, then saves the starter and Pressure Evolution project ZIPs. The Node tests replay those journals with the native CLI in temporary directories. They compare canonical score bytes, each untrimmed sample at the native 24-bit conversion and both complete matched WAV files. They also compare the MIDI files byte for byte against native export.

On Linux x86-64 with Rust 1.101.0, the native and WebAssembly renders agreed at all 6,409,014 sample positions across these four takes. The browser check used a mocked local origin. Local file policies vary by browser. If opening the downloaded page is blocked, use the [local server instructions](../player/README.md). Live xrun and physical hardware validation [remain open](benchmarks/phase-1-evolution.md#timing-and-xruns).

See [ADR 0020](adr/0020-variation-audition.md) for the variation rules and the frame clock.
