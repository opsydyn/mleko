# Pressure Live

Download the HTML and open it in a current desktop browser. Start at low volume. Press **Demo** for a 40.56-second pass through bars 17–40. Switch **A** and **B** as the same five knobs move. Around 20 seconds into the demo, listen for how each accented note swells after the previous one. The full 48-bar score is available on **Play** from the beginning.

The file contains the score, synthesizer, worklet, Effect Knobs panel and reference waveforms. It uses WebAssembly SIMD for paired oscillators where available and includes a scalar fallback. Playback requires WebAssembly, AudioWorklet and a 48 kHz AudioContext. No install, audio files or network connection are needed to audition the built file. Download the actual HTML before opening it. Chat and file previews can restrict scripts or audio.

For [Chain Studio](../docs/phase-3-chain.md), build with `npm run chain` and check with `npm run test:chain` after installing dependencies and the Rust wasm32 target. The standalone **ACID-PAL-Chain.html** includes the Pressure Evolution bank, a playable example take and its own local export worker. The Rust arrangement feature has a separate target directory.

If your browser blocks local file audio, put the HTML in its own folder. From that folder run `python3 -m http.server 8030 --bind 127.0.0.1` and visit [the local player](http://127.0.0.1:8030/). Stop the server with Ctrl+C.

[Pressure Sections](../docs/phase-3-sections.md) is built by the same Chain Studio command. **Song 01** opens the arrangement. Use **Sections** to mark ranges and copy automation. **Stems ZIP** exports full-length mono files. After building the CLI and the page, run `python3 check_chain_sections.py` and `python3 check_chain_pack.py dist/Pressure-Sections.zip`.

The same build now writes [Pressure Ramp and the loop examples](../docs/phase-3-automation.md). Use `ACID_TEST_LOOPS=1 python3 check_chain.py` for the extra browser checks after building the CLI renderers. The isolation harness is separate from the shipping page.

The [punch and comparison workflow](../docs/phase-3-punch.md) uses the same `npm run chain` build. Run `python3 check_chain_punch.py` after building the CLI with the arrangement and studio features. Use `ACID_TEST_WEBKIT=1` for Linux WebKit. Both tests load the single HTML file through a Playwright route and reject external requests.

## macOS studio

Use **Record**, **Replay**, **Save Take** and **WAV** for [native performances](../docs/phase-3-takes.md). The separate **Pressure-Take-01.html** listening file compares four synchronized, level-matched masters in the browser. Jump to bar 5 or 20 to compare the original score and the scripted knob pass.

The [Mac application](../docs/phase-3-studio.md) shares its web panel controls with Pressure Evolution Live through `voice-controls.ts`. **⌘K** opens the [native performance panel](../docs/phase-3-performance.md). Both panels use `voice-scale.ts` and the Effect Knobs library. The native transport, sequencer and take controls live in `native/deck.ts`. To build both resources here, run `npm ci`, `npm --prefix native ci --ignore-scripts`, `npm run studio` and `npm run test:native`. On macOS, `bash ../tools/build-studio.sh` builds the full app. Keep the embedded page, native JavaScript bundle, badge and licenses inside the app. Standalone browser instruments have independent sessions.

## Agent review

Open **ACID-PAL-Agent-Review.html** to compare the last eight bars of Pressure Evolution. Press **Play** and switch **A** and **B**. Keys **1–3** select Glide, Lift and Punch. **L** switches between the ending and the full take. Approve and merge inside the browser, then save a new ZIP to keep the result.

The updated Variations panel opens `review-*.acid.json` files directly. After building Variations, run `node variations.mjs --review /path/to/review.acid.json` to create an offline HTML with a review already loaded. See the [MCP guide](../docs/phase-2-mcp.md) for the server, authoring example, measurements and tests.

In Agent review and Variations, **Save ZIP** includes a full channel 1 MIDI file alongside each matched WAV. The files keep the existing swing and repeats. See the [MIDI guide](../docs/phase-2-midi.md) for device-specific exports.

## ACID PAL Variations

Run `npm ci` and `npm run variations` here after installing the Rust wasm32-unknown-unknown target. Open `dist/ACID-PAL-Variations.html` to compare and merge seeded branches. See the [listening guide](../docs/phase-2-variations.md) for the controls, project ZIP format, browser tests and native byte comparison. This build has a separate Wasm target directory from Pressure Live.

## Pressure Evolution

Download the standalone HTML and open it in a current browser. Start at low volume. If local file playback is restricted, use the local server instructions above. The two pages have different jobs.

**Pressure-Evolution.html** opens blind. Press Play and switch between **X** and **Y** without changing beat position. The X and Y keys work too. **1** and **2** choose saw or square. **Reveal** labels the chosen voice. **Blind** starts another randomized comparison. Cue **09 Accents** for the repeated hits, **17 Slides** for long connected notes and **21 Peak** for the rising resonance. Scrub on the waveform, pause with Space, rewind with Escape and toggle looping with L. Both voices are matched by one fixed gain per full take. The two exported WAV reels share a separate randomized order. See their Reveal.txt after listening.

**Pressure-Evolution-Live.html** plays the new voice with a single oscillator and filter. Choose saw or square and a latency request before pressing Play. The 60-second score runs once. Turn a knob to override that part of the score. **HOLD** returns the movement to the score, and **RESET** releases all five controls. **STOP** returns to the beginning. Space plays or stops. For a new oscillator or latency request, stop first. The meter shows the synthesized level with the fixed trim. Manual moves change loudness.

The footer shows the browser’s base latency in frames and reported underruns when available. The user's audio device and browser choose the actual buffer. For the calibration and timing results see the [listening guide](../docs/benchmarks/phase-1-evolution.md).

### Build and check Evolution

After the [main build](#build-from-the-acid-pal-worktree), run the following from the Rust package root. FFmpeg with ebur128 measures the masters. Use a new output folder. Pass `--first fitted` or `--first evolution` to reproduce a chosen WAV order.

```sh
cargo build --release --locked
python3 tools/evolution.py player/dist/evolution
cd player
node evolution.mjs
python3 check_evolution.py --full
python3 stress_solo.py --frames 512 --loops 5
python3 stress_solo.py --frames 256 --loops 1
node solo-timing.mjs
node solo-timing.mjs --profile
```

The Python browser checks use Playwright for Python and Chromium. Set `CHROMIUM` to an installed executable if needed. The long stress check instantiates the same audio processor on an isolated test page and sends all five knobs at 25 Hz. Its end-to-end counters come from the browser. The Node commands measure offline CPU cost and profile the single voice. Keep timing trials separate from compilation and parallel playback.

## Compare the two Fitted voices

Download **Pressure-Resonance.html** and open it locally. Set the volume low. Press **Play**. The comparison loops eight bars at 142 BPM. Press **A** for the previous calibration from 06644ef or **B** for the revised resonance and accent. **1** and **2** select saw and square. The four matched masters run from the same clock. Changes crossfade over 8 ms, preserving beat position. Use **Space** to pause, **Esc** to rewind or **L** to toggle looping.

Try **03 Accents** to hear three consecutive hits. **Blind** randomly assigns the two voices to X and Y, which you can still select with the A and B keys. **Reveal** keeps your choice sounding and identifies it. The blind waveform stays fixed for each oscillator. The footer shows base latency in frames and any underruns the browser reported since opening the audio context. N/A indicates unavailable counters.

For live synthesis, open **Pressure-Fit.html** (named **Pressure-Resonance-Live.html** in the release) and choose **Steps → Demo → B Fitted**. Turning cutoff, resonance, envelope modulation, decay or accent overrides just that lane. A in this editor is Direct. Use the matched player for the comparison with the previous Fitted revision.

## Compare

**Pressure-Fit.html** pairs **A Direct** with **B Fitted**. B uses control curves derived from [isolated TB-303 notes](../docs/research/dinsync.md). Press **Play** on a fresh page to follow the [full matched WAVs](../compositions/ap-001/pressure.md#compare-the-hardware-fit) or **Demo** for the separate 24-bar knob performance. Both voices follow the same clock, so switching preserves note and envelope history. Neither uses samples.

In the earlier **Pressure-Live.html**, **Accent** opens on the coupled filter. A retains the direct accent envelope and B also feeds the resonance-dependent sweep into the amplifier. **Filter** compares the original and coupled filters with the same direct accent. Neither bank uses recorded TB-303 audio.

**Blind** gives X and Y a random assignment for one round. Use the A and B shortcuts to swap. **Reveal** names both and retains the sound you were hearing. The reference waveform stays fixed during a blind round. A live meter still shows the actual sample peak.

## Alternate two bars

In **Pressure-Fit.html**, choose **29 Accents**, **Auto A/B** and **Play**. Auto A/B turns on **2 Bars**. The active voice changes at the next loop boundary on the audio clock. The A and B keys still switch immediately. Change oscillator with **1** or **2**. In a blind round the panel shows **Auto X/Y**.

Press **X** or **Auto A/B** again to keep the loop and choose the voice yourself. **2 Bars** turns off both looping and alternation. Cueing a different bar moves the loop. When you record a two-bar take with alternation on, the next pass replays your moves on the other voice. An imported take or the demo repeats over its own length. **Steps** stays on one voice until you switch manually.

Run `node loop-demo.mjs` after building for `dist/Pressure-Loops.zip`. Each folder contains a reloadable take, both oscillators, matched A and B WAVs and gain measurements. With playback stopped, **Load** one of the extracted `Pressure.take.json` files. Select **Auto A/B** and **Replay**. For each take one control changes over the two bars.

| Cue | Control movement | Listen for |
| --- | --- | --- |
| 17 Cutoff | 115 to 1,220 Hz | How quickly harmonics appear during the sweep |
| 29 Accent | 32 to 100% | How the extra brightness follows the rise in level |
| 37 Resonance | 20 to 99% | Bass and ringing during the slide chain |

The short WAVs match each excerpt independently. The live player keeps the full-song trims during performance. You can hear local gain differences between voices. See [timing and loudness measurements](../docs/benchmarks/phase-1-loops.md).

## Listen

| Control | What to listen for |
| --- | --- |
| Cutoff | Shows a nominal value from 40 Hz to 6 kHz. In Fitted, increasing Env Mod also lowers the resting frequency. The envelope and accent sweep can push the filter higher. |
| Resonance | At bar 37, compare the bass under the ringing peak as the cutoff opens. In Pressure-Live choose Filter for the earlier and coupled ladder revisions. |
| Env Mod | Changes the envelope's sweep depth. Try lowering it at bar 29 to expose the accent circuit. |
| Decay | Controls the ordinary filter envelope from 60 to 1500 ms. Accented notes use 74 ms in Fitted and 60 ms in the other voices. Bar 17 has both. |
| Accent | Scales the extra level and filter sweep on accented notes. The first four bars have none. Try the consecutive hits at bar 29. |

- Drag vertically or focus a knob and use the arrow keys. Hold Shift for fine changes. Double-click takes a knob to minimum.
- Green **Auto** follows the score. Turning a knob switches just that knob to amber **Hold**. Press **Auto** to freeze its current value. Press **Hold** to resume automation. **Auto All** or **R** releases all five. Held controls survive cueing and stopping. Replay restores the take’s initial positions. Reloading clears unsaved changes.
- **Space** plays or pauses. **Stop** rewinds. Use **A** and **B** for comparisons, **1** and **2** for saw and square. The filter and wave switches crossfade over 8 ms without retriggering.
- Click or drag on the waveform to jump to a bar. With the waveform focused, Left and Right step by one bar. Cues start with fresh oscillator, filter and envelope state. Play through from the start for exact slide and accent history.
- **Loop** repeats the whole take. **2 Bars** repeats a pair from the current bar. Cueing moves the pair. At bar 48 the pair covers bars 47–48. The short fades at a loop boundary run inside the score duration.
- The waveform is a reference for the selected unedited take. The meter shows the actual mixed sample peak. The whole takes share a −22 LUFS target. Gain trims stay fixed during manual edits and loops, so local level differences remain audible.

On a wide screen the output display includes base latency and the running underrun count when the browser reports them. An increasing count indicates that the browser missed audio deadlines. The count includes all playback in this audio context. Reload the file to start a new session. Base latency excludes some device and system delay.

## Record and export

1. While stopped, choose **29 Accents**, **2 Bars**, then **Rec**. That button starts the transport from the loop downbeat. Dial in more resonance and accent, then release a control with **Hold**. The next pass automatically replays those movements. With looping off, recording runs to the end of the score. **Finish** ends it early.
2. Press **Replay** to start the stored pass again. Turn one knob to override it for this pass only. Switch oscillator or bank at any time. **T** records or finishes and **P** plays the demo or last take.
3. Pause, reveal a blind round if necessary and press **A/B ZIP**. The file contains a pair of level-matched mono 48 kHz, 24-bit WAVs, the measurement report and Pressure.take.json. This renders the saved moves in the selected bank and oscillator. The take needs at least 0.4 seconds of audio. **Load** accepts the extracted JSON while stopped.
4. **Store** saves the five current values to one browser-local patch slot. **Recall** applies all five as held controls. If storage is blocked, the slot lasts for the session.

In Score, a new recording or successful load replaces the last score take in memory. Export before closing or recording again. Each take holds 32,768 movements. The demo is available on a fresh page until a take is loaded or recorded. Reload to restore the demo.

## Try a pattern

Press **Steps** to copy the current bar. **Play** loops it with the original swing. Select any of the sixteen note keys and change pitch by semitone or octave, set the gate in twelfths, or toggle accent, slide, rest and tie. A and S below a note show its flags. **Reset** restores that one step. Pitch changes apply the next time the step sounds. The green light follows playback while the amber key remains selected.

**Steps** begins with a temporary scratch bar. Tap a pad marked **+** to keep a copy before leaving it. Edits on a named pad save automatically in this browser when storage is available. A pad stores notes, gates, ties, accents and slides. Its panel comes from the bar where you entered Steps. The five knobs, oscillator and A/B selection stay under your control throughout.

## Play a chain

On a fresh page press **29 Accents → Steps → Run**. The starter order is **A A B C A B D C**. A–D come from Pressure bars 17, 29, 33 and 38. Listen for the consecutive hits in B and the slide from D to C. Switch to **B Fitted** to hear how it responds to those accents. The lettered pattern pads are separate from the A and B voice buttons.

- Tap a saved pad to loop just that pattern. A running change waits for the next bar. The last pad chosen wins. Green follows playback, amber shows a queued pad. **Pause** holds position and **Stop** rewinds the chosen order.
- **Copy** captures the displayed pattern. Choose a destination. Confirm an occupied slot by tapping it again. An ordinary step edit affects the next visit to that step. A whole-pattern replacement waits for the downbeat.
- Press **Chain** and tap 2–16 saved pads in order. Repeats are allowed. **Back** removes one bar. **Cancel** keeps the previous chain. **Run** saves and plays the new chain. Each occurrence uses that pad's latest edits.
- **Save Bank** downloads all eight slots and the saved chain. Use this before closing if the panel says **Session**, or to move the bank to another browser. To restore, pause and choose **Open**, select a `Pressure.bank.json` file and confirm **Replace**. A damaged file leaves the current bank intact.
- **Line** downloads a native `Pressure.line.json` score containing the selected sequence and the current patch. This includes a single scratch bar if no pad has been selected. **Pattern ZIP** while stopped or paused also includes the bank, two matched 24-bit WAVs and their gain report. The render starts at the beginning, with the selected waveform and a constant panel. Use the separate **A/B ZIP** in the knob recording row for a moving performance.
- **Score** and the bar cues leave Steps. Saved patterns remain. A scratch edit, an unfinished chain and a pending launch are temporary.

To reproduce the [eight-bar listening comparison](../docs/benchmarks/phase-1-bank.md), run `node bank-demo.mjs` after building. The two reels in `dist/Pressure-Bank.zip` play A Direct for 13.52 seconds, then B Fitted. Extract either score for the native renderer or the Mac output check.

## Record a chain

For the [eight-bar Motion demo](../docs/benchmarks/phase-1-motion.md), press **Steps → Demo**. Switch **A Direct** and **B Fitted** on the repeated accents in bar 3 or the slide into bar 8. The demo borrows the screen while it plays. Stop or let it finish to return to your patterns. Your own last take stays available.

1. Enter **Steps** at the Pressure bar whose patch you want. Select a pad, edit the scratch bar or press **Run** for the saved chain.
2. Press **Rec** or **T**. From stopped, recording starts immediately. During playback the first pattern begins at the next downbeat. **Cancel** while armed keeps the previous take. The order plays once, including repeated pads. The editor locks during the pass.
3. Move the five Effect Knobs. Held values at the start are captured. Press **Hold** to record a return to the entry patch for that knob. **Finish** ends early. The complete order stops on its own. A take holds 32,768 movements. A/B and oscillator switches are for listening. The starting oscillator is saved.
4. Press **Replay** or **P**. The recording carries its original bank, scratch bar and order, so subsequent edits do not rewrite the take. Turn a knob to override its recorded moves on this pass. Stop or let it finish to restore your bank and controls.
5. **Save** downloads `Pressure.motion.json`. **Open** in the same row restores a Steps recording. The last completed or opened take is saved locally when storage permits. Save a file before replacing a take or closing a browser that blocks storage. Score recordings have separate storage.
6. Stop, reveal the voices if blind and press **A/B ZIP** in the recording row. It renders both voices with the same movements and constant gain matching. The archive includes the bank, line, motion file and levels. Keep the line and motion from the same export together.

Generate the demo files with `node motion-demo.mjs` after building. To render the B voice natively, extract the Saw folder and use the following from the Rust package directory.

```sh
cargo run --locked --release -- render Saw/Pressure.line.json motion-b.wav --motion Saw/Pressure.motion.json --fitted
```

## Try a variation

Choose a pad or a scratch pattern with notes. **Vary** or **V** previews a seeded variation. The amber underlined step numbers show which notes changed. Listen for an accent, gate or octave change on up to one note per beat. The first attack stays in place when the pattern has more than one note. The rhythm, rests, ties and internal slide intervals stay intact.

**Again** draws from the original. **Revert** returns to the previous scratch bar or order. **Keep** copies the result to the first free pad. If all pads are full, select an occupied pad twice to replace it, or cancel the copy to keep the scratch bar. A running change lands at the next downbeat.

## Check an output device

Open **Pressure-Motion-Check.html** separately, with the player stopped. Press **Run Both** to play the eight-bar B Fitted saw demo at two requested output sizes. Each pass lasts 13.52 seconds. The check reads the Rust transport’s actual rendered frame count even after the editor rewinds. Save the report with **Save JSON**.

**Pressure-Check.html** runs the earlier Sweep test. Set the monitor level low and press **Run Both**. Two consecutive 40.56-second passes play the exact same saw, Sweep and knob performance. Keep the tab visible. The 512 and 256 keys repeat individual tests. **Stop** discards the current incomplete pass. **Save JSON** keeps all completed passes, including those with underruns.

| Display | Meaning |
| --- | --- |
| Request | Latency hint in frames at 48 kHz, passed to a fresh AudioContext. |
| Base | Base latency reported by the browser in frames. Amber highlights a different value from the request. |
| Block | Smallest and largest observed AudioWorklet processing block. Usually 128 frames. |
| Underruns | Change in the browser's cumulative count of missed output events during the pass. |
| Lost ms | Change in the duration of browser-reported underruns, in milliseconds. |

A dash means there is no completed measurement yet. N/A means the browser did not supply that field. Each row shows the most recent result for the requested setting. A zero count only describes this particular run. Browser latency and worklet size do not establish the device's physical I/O period. For native Mac checks see the [package guide](../README.md#play-or-send). All files work locally. Results stay on the device.

## Build from the ACID PAL worktree

The studio, Pressure players and output checks share the [ACID PAL badge](acid-pal.webp). The panel build embeds it in each standalone HTML file. The edition label below the badge stays readable text.

Use the `acid-pal/player` directory with recent Rust and Node.js 22.18+ (tested on Node 24.22.3). The tests and bank demo import TypeScript directly. The lockfile points to this worktree's `packages/effect-knobs` and the two Pleat packages in `vendor/pleat`. The player has its own dependencies and build. No changes to the core workspace are required.

```sh
rustup target add wasm32-unknown-unknown
npm ci
npm run build
npm test
```

The standalone outputs are `dist/Pressure-Fit.html`, `dist/Pressure-Live.html`, `dist/Pressure-Check.html` and `dist/Pressure-Motion-Check.html`. The build runs Cargo in the parent project, measures the waveform banks from the compiled Wasm and bundles the TypeScript, CSS, worklet and module into HTML. Rebuild after changing DSP, score or panel code. Regenerate and remeasure the gain trims before comparing a changed score or voice.

### Build the matched listening copy

After the main build, run these commands from this directory. Supply the Motion export from 06644ef. The release bundle contains the required files in `Source/Pressure-Motion-previous.zip`. The comparison script checks that the Direct audio, notes and controls match and that the two Fitted masters differ. It measures all four embedded signals from the 24-bit data.

```sh
node motion-demo.mjs
node motion-ab.mjs /path/to/Pressure-Motion-previous.zip
python3 check_audition.py
python3 check_audition.py --measure 512
python3 check_audition.py --measure 256
```

The outputs are `dist/Pressure-Resonance.html` and `dist/Pressure-Resonance-AB.zip`. The optional Chromium tests use Playwright for Python and accept `CHROMIUM` as a path to an installed executable. The browser chooses the actual output buffer. See the [measurements](../docs/benchmarks/phase-1-resonance.md).

## Verification

Run these checks from the player directory after building.

```sh
cargo test --manifest-path ../Cargo.toml --locked --release --features player
node timing.mjs
node demo.mjs
```

- `node verify.mjs ../renders/phase-1-fit/matched` checks Direct and Fitted against the [matched native renders](../compositions/ap-001/pressure.md#compare-the-hardware-fit).
- `python3 check_browser.py --fitted --demo --take --edit --performance` runs the browser checks below on Pressure-Fit.
- `python3 check_browser.py --motion-output` runs the standalone Fitted output check, including a cancelled pass and a saved two-pass report.
- `python3 check_browser.py --fitted --motion` exercises a three-bar performance, variation, replay, storage, invalid import and export. Add `--fallback` to force scalar Wasm. Use `--motion-check` alone to measure the eight-bar demo with live meters. Add `--frames-256` to request 256.
- `python3 check_browser.py --fitted --bank` checks the bank, live queue, recalls, damaged files, session storage and exports. Add `--fallback` for the scalar path. Run `python3 check_browser.py --bank-check` separately to observe 24 steady bars with a 512-frame request. Append `--frames-256` to request 256.
- `node loop-timing.mjs` alternates four pairs of unpaced, steady-state render tests. `python3 check_browser.py --loop-check` plays the same two bars on each path for twelve measured repeats per setting and writes `dist/loop-check.json`.
- `node compare-engine.mjs --fitted /path/to/previous/acid_pal.wasm` compares the complete Fit score, automated controls and repeated loops with live edits. Use a reference build from 953def0.
- `node demo.mjs` writes the embedded demonstration as `dist/Pressure.take.json` and `dist/Pressure-Sweep-AB.zip`.
- `node verify.mjs` compares every sample with the four matched 24-bit WAVs in `../renders/phase-1b/matched/`. See the [reference render instructions](../compositions/ap-001/pressure.md#compare-the-filter-revision). The WAVs are optional and never loaded by the player.
- `python3 check_browser.py` requires Python Playwright and Chromium. Set `CHROMIUM` to a local executable if needed. It serves the file through Playwright on a virtual secure origin, rejects other requests, drives the UI and taps the actual output with an AnalyserNode. Screenshots go to `dist/`. Add `--demo --take --edit` to cover the embedded performance, recording, export, import and live editing. Add `--performance` for a complete real-time pass with live edits and browser playback counters where available. Run `python3 check_browser.py --control` separately for a copy-only worklet at the same requested latency.
- `python3 check_browser.py --output-check` exercises Stop, both requests, a saved report and layouts down to 320 px. Use `--fallback --demo` in a separate player run to exercise a simulated SIMD rejection.
- `node compare-engine.mjs /path/to/previous/acid_pal.wasm` compares the previous build to the current module at every sample. Append `dist/scalar.wasm` to test the fallback. Supply a reference Wasm file to `node timing.mjs` for four alternating paired runs.
- See the [paired-oscillator measurements](../docs/benchmarks/phase-1-paired.md), [design decision](../docs/adr/0009-paired-oscillators.md) and [sweep comparison](../docs/benchmarks/phase-1-takes.md).
