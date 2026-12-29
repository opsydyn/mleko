# ACID PAL · Pressure Sections

## Hear the arrangement

Download **ACID-PAL-Chain.html** and open the file in a current desktop browser. Start at low volume. Choose **Song 01** and press **Play**. For a repeating audition, select a section and press **Listen**. Press **Esc** to stop. If local audio is blocked, see [local playback](phase-3-chain.md#first-listen).

Pressure Sections uses the original Pressure bank and the performed order from Pressure Chain. It runs for 24 bars at 144 BPM with 52% swing. The saw voice plays continuously for 40 seconds. In the WAV, each bar is exactly 80,000 mono frames at 48 kHz.

| Section | Bars | Starts at | What to listen for |
| --- | --- | --- | --- |
| Intro | 01–04 | 0.00 s | Cutoff moves from 115 to 244 Hz as the accents come forward. |
| Build | 05–08 | 6.67 s | A four-bar rise opens to 1,210 Hz and falls to 410 Hz. |
| Drop | 09–12 | 13.33 s | Decay shortens as the filter opens farther. |
| Break | 13–16 | 20.00 s | The voice closes down, then resonance climbs. |
| Peak | 17–20 | 26.67 s | The Build cutoff returns over different notes and stronger envelope modulation. |
| Outro | 21–24 | 33.33 s | The last four bars pull the cutoff down to 83 Hz. |

## Shape the song

1. Stop playback. Choose **Sections +** if the section controls are folded away. Select a bar, press **In**, then select the final bar and press **Out**. The shortcuts are **I** and **O**. Both endpoints are included.
2. Cycle the name key through Intro, Build, Drop, Break, Rise, Peak, Bridge and Outro. Choose **Mark**. Sections can touch. If a new span overlaps a label, select the old label and **Unmark** it first. Unmark preserves the music.
3. Press a section key to select its exact range. **Rename** uses the name on the cycle key. **Duplicate** inserts a repeat after the section with all five lanes. The copy still uses the original bank slots. To edit an individual occurrence, **Copy** its pattern into a new bank slot and **Assign** it.
4. **Insert** copies the selected bar's automation for the new bar. It extends that section. **Delete** removes the selected bar and its automation. Later bars move together. **Undo** and **Redo** restore the edit and the previous selection. **Save Score** saves the arrangement with its labels.

Press **S** to show or hide section tools. Use the bracket keys `[` and `]` to select the previous or next section while stopped. On small screens the keys wrap, and long lists scroll vertically.

Scores can contain up to 256 bars. To rework a recorded order, first save the take. Open the saved file and then clear the take to edit its embedded score. Use **To Score** first if you also want its recorded downbeat controls. Keep the take for the full recording.

## Reuse a gesture

1. On **Song 01**, press **05 Build**. The lane key beside the trace should read **Cutoff**. Click the lane key to cycle controls. **Copy Lane** captures the selected control and **Copy 5** captures all five.
2. Choose **13 Break**, press **Paste**, then **Listen**. After stopping, use **Undo** to compare the original break. A shorter destination takes the start of the phrase. A longer destination repeats it. The score interpolates between downbeats, so edits can also change the approach from the preceding bar.
3. **Save** and **Load** in the phrase strip transfer that motion between scores without replacing the open song. The clipboard survives a song change in the current page. Save it before closing. The supplied `Pressure-Rise.phrase.json` holds the four cutoff values 189, 478, 1,210 and 410 Hz.

Copy reads written downbeats. Write temporary knob settings first if you want to capture them. For an unlocked take, choose complete recorded bars. Copy reads the controls on their downbeats, including held values from earlier bars. The [punch guide](phase-3-punch.md#make-the-performance-editable) explains which details remain in the take.

## Mix in a DAW

**Stems ZIP** exports the entire selected score or take. **Loop ZIP** prints just the marked bars. **DAW ZIP** retains its original single-track format. Each export runs locally while playback is stopped. **Stop** cancels an export.

1. Unzip the stem pack. Set the project tempo to the tempo in `Chain.mid`. For Pressure Sections, use 144 BPM and 48 kHz. The MIDI file includes section markers at their musical ticks. Whether the DAW displays them depends on its import support.
2. Place the mono WAVs from `Stems/` on separate tracks, all starting at bar one. Disable warping, normalization, automatic fades and effects for the first check. Use unity gain and identical pan settings. Mute the reference WAV at the root of the ZIP.
3. The stems split one continuous acid voice by section. A two-millisecond crossfade starts at each change. Invert the polarity of the reference and unmute it to check the sum with matching routing. To hear the mix again, mute the reference.

Each file spans the entire performance including silence outside its section. A gap between labels gets an Unmarked file. With no labels, each group spans up to four bars. A stopped take retains the final fade and omits unplayed sections. The MIDI covers the complete arrangement. `Stems.json` records the file names, frame ranges and crossfades. `Bars.csv` records downbeats. Frame ends are exclusive. The combined WAV limit is 512 MiB. For larger sets, use fewer labels or **DAW ZIP**.

## Command line

These examples use the generated Pressure Sections score at revision 23. Pick fresh output paths. The CLI refuses to overwrite an existing file.

```sh
cli=target/release/acid-pal
song=player/dist/Pressure-Sections.json
"$cli" check "$song"
"$cli" phrase "$song" rise.json --first 5 --last 8 --lane cutoff
"$cli" paste "$song" break.json --expect 23 --first 13 --last 16 --phrase rise.json
"$cli" duplicate-section break.json extended.json --expect 24 --first 13
"$cli" section extended.json renamed.json --expect 25 --first 17 --last 20 --name "Second Break"
"$cli" section renamed.json unmarked.json --expect 26 --first 17 --last 20 --clear
```

Omit `--lane` for all knobs. Single lanes are `cutoff`, `resonance`, `env-mod`, `decay` and `accent`. Custom section names accept up to 24 letters, numbers, spaces, hyphens or underscores with no surrounding whitespace. Older builds reject the new section metadata. Scores without labels retain the previous format.

## Verification

Follow the [Linux prerequisites](phase-3-automation.md#verification). Keep the adjacent Effect Knobs and Pleat folders. Run these commands from the package directory with the Rust WebAssembly target installed.

```sh
cargo fmt --check
cargo clippy --locked --all-features --all-targets -- -D warnings
cargo clippy --locked --target wasm32-unknown-unknown --target-dir target/arrangement --lib --features arrangement -- -D warnings
cargo test --release --locked
cargo test --release --locked --all-features
cargo build --release --locked --features studio,arrangement --bins
target/release/acid-pal-studio --self-check
npm --prefix player ci
npm --prefix player run chain
npm --prefix player run test:chain
python3 player/check_chain_pack.py player/dist/Pressure-Sections.zip
python3 player/check_chain_sections.py
ACID_TEST_WEBKIT=1 python3 player/check_chain_sections.py
```

The Python checks need Playwright and local browser installations. The DAW check uses the native renderer and MIDI encoder as independent references. It verifies silence, frame boundaries, the unchanged interiors and signed 24-bit sums in the overlaps. The browser test compares downloaded edits with native edits and the archive with the standalone worker output.

### Results on the Linux build

- The default Rust suite passed 77 tests and restored all 120 demo targets exactly. The release suite with all features passed 154 tests. It skipped 12 checks that require a dedicated JACK graph or server. The chain timing test ran separately below. The allocation probe covered a live cue, capture and hand-off with named sections and pasted automation.
- The 14 chain tests and the original player's 16 tests passed. The two offline studio checks each matched 2,880,000 frames at periods of 512 and 256. The 12 frozen Rust reference files matched all 19,358,895 bytes. The earlier Chain, Ramp, Chain 05–12 and Punch 05–12 archives also matched byte for byte.
- Chromium and Linux WebKit each downloaded a copy of the demo archive identical to the standalone export. Both passed section selection, loop audition, phrase import and export, undo, redo, cancellation and take extraction. Layout checks covered 390, 820 and 1180 pixels. These tests use headless browsers and muted output.
- Rebuilding with Rust 1.101.0, Node 24.22.3, npm 11.19.1, the lockfiles and cached packages reproduced the HTML and 18 example files byte for byte.
- The six aligned parts sum exactly to all 1,920,000 samples in the master. The master matches the native 24-bit render. FFmpeg measured −20.0 LUFS integrated, 4.0 LU loudness range and −0.9 dB true peak. The files retain the synth's output level.

## Timing

Run the [strict and diagnostic probes](phase-3-punch.md#real-time-validation) separately on an idle host. A gap is the interval between consecutive callback starts. The report pairs each gap longer than two periods with its preceding fill before sorting durations. It includes the eight longest such intervals. An xrun is reported independently by the client or server. The counts need not agree.

### Linux measurements

**The real-time target remains open.** The guest has no physical audio device. JACK2 1.9.22 requested round-robin scheduling at priority 10. The host denied it. The real-time priority limit was zero, and locked memory was limited to 8 MiB. The strict test stopped before measuring. The following diagnostic passes used a private dummy driver at 48 kHz under ordinary scheduling. No builds or browser tests were running alongside them.

Each row covers 60 seconds with 35 launches and 14,064 control moves. Buffered copies previously generated samples. Live synthesizes in the callback. Both modes compared all 2,880,000 frames with a 128-frame replay after stopping. Every comparison matched.

| Frames | Callback | Wall p99 | Longest fill | Fills over budget | Longest gap | Long gaps after an on-time fill / all long gaps | Client xruns | Server xruns |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 512 | Buffered | 0.105 ms | 33.035 ms | 1 | 109.816 ms | 6 / 7 | 6 | 7 |
| 512 | Live | 1.722 ms | 12.324 ms | 1 | 106.817 ms | 11 / 12 | 9 | 10 |
| 256 | Buffered | 0.074 ms | 8.223 ms | 1 | 68.542 ms | 18 / 19 | 21 | 21 |
| 256 | Live | 1.173 ms | 78.119 ms | 3 | 82.473 ms | 22 / 23 | 29 | 33 |

All four runs failed. In the 512-frame live pass, the 106.817 ms gap followed a 0.300 ms fill. At 256 frames the longest live gap followed a 0.166 ms fill. Across both modes, 57 of the 61 long intervals followed a fill within budget. The remaining four followed a late fill. Even the buffered case experienced scheduling gaps. These data do not establish which part of the system caused each xrun. Client counts cover the active test and server logs include setup and shutdown.

The next qualifying test needs an audio device at 48 kHz and verified FIFO or round-robin scheduling. Run the same pair on a host with a device-backed JACK server at each period. Retain the server log. Validate physical output and external MIDI timing separately. A physical TB-303 comparison is still outstanding. Native Mac work remains deferred.

### Browser counters under load

The functional browser runs overlapped compilation and other tests. Chromium 156 reported five underruns while recording, ten during replay, two in the printed loop, two in the A/B loop and 34 in the decay punch. Its requested 256 and 512 frame latencies corresponded to reported base latencies of 481 and 512 frames. Linux WebKit 26.5 reported 128 frames of base latency for both requests and provided no underrun counter. Treat missing counts as unavailable. Browser base latency is not proof of the physical buffer size. These checks cover operation, sample accuracy and file compatibility. Use the separate device protocol for live qualification.

One WebKit loop run during compilation timed out waiting for a full sequence of visible bar changes. Its rendered audio matched the expected samples between the two edge tapers. The same test on the same build later observed bars 2, 3, 4, 5 and 2 in order after the other builds finished. The first cycle still skipped a highlight. On this Linux host the visible playhead can lag or skip bars. The release includes the first trace in `Checks/webkit-during-build.log` and the repeat in `Checks/webkit.log`.
