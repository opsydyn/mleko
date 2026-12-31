# ACID PAL

A local monophonic acid instrument. The first slice plays or renders a chain of 16-step bars, exports mono 24-bit WAV, mutates a score reproducibly and sends MIDI. It runs without a model, account, DAW or network after dependencies are cached.

**[Start on a Mac](docs/mac-testing.md)** and press **⌘J** for [Chain Studio with Astra 6.3](docs/phase-3-61.md). In **Perform**, choose **Jam with Astra** to record with the computer keyboard. The companion **⌘K** panel still controls the original performance session. [Countercurrent](docs/phase-3-60.md) shows how the repertoire works.

## Phase 3.40 · Visual scene merges

[Build a merge in Effect Knobs](docs/phase-3-40.md). Choose scenes from pending variations, hear draft transitions against the active score and stage one plan for A/B approval.

## Phase 3.39 · Selective arrangement merges

[Hear Nightfall](docs/phase-3-39.md) and review one arrangement assembled from three pending proposals. Each scene retains its original bars, notes, dial points and source reference.

## Phase 3.38 · Longer jam arrangements

[Compare Dusk and Flare](docs/phase-3-38.md) over 64 bars. The local jam planner can develop a motif through two builds, a breakdown and a final return in a single reviewable proposal.

## Phase 3.37 · Musical memory across exchanges

[Compare the endings](docs/phase-3-37.md) after a four-phrase jam. With memory enabled the local server develops an approved motif, detects repeated edits and suggests when to leave space.

## Phase 3.36 · Responding to recorded gestures

[Compare two calls and their replies](docs/phase-3-36.md). The Rust jam server can use recent recorded controls, accents and slides when drafting a note-only answer.

## Phase 3.35 · Call and response

[Hear Echo, Build and Release](docs/phase-3-35.md) and ask the local jam server for note-only replies to an earlier bar.

## Phase 3.34 · Bounded live lookahead

[Compare worker queues with direct synthesis](docs/phase-3-34.md) and measure empty callbacks, control delay and recorded sample equality. Lab only.

## Phase 3.33 · Buffered take comparison

[Compare interactive Replay with one-shot Buffer playback](docs/phase-3-33.md) using the same recorded take and browser settings.

## Phase 3.32 · Browser scheduling and buffering

[Measure full-pass underruns and compare Eco output buffering](docs/phase-3-32.md) with the Studio and a minimal browser graph.

## Phase 3.31 · Playback reliability

[Check the live block size and repeat the stress tests](docs/phase-3-31.md) at 128, 256 and 512 frames.

## Phase 3.30 · Live conductor

[Guide a 16-bar jam](docs/phase-3-30.md) on the Rust step clock with human override and exact recording.

## Phase 3.29 · Direct an evolving jam

[Compare Hush and Surge](docs/phase-3-29.md) and shape an arrangement with tension, density, aggression and restraint.

## Phase 3.28 · Musical memory

[Recall returning hooks and accepted arrangements across sessions](docs/phase-3-28.md) and check rehearsals for earlier rejections.

## Phase 3.27 · Recorded performance context

[Find a recorded motif and audition two pending developments](docs/phase-3-27.md) with the local Astra jam tools.

## Phase 3.26 · Record a jam

[Record agent replies and promote selected bars](docs/phase-3-26.md) while keeping the exact pass in History.

## Phase 3.25 · Live replies

[Queue pending phrases during playback](docs/phase-3-25.md), keep the live knobs and take back the next downbeat at any time.

## Phase 3.24 · Song arrangements

[Audition Undertow](docs/phase-3-24.md) and develop one motif across breakdowns, builds, drops and returns in one pending arrangement.

## Phase 3.23 · Musical preference memory

[Astra can consult earlier decisions](docs/phase-3-23.md) on the selected bars and cite a decision in a new listening cue. Every new proposal still needs human review.

## Phase 3.22 · Combine versions

[Pick a phrase and automation from two saved sources](docs/phase-3-22.md) and audition the result as one pending proposal in Effect Knobs.

## Phase 3.21 · Compare passages

In **History**, choose **Set A**, select a second version or plan and choose **First Change** or **A/B** for your marked bars. [Compare repeats and five-knob sweeps](docs/phase-3-21.md) without changing the song or approving a plan.

## Phase 3.20 · Versioned jams

Choose **Jam 01 → A/B Review → Listen** for three original answers to the same four bars. Each idea combines local step edits and a five-lane contour in one decision. [Set up the Astra 6.3 profile](docs/phase-3-20.md) to work from a saved song history and return pending alternatives through the local Rust MCP server. The examples are scripted. Model access and native audio input remain unverified. See the [core roadmap](docs/roadmap-review.md).

## Phase 3.19 · Agent edits in a full song

Open **ACID-PAL-Chain.html** and choose **AP-001 → History → A/B Review → Listen**. Compare the original with an accented D3 at bar 81. Use **Stop → Later → ‹** to try the same change at all ten uses of pattern 13. The short loop covers bars 80–82. Five new proposals and the earlier section swap await your decision. The [listening guide](docs/phase-3-19.md) covers local and shared edits, automation, MCP arguments and testing.

## Phase 3.18 · Review and restore

In **AP-001 → History**, use **‹** to select the oldest plan, `mirage`. Choose **A/B Review → Listen** to compare the original and proposed order of *Mirage* and *Signals*. Stop to decide or leave it pending. **Versions** keeps named checkpoints and linked takes. **Save History** carries the timeline between Chain Studio and the Rust CLI. See the [walkthrough and verification](docs/phase-3-18.md). Web and headless native Effect Knobs use the same commands. The native Mac window remains deferred.

## Phase 3.17 · Song history

The [song history guide](docs/phase-3-history.md) walks through a checkpoint, an MCP arrangement proposal, human A/B review, acceptance and restore on *The Harmonica*. The Rust CLI preserves immutable versions, operator decisions and original Chain projects with recordings. Use `cargo build --release --locked --features session` and `target/release/acid-pal history --help`.

The [core roadmap review](docs/roadmap-review.md) records the gaps identified at Phase 3.16 and the proposed sequence for a shared history view and longer agent sessions.

## Phase 3.16 · Effect Knobs parity

Both desktop session renderers now use the same commands and 16-step editing rules. Chain Studio exposes its arrangement model to a headless native adapter. Run `npm --prefix player run check:parity` after setup to compare actual browser controls, native commands and saved Rust scores. See the [parity guide](docs/phase-3-parity.md) for coverage and remaining Mac work.

## Phase 3.10–3.15 · AP-001 and Chain Studio

Choose **AP-001 → Play** for *The Harmonica*, an original 192-bar acid arrangement at 142 BPM. Pick a section and **Listen** to loop it. **Plan 01** opens an MCP review of Pressure Sections. Use **Save Project** for a portable session and **Live ZIP** for an Ableton import with full-length stems and short clips. See the [operator guide, reproduction steps and timing results](docs/phase-3-10-15.md). Linux diagnostic runs still report xruns at 512 and 256 frames. Hardware checks remain open and native Mac development is deferred.

## Phase 3.9 · Sections, phrases and stems

Open **ACID-PAL-Chain.html** and choose **Song 01**. Press **Play** for the 24-bar arrangement or pick **05 Build** and **Listen** to hear its four-bar rise. Use **Copy Lane** to reuse the motion somewhere else. **Stems ZIP** prints the master and aligned section files for a DAW. See the [arrangement guide](docs/phase-3-sections.md) for recording, export and timing checks.

## Phase 3.8 · Punch and compare

Open **ACID-PAL-Chain.html**. Choose **Take 01**, **Demo B**, then **Listen**. Switch **A** and **B** during playback to hear an eight-bar cutoff edit. **Punch** re-records the selected lane. **To Score** converts the recorded downbeat targets to editable automation. See the [operator guide and timing results](docs/phase-3-punch.md). Real-time scheduling and hardware timing remain open. Native Mac work is deferred.

## Phase 3.7 · Arrangement automation and loops

Open **ACID-PAL-Chain.html** and load **Pressure-Ramp.json**. Select a bar, turn a knob and press **Write**. Mark a range with **In** and **Out** to **Ramp** held controls across its downbeats. **Listen** repeats the rendered audio and **Loop ZIP** exports the selected WAV, MIDI, markers and source. **Play**, **Rec** and **Replay** keep the live voice available. See [the guide and timing measurements](docs/phase-3-automation.md).

## Phase 3.6 · Chain Studio

Open **ACID-PAL-Chain.html** in a current browser. Press **Take 01** and **Replay** for a 40-second performance. **Demo** returns to the original 36 bars. Choose **Fill** or **Latch** during playback and tap a bank pad to change the next bar. **Record** captures the launches and all five controls. **DAW ZIP** exports the WAV, MIDI, bar positions and score. The [Chain Studio guide](docs/phase-3-chain.md) covers editing, exports and verification. This phase works in the browser and the Rust library. The Mac application remains at 0.3.5.

## Phase 3.5 · Native performance panel

Press **⌘K** in the Mac studio for the native Effect Knobs panel. With playback stopped, select one of 16 steps and edit its pitch, gate, accent or slide. Changes apply to all repeats of the pattern. **Undo** steps back and **Save Score** writes a new JSON file. Press **P** to play, **R** to record the five knobs, **Esc** to stop and **T** to replay. The web window follows the same score, playhead and take. See the [performance panel guide](docs/phase-3-performance.md) for controls, verification and outstanding Mac checks.

## Phase 3.2 · Record a performance

Press **R** to record the five knobs from bar one. Press **Esc** to keep a shorter take and **T** to hear it back. **Save Take** stores the score, oscillator and sample-timed changes together. **Open File** reads either a take or a score. **WAV** renders the take as 24-bit mono audio. The [recording guide](docs/phase-3-takes.md) covers the Mac build, standalone offline export and the Pressure Take 01 blind listening test.

## Phase 3.1 · macOS studio

On a Mac, run `bash tools/build-studio.sh` here and open the resulting **ACID PAL.app**. Start at low volume. Press **Space** to play Pressure Evolution, move the five Effect Knobs and press **Reset** to hear the score take over. **Open File** reads the JSON files inside a Phase 2 export. Use **⌘T** after a pass to copy its timing report. The [studio guide](docs/phase-3-studio.md) covers dependencies, 512 and 256 frame checks and the remaining physical tests. The Apple Silicon build has been cross-compiled. Launch and Core Audio playback on a Mac still need validation.

## Phase 2 · Acceptance

The [acceptance guide](docs/phase-2-acceptance.md) covers a fresh run from Rust and MCP through Effect Knobs, native replay and MIDI export. Run `python3 tools/check_phase2.py --out renders/acceptance` after installing the prerequisites. Test merges are confined to disposable copies. The guide reports timing failures separately. Reliable operation at 512 frames or below and physical device validation remain open.

## Phase 2.5 · Shared transport

Use [perform](docs/phase-2-transport.md) to play the Evolution synth and drive a MIDI receiver from one sample clock. Use `--clock-only` for a hardware sequencer with its own pattern or `--clock` to add transport to a note route. Both can start connected gear. A signed frame offset compensates for measured external latency. The [timing results](docs/phase-2-transport.md#measurements) include clock loss, complete audio and MIDI captures, and the remaining xruns.

## Phase 2.4 · MIDI and hardware routes

Open the Effect Knobs review or Variations studio and choose **Save ZIP**. Each full WAV now has a channel 1 MIDI file with the same swing, gates and repetitions. The [MIDI guide](docs/phase-2-midi.md) covers offline export, T-8 bass and rhythm, S-1 notes and optional control sweeps, TR-6S hits and live port selection. The profiles follow the published charts. Testing on physical units remains open.

## Phase 2.3 · Agent review

[Agent review](docs/phase-2-mcp.md) introduced nine local Rust MCP tools and three Pressure Evolution endings. Phase 3.12 added a tenth tool for arrangement proposals in Chain Studio. Open **ACID-PAL-Agent-Review.html** to compare Glide, Lift and Punch with main in Effect Knobs. The session starts on the first affected bar. **Approve** and **Merge** remain human actions. The [local control design](docs/adr/0021-local-mcp.md) covers revision checks, retry safety and the stop switch.

## Phase 2 · Variations

[ACID PAL Variations](docs/phase-2-variations.md) generates three seeded variations of the starter line in Rust. Use the Effect Knobs panel to compare main with the proposed merge, inspect individual notes, cue changed bars and approve or undo a take. Save a project ZIP to reopen it in the browser or the CLI.

## Phase 2 · Musical branches

Start with a local copy of the original line. Reverse one pattern on a separate branch, inspect the changed notes and render the result. Run these commands once from this directory with new output paths.

```sh
cargo build --locked --release
mkdir -p renders
pal=target/release/acid-pal
project=renders/ideas
"$pal" branch "$project" init compositions/ap-001/line.json
"$pal" branch "$project" fork turn --expect 0
"$pal" branch "$project" transform turn --expect 0 --pattern 1 reverse
"$pal" branch "$project" diff main turn
"$pal" branch "$project" render turn renders/turn.wav --evolution --loops 2
"$pal" branch "$project" merge turn --expect 0 --source-rev 1
```

The final command previews the merge. Add `--approve` to accept it. The [branch guide](docs/phase-2-branches.md) covers all seven transformations, merging two independent variations, restoring a revision and reproducing the matched listening example. Phase 1 low-latency playback and physical audio and MIDI validation [remain open](docs/benchmarks/phase-1-evolution.md#timing-and-xruns).

## Phase 1 listening demo

Start with [Pressure Evolution](docs/benchmarks/phase-1-evolution.md), a 60-second performance at 144 BPM. The standalone **Pressure-Evolution.html** compares the previous Fitted voice with the new coupled accents and integrated slides in a blind trial. **Pressure-Evolution-Live.html** uses just one synth voice and five Effect Knobs. See the [player guide](player/README.md#pressure-evolution). The original Direct and Fitted voicings remain available. For the new voice use `--evolution` with either `render` or `play`.

```sh
cargo build --release --locked
target/release/acid-pal render --evolution compositions/ap-001/pressure-evolution.json evolution.wav
```

For the previous calibration comparison use [Pressure Motion](docs/benchmarks/phase-1-resonance.md). Open **Pressure-Resonance.html** locally and press **Play**. **A Previous** and **B Revised** compare two versions of the calibrated Fitted voice at the same loudness. Choose **03 Accents** and switch between them as the resonance rises. Try **Blind** to hide the order. See the [player guide](player/README.md#compare-the-two-fitted-voices) for the live controls and reproducible exports.

Open **Pressure-Fit.html** in the [player](player/README.md). Press **Play** to hear all 48 bars and switch between **A Direct** and **B Fitted**. Both voices are synthesised. B uses [measurements of Din Sync’s TB-303](docs/research/dinsync.md) to shape the cutoff, resonance and response to accents. Use `--fitted` with native `render` or `play` to hear B. Direct remains the default. See the [matched listening guide](compositions/ap-001/pressure.md#compare-the-hardware-fit) for the short excerpts and full WAVs.

For a hands-free comparison, choose **29 Accents**, **Auto A/B** and **Play**. The player alternates voices every two bars. Turn a knob at any point. Use **Blind** to hide which voice is playing. See [the loop guide](player/README.md#alternate-two-bars) for three reloadable gestures and [the measurements](docs/benchmarks/phase-1-loops.md) for CPU, timing and remaining underruns.

For the earlier comparison, open **Pressure-Live.html** and press **Demo** for a moving 24-bar comparison. At bar 29 listen to the tails of the three consecutive accents. **A Direct** is the existing coupled ladder voice. **B Sweep** also feeds the resonance-dependent accent sweep into the amplifier. **Filter** switches back to the earlier filter comparison.

Choose **29 Accents**, **2 Bars** and **Rec** to perform with the five Effect Knobs. Replay the same gestures, switch blind, or pause and export a level-matched pair with **A/B ZIP**. **Steps** opens a 16-step editor with [eight saved patterns and a live chain](player/README.md#play-a-chain). For the starter bank, choose **29 Accents → Steps → Run** on a fresh page. Try **B Fitted**. Tap another pad to switch at the next bar. See the [listening test and timing results](docs/benchmarks/phase-1-bank.md). The standalone [output check](player/README.md#check-an-output-device) plays the same demo at two requested latencies and saves a local diagnostic report. See the [timing and response measurements](docs/benchmarks/phase-1-paired.md) and the [dry probe](docs/research/303-probe.md).

For the [Motion comparison](docs/benchmarks/phase-1-motion.md), choose **Steps → Demo**. The eight-bar performance includes variations on two patterns and moves all five panel controls. For your own take, choose **Steps → Run → Rec**. Recording begins on the next downbeat. **Replay** recalls the notes and gestures together. Try **Vary** on an individual pad, then **Keep** or **Revert**. See [record a chain](player/README.md#record-a-chain) for matched export and native playback.

[Pressure](compositions/ap-001/pressure.md) is a dry 81-second take at 142 BPM. The [performance](compositions/ap-001/pressure.json) chains 12 patterns into 48 bars and moves the panel continuously. Try the repeated accents around **0:47** and the slide chains around **0:54**. The listening notes include commands for the full takes and [level-matched comparisons](compositions/ap-001/pressure.md#compare-the-filter-revision). The revised [filter and resonance path](docs/adr/0006-filter.md) changes the return and the low-frequency response. Earlier scores and their timing remain compatible. The earlier filter is available at 29a0370.

## Hear the first line

Use recent stable Rust and Cargo (tested with 1.101.0). Run these commands in the directory containing this README and Cargo.toml. All output paths must be new.

```sh
cargo build --release --locked
mkdir -p renders
pal=target/release/acid-pal
line=compositions/ap-001/line.json
"$pal" check "$line"
"$pal" render "$line" renders/AP-001-original.wav --loops 2
"$pal" mutate "$line" renders/seed-303.json --seed 303 --amount 15 --expect 0
"$pal" render renders/seed-303.json renders/AP-001-seed-303.wav --loops 2
```

The [original](compositions/ap-001/line.json) develops the handoff's D-centred sketch into two bars at 142 BPM with 54% swing. The voice stays dry so you can judge the articulation. Listen for the downward octave slide on steps 7–8 of bar one and the two quick accents in bar two. The second take shortens the first slide's destination, accents the A-flat, drops two D notes an octave in bar two and shortens the gate at step 13. Both files start on the same downbeat and run for four bars. The last 5 ms fade out. Render a longer chain with `--loops` to preserve state across repeats.

## Edit a score

The JSON file is the score. Keep the source and render a new path for each audition. The old [illustration](compositions/ap-001/pattern.txt) is not parsed. Version 1 has one voice, integer BPM 40–300, swing 50–75 (first sixteenth's percentage of a pair), and 1–64 patterns in order. Each must contain exactly 16 cells. Total playback is bounded at 256 bars.

| Cell | Result |
| --- | --- |
| `{"note":{"pitch":38,"accent":true,"gate":7}}` | MIDI pitch 12–96. Default gate 7, range 1–11 twelfths of the last occupied cell. Accent and slide default off. |
| `{"note":{"pitch":50,"slide":true}}` | Hold to the next note, then glide in semitones without restarting either envelope. A slide into a rest is invalid. The last slide can wrap to bar one. On the final pass its gate closes normally. |
| `"tie"` | Extend the preceding note within this bar. A tie cannot start a bar or follow a rest. |
| `"rest"` | No new gate. Release tails can ring. Accents on rests are invalid. |

Change `patch.wave` to `square` for a second oscillator colour, or use `--wave square` with render or play for a temporary override. The default line uses `saw`. The filter interpolates exponentially between consecutive bar downbeats (`cutoff_hz`, 40–6000 Hz), including back to the first. `resonance`, `env_mod`, `accent` and `drive` range from 0 to 1. `decay_ms` is a 60–1500 ms time constant on normal notes. Accents use 60 ms in Direct and 74 ms in Fitted, with a separate sweep path. Try a lower modulation setting to expose that sweep. [ADR 0005](docs/adr/0005-articulation.md) explains the asymmetric gate, pitch glide and sweep circuit.

For a longer arrangement add an optional top-level `performance` array with one object per bar. For example, a single point can be written as

```json
{"pattern":2,"cutoff_hz":185,"resonance":0.78,"env_mod":0.54,"accent":0.63}
```

Each entry selects a one-based pattern number. The four required controls replace the stored cutoff and the corresponding patch defaults at that downbeat. Cutoff moves exponentially, the other three linearly, towards the next point. The last returns to the first, even on a single pass. Edit note accents and slide links in the source patterns, which may be reused and reordered. Mutation visits each stored pattern once. Without `performance`, the file plays the original pattern order. The 256-bar cap includes loops.

`mutate` takes an unsigned 64-bit seed and per-note probability in percent. One SplitMix64 draw per note changes octave, emphasis or gate while preserving onsets and pitch classes. `transpose INPUT OUTPUT --semitones -12 --expect 0` shifts the complete line, rejecting out-of-range pitches. Both operations require an unlocked source and a matching revision. The new file advances the revision by one. The source remains available to revert. These commands operate on individual files. Use a [branch project](docs/phase-2-branches.md) for pattern history and merges, and the [local MCP server](docs/phase-2-mcp.md) to limit agent edits.

## Play or send

Build with `cargo build --release --locked --features live` for CPAL and midir. Linux requires pkg-config and ALSA development files. On a Mac this selects the platform backends, which still need verification on hardware. For a running Linux JACK server build instead with `--features jack` and JACK development files too. Start at low monitor volume.

```sh
target/release/acid-pal play compositions/ap-001/line.json --loops 2
target/release/acid-pal ports
```

For an intended receiver, substitute its exact name and configured channel in `target/release/acid-pal send compositions/ap-001/line.json --port "PORT NAME" --channel 2`. By default only note messages are sent. **Adding `--clock` sends Start, 24 clocks per quarter and Stop and may start external sequencers.** Check routing and mute unwanted patterns first. Ctrl-C stops the performance. Audio fades and MIDI attempts explicit note-offs on its own channel. Use a dedicated channel. A physical disconnect can prevent cleanup.

Native playback prepares the full finite performance in RAM before opening the stream when you request 512 frames or less and the mono audio fits in 32 MiB. The report shows `resident=true`, preparation time in `prepare_ms` and zero refills. This adds preparation time before the first sound. Use `--stream` for a quick start with a short queue. Longer performances, larger period requests and the default device setting use streaming. Both modes fade at the device read position on Ctrl-C. See the [playback decision](docs/adr/0014-small-periods.md). Use `--buffer-frames 512` with play to request a 10.67 ms period at 48 kHz. Leave it off to use the device default. Round-trip latency includes additional driver and hardware delays. JACK owns its period and rejects a mismatch. Check `starved` for a depleted PCM queue, `over_budget` for a slow fill and `reported_xruns` for driver notifications. The [small-period measurements](docs/benchmarks/phase-1-filter.md) show remaining server xruns in this guest even with continuous audio in the synchronous graph. The [previous test](docs/benchmarks/phase-1.md) used 4096 frames for high-latency audition.

On a Mac, `python3 tools/check-coreaudio.py --passes 2 --report pressure-mac.json` builds the live adapter, plays the complete score twice at each requested size and saves the measured stream statistics to a new JSON file. The report includes failures. It checks the actual callback sizes, callback count, fill budget, delayed starts, queue starvation and driver notifications. Add `--fitted` to check the calibrated voice. To test a score from Steps, add `--score /path/to/Pressure.line.json`. Add `--motion /path/to/Pressure.motion.json` for the corresponding knob performance. The optional `--loops 6` repeats an eight-bar chain six times with continuous slides between repeats. Shortened recordings play once. The maximum per pass is 256 bars. Start at low volume. `python3 tools/test_coreaudio.py` verifies the report handling without playing sound.

For a Linux JACK2 diagnostic with no physical output, run `tools/check-jack.sh 512` or `tools/check-jack.sh 256`. Use `tools/check-jack.sh --fitted 512` to include the calibrated voice in both the playback and offline comparison. After the period, specify a pass count or `idle` for an 85-second control without any clients. On an authorised real-time host, prefix the command with `ACID_JACK_RT=1` to require real-time JACK scheduling. The script builds first and starts a uniquely named private dummy server. It compares the complete performance, checks both clients and the server log and exits unsuccessfully on any xrun.

Play requires a default float32 output at 44100–96000 Hz. Offline rendering defaults to 48000 Hz and accepts `--rate` in the same range. Play and send are separate performances. Use [perform](docs/phase-2-transport.md) to play both outputs together. MIDI sends velocity 120 for accents and 78 otherwise. Slides send the new note before releasing the old one at the same timestamp. Same-pitch slides hold one note. Portamento and velocity response depend on the receiver. Only `--profile s-1 --controls` adds CC automation. The adapters omit SysEx, program changes and device pattern editing. See the [Roland matrix](docs/research/phase-0.md).

## Compare exact Rust outputs

Rust is the reference through completion. We will assess Blood afterward. [Reference v1](docs/adr/0018-rust-reference.md) preserves a Phase 1 checkpoint of score edits, note and MIDI timing, and four complete WAVs. To check the current build against that checkpoint on Linux, run these commands from this directory.

```sh
cargo build --locked --release
mkdir -p renders
target/release/acid-pal parity capture renders/candidate
(cd renders/candidate && sha256sum -c ../../tests/parity-v1.sha256)
```

Use `shasum -a 256 -c` on macOS. The original build used Linux x86-64 with Rust 1.101.0. Cross-platform floating-point behavior still needs verification.

For a direct byte comparison, put the saved reference directory at `renders/reference` and run the following command. It reports the first differing byte, including changes to WAV headers. Captures require a new directory each time.

```sh
target/release/acid-pal parity compare renders/reference renders/candidate
```

## Verify

Run `cargo test --locked --release`, `cargo fmt --check` and `cargo clippy --locked --all-targets -- -D warnings`. Use `--offline` after the initial dependency fetch. The [first-slice measurement log](docs/benchmarks/first-slice.md) includes JACK loopback commands, actual timing, limits and the Mac test plan. See [Phase 0](docs/research/phase-0.md), [architecture decisions](docs/adr/0002-first-instrument.md), [handoff](docs/HANDOFF.md) and [acceptance](docs/ACCEPTANCE.md).

See the [Astra 6.3 rehearsal lab](docs/phase-3-41-48.md) for phases 3.41–3.48, demo histories and timeline controls.

[Phase 3.49](docs/phase-3-49.md) adds adaptive four-bar turns and notes-only responses to recorded calls.

[Phase 3.50](docs/phase-3-50.md) covers live tension history, recorded motif recall and a matched listening comparison.

[Phase 3.51](docs/phase-3-51.md) adds selectable musical personalities to Astra and web Effect Knobs, with matched listening demos.

[Phase 3.52](docs/phase-3-52.md) adds eight-scene personality transitions, breakdowns and motif returns to Astra 6.3 and web Effect Knobs. Reproduce the 128-bar Double Return demo through the Rust renderer.

[Phase 3.53](docs/phase-3-53.md) brings Live Evolve to web Effect Knobs. Give Astra 6.3 a route, play fills and sweep the filter to shape the next four bars. Record and replay the result.

[Phase 3.54](docs/phase-3-54.md) adds live Web MIDI and keyboard calls to Effect Knobs. Play a phrase, hear it on the next downbeat and leave room for an answer shaped by the last eight calls.

[Phase 3.55](docs/phase-3-55.md) adds Direct Duet to Effect Knobs. Play a separate square-wave 303 over Astra, hear a response on the next bar and replay both voices from one take. Choose Exchange for the earlier one-voice workflow.

[Phase 3.56](docs/phase-3-56.md) adds independent Astra and Player controls to the Effect Knobs duet mixer. Choose Space before arming Direct for shorter replies around your rhythm. Compare the same eight bars with Space off and on in the level-matched Room to Play demo.

[Phase 3.57](docs/phase-3-57.md) lets Astra bring back a figure you played earlier in the jam. Enable Memory before arming Direct. Hear the original and three matched comparisons in Long Memory. The worklet also preserves the timing of delayed notes across browser clock jumps.

[Phase 3.58](docs/phase-3-58.md) adds Develop and Moments. Hear Astra turn a recurring figure into Echo, Glide and Octave. Keep a live bar or a recorded passage as a separate version, then switch between performances in Effect Knobs.

[Phase 3.60](docs/phase-3-60.md) gives Astra 6.3 up to four distinct A/B winners. Countercurrent demonstrates calls, answers, two-note breakdowns and peak variations. Switch between Repertoire and Lead Only in Effect Knobs.

[Phase 3.59](docs/phase-3-59.md) lets Astra recall a preferred recorded motif in the next jam. Choose A or B in Moments and save History. Use Memory plays the figure in a fresh session. Load Pick borrows a motif from another song.
