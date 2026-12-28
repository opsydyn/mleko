# Conductor · Cinema

[Open the standalone player](dist/Carbon-Cinema.html) · [Starting score](Cinema.mleko) · [Example take](evidence/ConductorCinemaRecorded.mleko-session) · [Recorded score](evidence/ConductorCinemaRecorded.mleko) · [Clock and file formats](COMPILER.md#cinema-video-clock)

**Record a performance once and export its stage at 1920 × 1080, 60 fps.** Cinema captures gestures, stereo PCM and the inputs used to draw the live stage. After STOP it can render the whole performance frame by frame. Export speed depends on your computer. A slow encoder takes longer without changing the movie’s cadence.

![A decoded picture from the Cinema export](evidence/ConductorCinemaFrame.png)

## First take

1. Open **Carbon-Cinema.html** in a current Chromium browser. If your browser restricts local files, run `python3 -m http.server 8088 --bind 127.0.0.1 --directory dist` in the extracted kit and visit `http://127.0.0.1:8088/Carbon-Cinema.html`. For OSC, follow the [bridge guide](OSC.md#cinema).
2. Start with the two demos or drop your files onto the decks. Wait for analysis. Press **Replay** on Gestures to play the current score. Leave **Link** lit and press **REC**. The recorder can also start before the decks, preserving any opening silence.
3. Select **ring.morph** and turn **Perform**. Use the fader, loop a passage or play your MIDI controller. Keep the player visible during capture. Press **STOP** on the top strip. The decks can keep playing.
4. Press the recorder’s **PLAY** to check your take. Drag its slider to seek. **Replay** on Gestures plays the current editable score. You can edit that score without changing the recorded visuals or the score attached to your film.
5. Save a portable **Session** before closing the player. For a long set choose **To disk** and select a new file. Keep the page open until the export finishes. **Cancel** during rendering keeps the take available to try again.

| Output | What you get |
| --- | --- |
| **Movie** | A downloadable Matroska movie. Temporary browser storage holds the output until download. |
| **To disk** | The same movie written progressively to a chosen destination, with a seek index finalized at the end. Available when the browser supports the save picker. |
| **Session → Export session** | A portable `.mleko-session` with the stereo master, sampled stage, cue maps, original deck material, controller history and editable scores. You can render again after reloading. |
| **WAV** | The original signed 24-bit stereo PCM. It automatically uses RF64 when ordinary WAV would overflow. |
| **Edit score → Save .mleko** | The typed score by itself, including edits made after the recording. |

![The stage, automation and film controls](evidence/ConductorCinemaRender.png)

For a quick test, drop the [example session](evidence/ConductorCinemaRecorded.mleko-session) onto the player, confirm the replacement, then press **PLAY** or **Movie**. The session references both built-in deck recordings. The accompanying [automation file](evidence/ConductorCinemaRecorded.mleko) can also be opened on its own.

## What the movie contains

The first video picture and first stereo sample share time zero. The [Blood clock](engine/carbon_sync.blood) calculates each picture’s timestamp and corresponding sample from integer ratios. At 48 kHz, one frame spans 800 samples per channel. At 44.1 kHz it spans 735. At other rates the clock distributes fractional samples across frames and clips the final picture to the audio end. It never advances by adding rounded frame durations.

The player records the active projection leader, mix, both decks’ energy, air, bass and hit signals, eleven visual controls, motion setting and section timing. It also keeps the Duplex clock for loops, pauses and seeks. The [stage recorder](src/carbon-cinema.mjs) samples these inputs during performance. On export the same Blood/WASM stage renders a fresh picture for each frame, interpolating continuous measurements and applying gestures on the recorded clock. The stage is rendered at full size even when the player is small. This captures the visual performance without recording menus or requiring screen access. Exact live screen pixels, browser animations and every intermediate analysis state are not archived. Long pauses in browser scheduling can reduce the detail of the captured envelopes.

The [WebCodecs encoder](src/carbon-film.mjs) requests VP9 at 20 Mb/s, falling back to VP8 when supported. Both are lossy video codecs. It limits work to six pictures per batch and checks for missing output. The [Matroska writer](src/carbon-matroska.mjs) interleaves the original uncompressed stereo and embeds the post-STOP `Cinema.mleko` score as an attachment. An edit to the applied score later leaves that attachment unchanged. The attachment is readable text, including comments and controller mappings. Review it before sharing a movie. For exact chronological movements on repeated beats, keep the session.

Use a Matroska-capable player such as VLC or mpv. To inspect your movie and extract the score with FFmpeg, run these commands from a directory where the destination filename is unused.

```sh
ffprobe -v error -show_streams -show_format Conductor-Cinema.mkv
ffmpeg -v error -dump_attachment:t:0 Cinema.mleko -i Conductor-Cinema.mkv -map 0:a -f null -
```

## Long performances

There is no fixed movie length or 4 GiB file cutoff. At the target bitrate plus 48 kHz PCM, budget roughly **10 GB of movie space per hour**, subject to content and encoder settings. Choose a filesystem that can store files above 4 GiB. Allow another 1.04 GB per hour of temporary stereo storage and space for session copies. At 60 visual measurements per second, the scene table uses about 41 MB per hour, plus the clock, controller movements, deck preparation and working memory. Available RAM, disk space and browser quotas determine the practical duration. Exporting to disk avoids staging a second browser copy of the movie.

Capture needs AudioWorklet. Movie export needs WebCodecs with a supported encoder. Use the session to move to a compatible machine. Storage errors can stop a capture. Movie failures and cancelled renders keep the completed take. There is no crash recovery for unsaved work. Each session can embed up to 512 MiB per original deck file. The existing 64 MiB per score limit and Parts recovery still apply. Older v1–v3 sessions open for their original functions. Record a new linked take to capture visual inputs for Cinema.

## Verification

Before regenerating evidence, check the kit with `sha256sum --quiet -c CHECKSUMS.sha256`. Build with Blood 0.0.19 and Node 24 using `BLOOD_NO_VERDICT_CACHE=1 ./build.sh`. Run [verify-cinema.sh](verify-cinema.sh) with Python, Playwright, Chromium, FFmpeg and ffprobe installed. Set `CINEMA_EXPORT` to a new .mkv path to retain the short automated export. The tests run locally with muted audio and virtual controls. The secure test origin serves the exact HTML from disk. Direct file navigation is blocked in the test environment.

- [Browser verification](evidence/conductor-cinema-player.json) records a real take, exercises repeated beats and a seek, exports the session, edits the live score, restores local and portable copies, cancels a render and retries. FFmpeg checks the decoded pictures and compares the stereo and score byte for byte. [Phone layout](evidence/ConductorCinemaPhone.png)
- [Compatibility check](evidence/conductor-cinema-compat.json) opens the packaged v4 take in a fresh browser with VP9 and private storage disabled. It checks frame count, duration and exact stereo in the VP8 download.
- [One-minute recording](evidence/conductor-cinema-local.json) runs in wall-clock time. WebCodecs renders the whole take through a real browser file handle. The test supplies a private file in place of the operating system’s destination picker. The 60.44-second performance included 235 controller moves. All 3,627 pictures and their stereo packets passed timestamp checks. PCM matched exactly. Export took about 150 seconds on this shared CPU while other tests ran.
- [Four-hour simulation](evidence/conductor-cinema-long.json) checks all 900,001 frame timestamps, byte offsets through the 4 GiB boundary, 150,002 gesture events and the last 41 audio frames. Marker data substitutes for actual encoded video and PCM. It tests timing and file handling independently of codec speed.
- [Build](evidence/conductor-cinema-build.log) and [focused tests](evidence/conductor-cinema-tests.log) cover compilation, native validation, scene reconstruction, versioned sessions, slow writes, quota errors and instrument parity.

Physical Mac audio, MIDI, GPU acceleration, the system file picker and a full multi-hour wall-clock recording remain unverified. The following sections document earlier standalone releases. Their evidence belongs to those original builds.

---

# Conductor · Duplex

[Open the player](dist/Carbon-Duplex.html) · [Starting score](Duplex.mleko) · [Recorded gestures](evidence/ConductorDuplexRecorded.mleko) · [Replay](evidence/ConductorDuplexReplay.png) · [Phone](evidence/ConductorDuplexPhone.png)

**Duplex records the stereo master and the gestures that shape the sound and picture together.** It extends Longplay in a separate offline player. There is no 15-minute timer or 256 MiB recording cutoff. The main Mleko app is unchanged.

## Record a performance

1. Open **Carbon-Duplex.html** in a browser with AudioWorklet. If the browser restricts local files, run `python3 -m http.server 8088 --bind 127.0.0.1 --directory dist` in the extracted kit and visit `http://127.0.0.1:8088/Carbon-Duplex.html`. Use the demo decks or drop in your files and wait for analysis.
2. Keep **Link** lit on the Gestures panel. Press **REC** on the top strip. Play the decks or punch into a running mix. REC leaves the decks where they are, so a pause records silence and preserves moves made while the beat stands still.
3. Move the fader, change a stem or choose **ring.morph** and turn **Perform**. For a controller use **I/O** and enable MIDI or the [local OSC bridge](OSC.md). Press **STOP** on the recorder. This keeps the audio and writes the pass into the current score. The decks can keep playing.
4. Choose **Session → Export session** to take everything with you. **WAV** exports stereo only. **Edit score → Save .mleko** exports editable choreography only. Export before replacing the take or closing the page.

![Duplex recording stereo and controller gestures](evidence/ConductorDuplexRecord.png)

| To do this | Use |
| --- | --- |
| Hear the captured mix with its original gesture timing | **PLAY** on the recorder. Drag the sample position slider to seek. |
| Edit a lane and hear the new arrangement | **Replay** on Gestures. This runs the current score on both decks. |
| Record a stereo take independently | Turn **Link** off before **REC**. **Write** remains available for a separate gesture pass. |
| Save locally or move between machines | Use the Duplex browser slot or export a portable `.mleko-session`. Drop a session back onto the player to restore it. |

## How timing works

The recorder captures the protected stereo output after the gain and peak guard. The private headphone cue stays out of the recording. Blood/WASM validates frame counts and converts between the audio clock and the score. The master clock follows tempo changes, pauses, loops and jumps. The player decodes a few short windows at a time for playback, even when seeking through a multi-hour take.

A linked session keeps both the editable score and a snapshot of the score at REC. Captured controller values are attached to the delivered audio frames. A repeated beat can have a different gesture on every lap. The beat-based score uses the last move at a given beat on each lane and respects the Snap setting. The recording keeps the original event sequence. Editing the score later leaves the recorded performance intact.

The picture is rendered again from recorded gestures, the master beat and deck analysis. The session does not store video or every transport and analysis state of the second deck. Other reactive details can vary. Controller timestamp quality and audio and display latency still depend on the device. See [the clock and session specification](COMPILER.md#linked-recording-in-duplex).

## Plan storage for a long set

- At 48 kHz, stereo 24-bit PCM needs about **1.04 GB per hour**. At 96 kHz, allow 2.07 GB per hour. Leave room for the original deck files, score, clock, and a second copy for saving or exporting.
- The player uses private browser disk storage where available and browser-managed chunks otherwise. When ordinary WAV runs out of space near 4 GiB, the recorder writes **RF64** automatically with the same sample rate and precision. Open large `.wav` exports in an RF64-compatible editor.
- Available disk space, browser quotas and memory for decks and automation determine practical duration. A storage failure or recording backlog cancels the new take with an error. The previous completed take stays available. Temporary recording storage has no crash recovery.
- A session can embed up to 512 MiB per original deck file. A single score still supports up to 64 MiB of UTF-8 and beats through 1,000,000. For an oversized pass, export the linked session for playback and use **Parts** for the editable scores before cancelling the held pass.

## Verify Duplex

Run `sha256sum --quiet -c CHECKSUMS.sha256` before rebuilding. Use Blood 0.0.19 and Node 24 for `BLOOD_NO_VERDICT_CACHE=1 ./build.sh`. With Playwright for Python and Chromium installed, run [verify-duplex.sh](verify-duplex.sh). These tests overwrite the local test evidence. The browser runs muted and offline with the packaged HTML served from a test origin. This environment blocks direct file navigation.

- [Browser recording](evidence/conductor-duplex-player.json) checks virtual MIDI, paused and repeated beats, a jump, mute, visual replay, seeking, score edits, local save, portable import, replacement, stereo-only mode and twelve screen widths.
- [Continuous live recording](evidence/conductor-duplex-local.json) captured 60.35 seconds in Chromium with 216 control moves, mid-performance seeks and 39 device clock adjustments. The check sought into the last three seconds and played through the end.
- [Offline render](evidence/conductor-duplex-endurance.json) crosses both old limits in Chromium. It compares all 92,352,034 individual channel samples from a 16-minute 2-second calibration signal through session recall. All 2,013 gesture transitions were on the expected frame and audio edges were within one sample.
- [Recorder stream](evidence/conductor-duplex-stream.json) tests 16 minutes each at 44.1, 48 and 96 kHz with a simulated storage sink. It also runs the worklet for 4 hours 10 minutes of accelerated stereo input at 48 kHz. The sink compared all 1,440,000,082 channel samples. The clock kept 75,001 movements in place, including 435 beyond 4 GiB. A separate [RF64 session test](evidence/conductor-duplex-rf64.json) checks a 4-hour 10-minute session using repeated immutable test blocks and a distinct final stereo frame.
- [Build log](evidence/conductor-duplex-build.log) covers native and JavaScript tests, lint, compilation, and parity for the original instruments. Long tests run in accelerated time. Physical controller, Mac audio routing, listening and multi-hour real-time performance remain unverified.

The following sections document earlier releases. Their screenshots and test results refer to the original builds. The included players share the rebuilt recorder. Duplex adds the linked recording controls.

---

# Conductor · Longplay

[Open Longplay](dist/Carbon-Longplay.html) · [Starting score](Longplay.mleko) · [Recorded performance](evidence/ConductorLongplayRecorded.mleko) · [Phone layout](evidence/ConductorLongplayPhone.png) · [Gesture reference](COMPILER.md#carbon-trace)

Longplay extends Trace with full-length, editable gesture lanes in Blood/WASM. Start with **Replay**. The first 16 beats bring back the original Trace movement. A second movement shapes the width of the silk over 64 beats. The [starting score](Longplay.mleko) has 529 individually editable points. The [controller example](evidence/ConductorLongplayRecorded.mleko) has 4,789.

The balance sweeps across the decks. Deck A’s bass falls away as the ring disperses on beat eight. It returns with the picture on beat ten. The mix and ring return to the arrangement on beat sixteen.

![Longplay playing the opening movement](evidence/ConductorLongplayLive.png)

## Record a performance

1. Open **Carbon-Longplay.html**. Start with the two demo tracks or drop a recording onto each deck. Wait for separation to finish. Use a track with a steady pulse on the master deck, or set its tempo and origin in **Edit score**.
2. Select **ring.morph** as the destination and press **Write**. The keys now read **Keep**, **Play** and **Cancel**. Press **Play** and turn the **Perform** knob. Try the crossfader and the stem knobs in the mixer too. A stationary playhead writes one value per lane at the current beat.
3. Press **Keep** to put the pass in the applied score. **Cancel** discards it. Keep leaves playback running. Pause first for very dense sets because formatting and checking millions of numbers can outlast the queued audio. **Replay** lets go of live overrides and restarts the pair from the beginning with score automation enabled. A scored beat loop still applies.
4. Use **Read** to compare the performance with the underlying arrangement. **Return** releases manual balance and live overrides. **Fold** hides the envelope display while keeping the transport keys available.
5. Press **Edit score** and save the score to carry the choreography to another copy of Longplay. **Session** saves the applied score with deck setup and audio. Opening the score, loading a track or saving a session first tries to keep an armed pass. Cancel the pass before switching if you want to discard it.

The red **REC** key at the top still captures a stereo WAV. The **Write** key captures editable beat positions and values. Audio recording and gesture recording are independent. Both can run at once.

## Perform from external hardware

Press **I/O** and enable MIDI in a supported browser. Channel 1 CC 16 controls the fader, 17 the level, 18 scatter, 19 morph and 20–27 the eight stems. With **Pickup** lit, move the controller through the displayed position before it takes over. Use **Learn** and **Assign** to map a different device. Only accepted movements reach the recorder.

For OSC, run `node tools/port-osc.mjs --longplay` in the extracted kit. Open `http://127.0.0.1:8088/`, enable OSC in **I/O** and send floats between 0 and 1 to UDP port 9000 on 127.0.0.1. Try `/port/morph` and `/port/b/drums`. See [the bridge guide](OSC.md) for all eleven default paths, sender examples and limits. Both inputs start off. Recorded choreography needs no device or bridge to play back.

![Recording controller movements](evidence/ConductorLongplayWrite.png)

## Shape a pass

**Zoom** shows the entire score or a window of 64, 16, 4, 1 or ⅛ beat. Enter a beat in **From** to inspect a particular turn. **Follow** tracks the playhead. Turn Follow off and use **Prev** and **Next** to step through individual points. The graph groups peaks that share a pixel. Playback and editing always use the complete lane.

The bright line shows the selected destination. Fainter lines show other scored lanes. The amber line tracks the master beat and the pink line shows incoming movement. Tap the grid to create a point, or use **Add** at the playhead. Drag to move a point. Pick a grid in **Snap** to quantize recording and direct manipulation. Type exact beat or percentage values in the inspector. Use **Prev** and **Next** to select a point, then change its outgoing curve or press **Delete**. With the graph focused, arrow keys select points and adjust values. Gesture edits support **Undo** and **Redo** until another editor changes the source.

```mleko
    gesture(ring.scatter, 6beat, 0, smooth)
    gesture(ring.scatter, 8beat, 0.95, smooth)
    gesture(ring.scatter, 10beat, 0, release)
```

These three lines from [Longplay.mleko](Longplay.mleko) live inside `carbon(...)`. The ring begins to break up on beat six and reaches 95% at beat eight. At beat ten, the regular `project` rule regains control. The graph and source both edit these statements. Dropping [the exported test performance](evidence/ConductorLongplayRecorded.mleko) on the player opens a second score. Apply it and press **Replay** to try the recorded movements.

## Scope and limits

- There are 21 lanes. They cover balance, performance level, eight stem gains and eleven visual controls. While writing, `mix.volume` is a performance trim applied before the protected master. The master dial and mute remain independent safety controls. Stem gestures preserve the base score level, routing, sidechains, mutes and solo choices.
- The master deck's source grid is the clock. A seek or loop replays the corresponding beats, including after a tempo change. A stopped master holds its beat even when the follower plays. Transport commands, hot cue launches, monitoring, speed and tuning remain live. A note mapped to a continuous destination records its normalized velocity and release.
- **Free** preserves every distinct destination and beat at binary64 precision. Choose a snap grid for intentional quantization. At a repeated beat, including while paused, the latest value on that destination wins. Keep replaces the touched interval on each lane. A gap longer than half a beat holds the previous value until the next movement. A loop plays the same source beats again. This is source-relative automation, so consecutive laps do not become independent takes.
- Each standalone score can hold up to 64 MiB of UTF-8 text and beat positions from 0 to 1,000,000. The achievable duration depends on movement density and available memory. For scale, the two-hour automated test produced 53,155,671 bytes at 100 movements per second across 21 lanes. At 64 MiB, **Keep** holds an oversized pass for export. Press **Parts** repeatedly to download separate scores and check the files before **Cancel**. Each includes the deck setup and keeps its absolute beats. These parts do not chain automatically.
- The editor uses plain text with local completion and diagnostics for scores above 65,536 characters. A draft larger than tab storage stays in memory unless you opt into **Keep on device**. Save the score or a session before closing the page. Longplay has a separate local session slot and reads earlier small Trace sessions.
- Physical controller resolution, device timestamps, audio sample rate and display refresh still matter. The live monitor can combine rapid updates. Recording captures admitted events before that step. The transport retains two seconds of recent clock history for delayed input in the same run. Very late messages, OSC network delivery and device jitter cannot be reconstructed exactly.
- The two-hour test exercises automation in accelerated musical time. The demo tracks and recorded example are short. Full audio tracks still require enough memory for decoding and stem separation. Duplex removes the original WAV cutoffs.
- This is the standalone browser player. It includes a dedicated session slot, the original visual modules and the same Effect Knobs package as Port. The main app remains separate.

## Verify Longplay

[Two-hour gesture simulation](evidence/conductor-longplay-stress.json) · [Million-movement recovery](evidence/conductor-longplay-overflow.json) · [Large draft recovery](evidence/conductor-longplay-draft.json) · [OSC loopback](evidence/conductor-longplay-loopback.log)

The stress check generates 720,000 movements, serializes and compiles the score, restores a binary session, checks each beat and value, then tests 100,000 out-of-order seeks and midpoints. A second run fills the recorder with one million movements, exceeds the real 64 MiB limit, then compiles two independent recovery scores and compares every key. The browser test imports a separate 100,000-point draft, reloads it and compares the SHA-256 digest of the exported file. In the performance test, a virtual MIDI burst carries 4,224 messages with explicit timestamps. The checks include audio and visual controls, soft pickup, zoom, source edits, replay without a connected controller, and 14 viewport widths.

[Browser and controller tests](evidence/conductor-longplay-player.json) · [Rendered audio](evidence/conductor-longplay-render.json) · [Clean build](evidence/conductor-longplay-build.log)

Use Blood 0.0.19, Node 24, Python with Playwright and Chromium. The hardware bundle is included. Allow at least 2 GiB free memory for the stress check. The tests use muted Chromium, synthetic MIDI and real loopback UDP. They generate a new local recording of the controller pass each time. The offline render checks compare the player with gestures removed to Port, measure the supplied choreography, isolate trim and stem changes, and render the pass just exported by the browser. At 48 kHz, the test also places a 146-sample mute between two adjacent scheduler rows. In this build, the measured cut starts one sample after the calculated onset and ends on the expected sample. Physical MIDI, Mac audio routing, listening and GPU endurance remain open.

```sh
sha256sum --quiet -c CHECKSUMS.sha256
BLOOD_NO_VERDICT_CACHE=1 ./build.sh
./verify-longplay.sh
```

Use `./verify-longplay.sh ../mleko-prism-carbon-port` to compare with the original Port release as in the supplied report. The default compares with Port rebuilt from this kit. The smaller [Trace score](Trace.mleko) is also included. Its player is rebuilt from the same sources. Historical reports for Trace and earlier versions refer to the original releases.

---

# Conductor · Port

[Open Port](dist/Carbon-Port.html) · [Starting score](Port.mleko) · [Live decks](evidence/ConductorPortLive.png) · [Phone layout](evidence/ConductorPortPhone.png) · [Signal reference](COMPILER.md#carbon-port) · [OSC setup](OSC.md)

Use one controller to play both decks, bring in a bass line and break the picture into a swarm. Port adds 46 destinations to the independent Conductor player. Its starting score has 24 MIDI and 11 OSC assignments. The two bundled recordings, visual modules, Blood/WASM engine and Effect Knobs controls run locally.

![Hardware I/O with a virtual MIDI controller](evidence/ConductorPortHardware.png)

## First performance with a controller

1. Open **Carbon-Port.html** in a desktop browser. You can play both decks and replace either recording by dropping an audio file. To use the local OSC bridge or obtain a local secure browser context for MIDI, run `node tools/port-osc.mjs` from the extracted kit with Node 24 and open `http://127.0.0.1:8088/`.
2. Press **I/O** below the picture. Enable **MIDI input** and approve access in a browser with Web MIDI. A single connected input is selected automatically. Choose one if several are available. OSC has its own **Enable** key and requires the bridge. Both inputs start off.
3. Choose **Visuals → Scatter**. Press **Learn** and move a spare knob. Check the captured channel and number, then press **Assign**. You can also enter them directly. A conflict names the existing destination. Clear its assignment first to reuse the knob.
4. Close the panel. Start both decks and move the knob to scatter the figure. Press **F** to project. Open I/O and press **Release** to let the score drive the visuals again. **Bypass** pauses both inputs and releases all manual visual overrides. Audio settings retain their last values.
5. Press **Edit score** to see the mapping. Change its source and apply the score to see the new address on the hardware panel. **Save .mleko** exports the rules. **Session** saves the applied score in Port’s own slot or a portable session. Device names, permissions and live visual overrides stay out of the score.

### Starter MIDI map

All defaults use channel 1. Send absolute CC values from 0 to 127. A positive note velocity presses a button. Note Off or velocity zero rearms it.

| Input | Action |
| --- | --- |
| CC 16, 17 | Crossfader and master level |
| CC 18, 19 | Scatter and morph |
| CC 20–23 | A vocals, drums, bass and harmony |
| CC 24–27 | B vocals, drums, bass and harmony |
| Notes 36–39, 40–43 | A and B hot cues 1–4. An empty pad stores a beat. |
| Notes 44, 45, 46, 47 | Play A, play B, play both and auto mix |

**Pickup** is on by default. Move a MIDI CC through the current mixer, stem, pitch or speed value before it takes over. The display shows which direction to move. A visual control takes effect immediately and overrides its projection until released, disconnected, bypassed or remapped. Incoming actions pause during score editing. **Clear** removes only the selected protocol. A destination can keep its other assignment.

### Desktop audio

Use **Scan** to see outputs the browser exposes. **Choose** opens the browser’s device picker when available. Port uses one Web Audio output and shows its reported channel capacity and estimated latency. If output selection is unavailable, choose your output in the operating system. Port requests no microphone access.

**MAIN** sends the stereo master to outputs 1–2. **CUE** replaces the front output with the headphones mix. **SPLIT** places headphones on the left and main on the right. **4 CH** uses 1–2 for main and 3–4 for headphones on a compatible interface. A device change disarms private routing. Check the destination and volume before re-enabling monitoring. No native ASIO driver or independent second sound card is included.

### Verification

[MIDI and layouts](evidence/conductor-port-midi.json) · [Output safety](evidence/conductor-port-audio.json) · [OSC delivery](evidence/conductor-port-osc.json) · [Stereo comparison](evidence/conductor-port-mix.json) · [Build log](evidence/conductor-port-build.log)

The packaged player ran in muted Chromium with synthetic Web MIDI and output devices. Real loopback UDP packets drove playback, stems and the picture. Offline PCM checks measure private routing during output changes and compare both demo mixes with Phase 7 Stage. Physical device latency, listening tests and GPU endurance remain open.

To reproduce, use Blood 0.0.19, Node 24, Python with Playwright and Chromium. The hardware bundle is included. The verification script uses temporary loopback ports.

```sh
sha256sum --quiet -c CHECKSUMS.sha256
BLOOD_NO_VERDICT_CACHE=1 ./build.sh
./verify-port.sh
```

The default comparison uses Stage rebuilt from this kit. To use the original Phase 7 release as in the supplied report, run `./verify-port.sh ../mleko-prism-carbon-stage`. The following sections preserve previous release notes and refer to their respective players.

---

# Conductor · Stage

[Open Stage](dist/Carbon-Stage.html) · [Starting score](Stage.mleko) · [Handoff score](StageRelay.mleko) · [Patch panel](evidence/ConductorStagePatch.png) · [Phone](evidence/ConductorStagePhonePatch.png) · [Signal reference](COMPILER.md#carbon-stage)

Stage connects the two decks to the visual instruments through the same applied `.mleko` score. The standalone player bundles its own Blood/WASM runtime, the Effect Knobs controls, two demo recordings and the original Moiré, Ice, Taffeta and Phantom Midway source files. It runs offline.

![Stage recording a performance](evidence/ConductorStageLive.png)

## First performance

1. Open **Carbon-Stage.html** in a desktop browser. Press **Play both** to start with the bundled pair, or drop your own recordings onto the two decks.
2. Watch Deck A’s low band fold the fabric and Deck B’s harmony widen it. Press an occupied cue pad to scatter the central figure. Turning the cue pads into visual triggers leaves their audio behavior intact.
3. Press **Patch** under the picture. Select a bank, then click or drag an output jack to an input. Touch and keyboard selection work too. Connect **Hands → Fader** to **ring.ripple** to turn a crossfader move into a wave. Adjust **Depth** or type an exact amount. **Unplug** restores the visual score’s default.
4. The preview follows the draft connections while the live score keeps playing. Use **Audition** to hear other draft changes on their own preview transport. **Apply score** commits the draft. Closing the editor discards unapplied changes unless you have explicitly saved a draft. On narrow screens **Source** opens the same editable text.
5. Press **Expand** or **F** to project the scene. The space bar controls playback. Use **F**, **Escape** or **Back to decks** to return. **Reduce motion** freezes the image while the audio and meters continue.

```mleko
    project(silk.fold, by: dawn.bass, depth: 0.92)
    project(ring.morph, by: key.tension, depth: 0.95)
    project(ring.scatter, by: gesture.cue, depth: 1)
```

These statements belong inside `carbon(...)`. Edit the existing lines in Stage to avoid duplicate targets. Source paths follow the names of the two decks. Visual-only edits preserve the moving audio clock, queue and manual fader.

## Switch the visual lead

Drop **StageRelay.mleko** onto Stage, apply the score and start both decks from the beginning. Handoff chooses a pair of matching drops when both tracks have reliable grids and enough shared material. If the combination has no qualifying pair, it keeps looking. Use **Phrases** to inspect the available matches.

During a relay, drums change the fold, harmony twists the membrane, vocals open the fabric and bass steers the morph. Transfer signals measure how far the incoming stem has faded in. Reversing the lead automatically reverses the measurement. Once the incoming deck takes the clock, its own section cues drive the scene. With just one deck playing, that deck owns the visual beat.

![Expanded view during a handoff](evidence/ConductorStageExpanded.png)

## Save the work

- **Save .mleko** exports editable music and visual rules. The visual modules are bundled with the player. A Stage score can be loaded on another copy of Stage.
- **Session** saves the applied score, setup and latest take. Stage has a separate local slot. Portable sessions include any local source recordings. You can import previous Take sessions. Earlier players cannot compile new projection statements.
- **REC** captures the protected stereo master as a 24-bit WAV, excluding the private cue. The take contains audio only. It does not record video or a timeline of individual live gestures. The original recording limits have been removed.

## Rendering and verification

Stage uses two isolated instances of the same WASM build. The visual instance links Moiré and its three dependencies, evaluates the weave, membrane and section choreography, and projects sampled 3D surfaces into a Canvas 2D compositor. This release uses a custom backdrop driven by the sparkle register. It does not run Midway’s original composite shader. The deck envelopes stand in for the visual score’s stereo field, so the fabric is a musical response to the decks. Use the dedicated meters for stereo measurements. The full Taffeta pearl sampler remains in the standalone visual instrument.

[Editor and playback checks](evidence/conductor-stage-player.json) · [Pixel and handoff checks](evidence/conductor-stage-visuals.json) · [Stereo comparison](evidence/conductor-stage-mix.json) · [Clean build](evidence/conductor-stage-build.log)

The browser checks use muted Chromium with networking disabled. They exercise the packaged controls, WAV recording, recall, gesture timing and the visual framebuffer. The stereo comparison renders the demo pair with both adaptive and fixed stem routing. The frame counts are observations of a software-rendered test run. Physical GPU, DAC and speaker tests remain deferred.

To reproduce, use Blood 0.0.19, Node 24, Python with Playwright, and Chromium. Install the local TypeScript dependencies only if you wish to change hardware components. The checked bundle is included.

```sh
sha256sum --quiet -c CHECKSUMS.sha256
BLOOD_NO_VERDICT_CACHE=1 ./build.sh
./verify-stage.sh
```

For comparison with the original Phase 6 executable, pass its directory to `./verify-stage.sh ../mleko-prism-carbon-take`. The default compares with the Take build in this kit. Earlier release notes and evidence follow. Each historical report carries the identifier of its own build.

---

# Conductor · Take

[Standalone player](dist/Carbon-Take.html) · [Starting score](Take.mleko) · [Session controls](evidence/ConductorTakeSession.png) · [Phone layout](evidence/ConductorTakePhone.png) · [Roadmap](ROADMAP.md)

Phase 6 adds a stereo recorder and session recall to the standalone two-deck instrument. Blood/WASM runs the score, musical clocks, audio processing and stem handoffs. Web Audio captures the finished master. The new controls use the bundled Effect Knobs library. The main app stays separate.

![Take recording a two-deck performance](evidence/ConductorTakeLive.png)

## Record a set

1. Open **Carbon-Take.html** in a current desktop browser. Use the two built-in recordings or drop a local file on each side. **Play both** starts the decks.
2. Press **REC** in the top strip and wait for **REC** on the display. Cue pads, loops, changes to scenes and stem levels, fader moves, master level and main mute all affect the recorded sound. You can start recording before playback to include a count-in or silence.
3. Press the top **STOP** to finish the WAV. The decks keep playing. Pausing the decks alone leaves the recorder running. Use **PLAY** on the strip to hear the take. Replay pauses both decks, goes through master volume and current monitoring, and stops when you start a deck. Use **MAIN** to listen on ordinary stereo speakers.
4. Press **WAV** to download the stereo 24-bit PCM file at the audio device's sample rate. Keep a copy before recording over the last take or leaving the page. A failed replacement leaves the previous successful take available.

The recorder listens after the master gain, compressor and peak guard, before any headphone output selection. PFL and phones blend changes stay private. It captures whatever reaches the master, including an intentional score audition during recording. No microphone access is needed. The take is an audio performance, so replay does not move the original controls or regenerate visuals.

New recordings require AudioWorklet. Use a browser that permits local processors for an offline file, localhost or HTTPS. If recording is unavailable, the rest of the player and existing WAV playback are still available. The current recorder runs until stopped or storage fails. A small pool of reusable buffers tolerates short interface stalls. If the recorder cannot keep up, it reports an error and drops the incomplete take.

## Keep a session

Choose **SESSION** to open the storage panel.

| Action | Result |
| --- | --- |
| Save on device | Store one explicit snapshot in this browser's IndexedDB. Replacing the slot requires confirmation. |
| Restore | Reopen the saved set with both decks paused. Playback never starts automatically. |
| Forget | Delete the local slot after confirming. The current decks, take and exported files stay intact. |
| Export session | Download one portable `.mleko-session` file containing the setup, original local audio and latest completed WAV. |
| Open session | Open a portable file or drop it onto the player. Confirm before the current set is replaced. |

**Saving is manual.** The browser slot belongs to one origin and browser profile. Local file storage support varies. Use portable export for backups and moving between computers. Anyone with the portable file can extract the audio. Browser site-data clearing can remove the local slot. Take never automatically writes your recordings or sends them to a server.

A session retains the applied typed score, both deck positions, speed trims, pitch offsets, file loops, hot cues, beat loops, automatic or manual fader position, volume, pre-mute level, motion preference and latest WAV. Built-in recordings are referenced by deck. Locally supplied files are embedded byte for byte. The normal **Edit score → Save .mleko** action still exports only the typed score.

Recall validates the archive and checks its score in Blood. It decodes, analyses and, where needed, separates both sources before replacing either live deck. A saved handoff includes the selected phrase pair and elapsed landing beats. The engine checks the pair against the rebuilt grids and regenerates the relay schedule. Sessions omit pending edits, transient echo and stretch histories, output modes, PFL selection, phones levels and meter history. Your current monitor settings stay local. [Session format and limits](COMPILER.md#carbon-take) covers the file layout.

## Phase 6 verification

- [Hardware and browser reload](evidence/conductor-take-player.json) exercises the packed player's controls, recording, replay, downloads, local recall, import into a fresh browser profile, corrupted audio rejection and thirteen screen widths.
- [Two local recordings](evidence/conductor-take-files.json) puts a diagnostic signal only in the selected headphones. The main recording contains zero samples from that channel, preserves master mute, and travels with both original files. A second file with valid checksums but invalid audio leaves the prior setup and take intact.
- [Stem Relay recall](evidence/conductor-take-relay.json) saves and restarts a selected pair before transfer, mid-fade and after landing in both directions. [Device slot checks](evidence/conductor-take-storage.json) include an interrupted write and deletion across page loads.
- [PCM checks](evidence/conductor-take-recorder.json) compare the active recorder against an independent reference at 44.1, 48 and 96 kHz and exercise two 480 ms interface stalls. [Accelerated offline renders](evidence/conductor-take-limits.json) verified the original automatic cutoffs and every encoded sample. These are accelerated tests, so they do not measure 15 minutes of real-time device performance.
- [Stereo comparison](evidence/conductor-take-mix.json) checks fixed and adaptive arrangements against Cue. [Clean build](evidence/conductor-take-build.log) covers the compiler, lint, native and JavaScript suites and instrument parity.

Chromium ran muted with the network disabled. Playwright served the exact packaged HTML from a local secure fixture because this environment blocks direct file navigation. Listening quality, physical audio devices, OS latency, GPU performance and browser-specific file storage policies remain unverified.

## Rebuild Take

Use Blood 0.0.19, Node 24 and Python with Playwright and Chromium. The kit includes the compiled hardware bundle, its checksums and the local library packages. Verify the initial files before generating new reports.

```sh
sha256sum --quiet -c CHECKSUMS.sha256
BLOOD_NO_VERDICT_CACHE=1 ./build.sh
./verify-take.sh
```

Pass the Phase 5 directory to compare with its original player, for example `./verify-take.sh ../mleko-prism-carbon-cue`. Without an argument, the script uses the Cue player built here. The accelerated size-limit test uses several hundred MiB of temporary memory. The following release notes cover earlier players. Historical evidence carries its original build identifiers.

## Conductor · Cue

[Open the offline player](dist/Carbon-Cue.html) · [Starting score](Cue.mleko) · [Typed score editor](evidence/ConductorCueEditor.png) · [Phone layout](evidence/ConductorCuePhone.png) · [Roadmap](ROADMAP.md)

Cue is the standalone Phase 5 instrument. Each deck has four hot cues, a beat loop and pre-fader listening. The center section controls the headphone feed and measures the protected stereo main mix. The release uses Blood/WASM, Web Audio and the existing Effect Knobs library. The main Mleko app stays separate.

![Cue running a beat loop with Deck B selected for headphone preview](evidence/ConductorCueLive.png)

## Try a short set

1. Open **Carbon-Cue.html** in a current desktop browser. Press **Play both** with the bundled pair or drop two [local audio files](FILES.md). Use **Main** for ordinary stereo playback.
2. Tap **4** on Deck A to store the preceding grid beat. Tap it again to play from there. **CLR** arms a single clear, then press the pad to erase. The first three pads start at beats 0, 8 and 16. White ticks mark saved cues. A weak beat grid shows **NO GRID**. Set the source tempo in **Edit score** to override the estimate.
3. Press the number under **Beat loop** to repeat from the current grid beat. Use **÷2** and **×2** for half a beat through 16 beats. Press the number again to exit, or strike a pad outside the loop. The round transport's adjacent **Loop** key still repeats the entire recording.
4. Select **PFL** on B. Start B to hear it in a phones route even when all B stems are out of the main mix. Start with phones level low. The main mute and master knob do not mute the independent pre-fader feed.
5. Choose **Edit score** to see the new `hotcue` and `beatloop` statements. **Save .mleko** downloads the checked score including loop state, without recordings or headphone routing. Drop the saved file back and choose **Apply score**. [Language and timing details](COMPILER.md#carbon-cue) cover beat units and launch behaviour.

Manual jumps establish a new phase while retaining tempo lock. **PHR HOLD** or **XFR HOLD** means automatic phrase jumps or handoff are suspended. Release the loop or pause both decks and restart after a manual strike to let the score take over. To hear predictive stem transfers, drop [StemRelay.mleko](StemRelay.mleko) on Cue and apply it. The demo starts in repeating adaptive mode, so a one-way transition cannot take over while you learn the pads.

## Monitor routing

| Output | 1 and 2 | 3 and 4 |
| --- | --- | --- |
| Main, default | Stereo master | Silent |
| Cue | Stereo phones replace main on these outputs | Silent |
| Split | Left mono phones, right mono master | Silent |
| 4 CH | Stereo master | Stereo phones |

Use **4 CH** only with an interface that exposes four channels and route 3 and 4 to its headphone output. Verify jack assignment at low level before connecting speakers. The button is disabled on stereo-only devices. **Split** needs a suitable breakout cable for separate destinations. **Cue** changes the signal at the speakers if they share outputs 1 and 2. **To main** blends from the selected pre-fader decks at 0% to the master at 100%. Two selected decks contribute equally. With neither selected, the pre-fader side is silent.

## Read the master

L and R show 400 ms RMS and estimated true peaks. Hold values are in dBTP. Hover over each row for numerical RMS, sample peak and true peak. **LUFS M** uses a 400 ms K-weighted window, **LUFS S** uses 3 seconds. **CORR** shows stereo correlation. Negative readings can indicate cancellation in mono. **Clips** counts separate channel excursions reaching 0 dBTP, including reconstructed peaks. **Reset** clears the held maxima and count. The meter stays on the master in every monitor mode.

An inline AudioWorklet observes the output on a parallel branch. **SNAP** indicates periodic analyser snapshots, which may miss peaks during a long display stall. True peak uses 4× interpolation. The readings are engineering estimates. This release has no integrated loudness measurement or certification.

## Phase 5 checks

- The [player test](evidence/conductor-cue-player.json) drives the actual hardware with mouse, keyboard and touch, checks nine widths, edits and saves the score, reopens it and drops a shorter WAV. It checks clock progression, queued audio, meter decay and release of retired voices.
- [Loop renders](evidence/conductor-cue-loops.json) measure marker spacing, pitch and waveform continuity on independent 120 and 128 BPM grids. Changing only audio just past the loop end produced zero measured leakage. The other deck matched its uninterrupted reference. The [grain test](tests/carbon-stretch.test.mjs) also checks both edges with pitch, timbre and separated stems.
- [Monitor routing](evidence/conductor-cue-phones.json) checks mono, stereo and four-channel PCM. [Handoff monitoring](evidence/conductor-cue-tap.json) checks an incoming deck before, during and after the transfer, including a two-semitone change and four stems.
- [Meter calibration](evidence/conductor-cue-meter.json) covers sample and inter-sample peaks, the snapshot fallback and an overload during a 480 ms interface stall. The [master comparison](evidence/conductor-cue-mix.json) compares adaptive and fixed arrangements to Phase 4's standard Conductor. The prior [live handoff](evidence/conductor-relay-live.json) also runs in both directions.
- [Clean build](evidence/conductor-cue-build.log) includes 115 Blood tests, 654 JavaScript tests, lint and four-instrument parity. The supplied hardware bundle can be verified and used without installing dependencies.

These browser checks used muted Chromium and local fixtures. The managed browser blocked direct file URLs, so the player test supplied the HTML bytes through a local Playwright response with the network disabled. Physical channel assignment, audio interface latency and listening quality are unverified. Beat detection and stem separation remain estimates.

## Rebuild Cue

Use Blood 0.0.19, Node 24, Python with Playwright, and Chromium. Check hashes before replacing any reports.

```sh
sha256sum --quiet -c CHECKSUMS.sha256
BLOOD_NO_VERDICT_CACHE=1 ./build.sh
./verify-cue.sh
```

For the earlier stereo baseline, run `./verify-cue.sh ../mleko-prism-carbon-relay` with the Phase 4 kit alongside. With no argument the script compares Cue to the standard player built in this tree. To rebuild the TypeScript controls when dependencies are installed, run `npm run build` in `hardware` before rebuilding the player.

## Phase 4 reference

The following release notes describe the earlier standalone players. Historical reports carry their own build identifiers.

## Conductor · Stem Relay

[Open the instrument](dist/Carbon-Relay.html) · [Read the score](StemRelay.mleko) · [Handoff map](evidence/ConductorRelayMap.png) · [Hardware editor](evidence/ConductorRelayEditor.png) · [Phone](evidence/ConductorRelayPhone.png)

Phase 4 runs as an independent offline player. It uses the existing Effect Knobs library and a new Blood/WASM build. The main app and the Phase 3 player are unchanged.

## Play the handoff

1. Open **Carbon-Relay.html** in Chromium. Wait for separation to finish and press **Play both**. The two bundled tracks start on Deck A. To hear just the transition, open the four-lane chart, choose **Cue mix** and press **Play both**.
2. The blue and orange traces show A and B. Shaded bands mark the fades. Open the chart to inspect the matching drops, then hover or focus an alternative cue to see its own decisions.
3. Open **Edit score → Handoff**. Choose a stem and change its mode, start, search range or fade. The bright strip is the written fade and the dim track is the search range. The source and controls update each other. **Audition** listens to a draft. **Apply score** changes the live performance.
4. Drop a local recording onto each deck or drop two files together. Wait for both analyses. If the beat grid is uncertain, pin the tempo and origin. If the decks lack a reachable shared section, add matching cue markers in **Phrases**, choose a different arrival or shorten the overlap. The player can also match buildups and breakdowns.

![Stem Relay performing with the two decks](evidence/ConductorRelayLive.png)

## A measured performance

The demo requests a 16-beat overlap before the drop. Blood chose beat 31 on A and 44 on B. These actual start positions are relative to the beginning of the overlap. Reversing the lead selected B 16 and A 31 and produced a different schedule with the same policies.

| Stem | Written start | A to B | B to A | Shape chosen | Length |
| --- | ---: | ---: | ---: | --- | ---: |
| Drums | 2 | 1 | 1.5 | Impact | 1 beat |
| Harmony | 4 | 4.5 | 3.625 | Blend | 4 beats |
| Vocals | 9 | 10.125 | 11 | Space | 2 beats |
| Bass | 15 | 13.5 | 14 | Impact | 1 beat |

**Auto** listens to both estimated stem envelopes. **Space** clears the outgoing part before the reply. **Impact** aligns the incoming attack with a short transfer. **Blend** favours similar sustained energy. **Fixed** follows the written start with an equal-power fade. See the [typed rules and signal path](COMPILER.md#carbon-stem-relay) for exact timing and fallback behaviour.

The handoff and repeating Counterpoint scenes are mutually exclusive. Enabling one bypasses the other and preserves the score. To start with the original arrangement, open [Carbon-Conductor.html](dist/Carbon-Conductor.html), then use **Edit score → Handoff → Add relay** and **Enable**. The [Prism composition](Relay.mleko) is a separate instrument. Use **StemRelay.mleko** for this player.

## Verification

- [Live browser playback](evidence/conductor-relay-live.json) checks both directions with the bundled recordings, 100 Hz gain and light values, alternate cue previews, source scheduling, landing and pause cleanup.
- [Rendered audio](evidence/conductor-relay-audio.json) compares 2,592,000 channel samples from four 48 kHz offline renders with an independent signal reference. The test uses synthetic, pre-separated carriers to isolate the mixer and makes a one-beat change to the incoming drum attack.
- [Local WAV drops](evidence/conductor-relay-files.json) pass impulses through decoding, separation and the musical clock. Moving a transient by one second at 120 BPM moved the drum fade from beat 1 to 3. This test also exercises restarts, live and paused lane edits and draft isolation. An [earlier run](evidence/conductor-relay-before-edit.json) exhausted the queue while replacing a full score. Editor reserve and in-place automation updates addressed that failure.
- [Editor checks](evidence/conductor-relay-editor.json) cover eight widths, simulated touch, keyboard adjustments, completion, undo, native score validation and draft application.
- [Earlier arrangements](evidence/conductor-mix.json) compare both repeating mixes against the Phase 3 build. The standard player's [scheduling](evidence/conductor-deadlines.json) and [selector](evidence/conductor-selector.json) have separate checks.
- [Clean build](evidence/conductor-relay-build.log) runs the compiler, lint, 114 Blood tests, 639 JavaScript tests and parity checks.

Browser output was muted. Physical latency, sustained device performance and listening quality remain unverified. The separator estimates parts from a mixed recording. Bleed can affect both choices and sound. The decision is made once per overlap. A long enough browser pause can still exhaust queued audio.

## Rebuild and verify

Use Blood 0.0.19, Node 24, Python with Playwright, and Chromium. The kit includes the hardware bundle and local vendor packages. Check hashes before rebuilding or replacing evidence.

```sh
sha256sum --quiet -c CHECKSUMS.sha256
BLOOD_NO_VERDICT_CACHE=1 ./build.sh
./verify-relay.sh
```

To include the original mix comparison, use `./verify-relay.sh ../mleko-prism-carbon-realtime` for the final command with the Phase 3 kit alongside this one. The new reports include their player hashes. Timing and source counts vary with hardware and browser load.

## Earlier release notes

The following sections document earlier releases. Use the instructions above for the current build. Historical reports and screenshots may describe older players.

## Patchbay reference

The following guide and earlier release notes are retained for score authoring. Historical images may show the former tabs. Refer to the measurements above for Phase 3 and use the player hash in each current report to identify its build.


Conductor listens to two local recordings and arranges their estimated vocals, drums, bass and harmony. Write the rules for a buildup, drop or breakdown in a typed `.mleko` score. Blood/WASM chooses the parts on the musical grid. Web Audio and the animated strands follow the same choices.

[Open Conductor](dist/Carbon-Conductor.html) · [Eight illustrated exercises](evidence/ConductorPatchbayGuide.html) · [Startup score](Conductor.mleko) · [Roadmap](ROADMAP.md)

![Patching the draft with the live stage and highlighted score visible](evidence/ConductorPatchbay.png)

## Rehearse a patch

Start with the included pair of recordings. Choose **Edit score → Open score** and load **Patchbay.mleko**. Select **Patch → A → B** and press **Audition**. You should hear A’s sharp attacks make room in B. Drag **Bass** to **Duck** to hear a different response. You can also select the two jacks in sequence, by touch or keyboard. Adjust **Depth** and watch the corresponding line in the source. Press **Stage** to show or hide the artwork.

Audition borrows the analysed tracks and holds the main decks. **Stop** restores the previous playheads and whichever decks were running. Closing the editor or making the draft invalid also stops the audition. **Apply score** changes the live arrangement. **Save .mleko** downloads the draft as text. The player starts with the original [Conductor score](Conductor.mleko) each time you load the HTML.

| Bank | Exercise |
| --- | --- |
| [Patch](evidence/ConductorPatchSignals.png) | Route Energy, Bass, Air or Hit to the opposite deck’s Duck or Echo. Select a destination to adjust or remove its cable. Change direction to work on the other deck. [Section cues](evidence/ConductorPatchReactions.png) link flow, build, drop and break to Pull, Scatter, Flash and an optional Mix value. |
| [Stems](evidence/ConductorSidechains.png) | Patch an output to another stem’s sidechain. Each target accepts one trigger. Connecting a different one replaces it. The existing pads and Off control edit the same connections. |
| [Scenes](evidence/ConductorSceneTools.png) | Use the scene’s own Audition key to hold one arrangement. Copy and Paste transfer its four choices and fade. The fade shortens if needed. Earlier and Later swap complete spans. Duplicate appends a copy and extends the cycle by the span rounded up to a whole beat. Limits are 16 scenes and 256 beats. |
| [Conductor](evidence/ConductorDecisions.png) | With Adaptive active, follow the current section, focus deck and part choices. Tap a part to pin A, B, Both or Rest for this audition. Clear releases all pins. Write saves the pins to the section sounding at the moment you press it. |
| [Timeline](evidence/ConductorTake.png) | Choose Pull, Scatter or Mix. Choose a grid, press REC and turn the Write knob. Finish merges the take into the draft. Undo treats the whole take as one edit. Cancel abandons it. Finish before editing the source or closing. |

The timeline grid supports whole, half, quarter and eighth beats. Free or Alt-drag places a point to 0.001 beat. Recording in Free samples at eighth beats. A take starts at the first movement and updates the same grid positions on successive passes. The score holds up to 64 points. New points interpolate the other lanes. Mix automation and section Mix values take effect with Counterpoint off. Pull and Scatter remain active. REC writes parameter values into the score and does not capture audio.

### Source and recovery

Use **Ctrl+Space** or **Complete** for [suggestions](evidence/ConductorCompletions.png). Arrows move through the list, Tab or Enter accepts a choice and Escape dismisses it. **F8** or **Go to error** selects the [Blood diagnostic](evidence/ConductorDiagnostic.png). Correct the highlighted text to enable the controls again.

Recovery holds **one unapplied score**. If you see a recovery banner, choose **Restore** or **Discard** before editing again. While the banner is open, the older draft keeps that slot. By default the browser can restore the text after a reload in this tab. **Keep on device** opts into local storage across visits. When storage is unavailable, the draft stays in memory until you leave the page. Recovery stores score text and a timestamp. Audio and playback state are excluded. Export a score to keep a permanent copy.

[Phone patch](evidence/ConductorPatchPhone.png) · [Phone sidechains](evidence/ConductorSidechainsPhone.png)

## Console and handoff

[Open the offline player](dist/Carbon-Conductor.html) · [Follow the handoff guide](evidence/ConductorConsoleGuide.html) · [Example score](Console.mleko) · [Default score](Conductor.mleko) · [Compiler reference](COMPILER.md#carbon-conductor)

![Phrases, Harmony and Handoff side by side from the score guide](evidence/ConductorConsoleOverview.png)

## Try a handoff

In the standalone player, choose **Edit score → Open score** and load **Console.mleko** from this kit. Keep the two included tracks for this example. Its cues match those recordings. You can edit each bank from its controls or type directly into the highlighted source. On phones, use the **Source** key.

| Bank | What to try |
| --- | --- |
| [Phrases](evidence/ConductorConsolePhrases.png) | Set phrase length, search range and confidence. Adjust the weights for buildups, drops and breakdowns. Zero excludes a section. Recall **02** to find A’s drop at beat 31 or **03** for B’s at beat 44. The weight displays show the priority you set. |
| [Harmony](evidence/ConductorConsoleHarmony.png) | Choose Compatible or Exact. Set the semitone limit, change interval in beats and confidence. Recall **01** and press a note to change the root of the first passage. The keyboard writes an override without playing a note. **Auto** returns to detection. **Unpitched** leaves the passage unshifted. |
| [Handoff](evidence/ConductorConsoleHandoff.png) | The curve shows a 16-beat transfer inside a 32-beat lookahead. Shorten Duration, choose the arrival section, set the harmonic policy for the overlap and try the bass and resolution options. Use **Tension FX** for Scatter and Pull, then **Resolve FX** for Flash and Merge. |

Press **Apply score**. Open the phrase map, press **Cue mix** on the selected pair and press **Play both**. Listen for the transfer to B at the matched drops. The [match inspector](evidence/ConductorInspectorHandoff.png) cues the start of the overlap. Outside Handoff, [Cue both](evidence/ConductorInspectorPhrases.png) positions both decks before the matched section. The [key inspector](evidence/ConductorInspectorHarmony.png) steps through detected changes without moving playback.

### Write cues and overrides

Press **New**, choose the deck, beat and section or key, then **Add**. Beat zero is the first beat. Select a numbered memory to edit in place. Memories follow source order, eight per page, up to 64 in each bank. A manual cue takes precedence over section detection for that kind on its deck. Use your own cues with different recordings.

### Switch modes

The player starts on the original Conductor arrangement. Opening Handoff shows a preview. The first parameter edit writes a bypassed transition. Enabling Handoff switches off Counterpoint in the draft. Enabling Counterpoint switches off Handoff. Both retain their settings. Apply commits the draft. For a handoff, leave beat, phrase and key lock enabled and give the chosen arrival section a positive weight.

[Phone Phrases](evidence/ConductorConsolePhrasesPhone.png) · [Phone Harmony](evidence/ConductorConsoleHarmonyPhone.png) · [Phone Handoff](evidence/ConductorConsoleHandoffPhone.png) · [Five more score exercises](evidence/ConductorStudioGuide.html)

## Write an arrangement

Open **Edit score** and choose **Stems**, **Scenes** or **Conductor**. Press **Rules** on the front panel to go straight to the current section. The pads and knobs edit a draft. The highlighted `.mleko` text updates after every committed change. Edit the text directly to update the controls. On a narrow screen, use the **Source** key.

| Bank | What to try |
| --- | --- |
| [Stems](evidence/ConductorStudioStems.png) | Choose a deck and a part. Turn Level, set Mute or Solo, choose a motion and set its visual depth. In Sidechain, tap the part that should lower the selected stem. A dim pad cannot be a source. **Off** removes the connection. |
| [Scenes](evidence/ConductorStudioScenes.png) | Recall a scene with a numbered key. The strip shows the four parts over the whole cycle. Light one pad for each part to assign A, B, Both or Rest. Use **Split** to insert another scene and **Delete** to remove the selected scene. Every cycle starts at beat zero and can contain up to 16 scenes. |
| [Conductor](evidence/ConductorStudioAdaptive.png) | Select Flow, Buildup, Breakdown or Drop. Each part can follow either deck, both, silence, Auto, Focus, Other or the written Scene. Every and Fade are beat lengths. Confidence sets the minimum section confidence. Priority belongs to the selected section. |
| [Routing](evidence/ConductorStudioRouting.png) | Turn the trim, offset and speed knobs. Choose Energy, Bass, Air or Hit to drive ducking or echo. Set delay, send, depth and the visual responses for each written rule. |
| [Timeline](evidence/ConductorStudioTimeline.png) | Choose a clock deck and the Mix, Pull or Scatter lane. Use Prev and Next to recall a point. Move it in the graph or set its beat and the three values on the knobs. |

**Try a drop.** Select Conductor and press Drop. Assign drums and bass to Focus, vocals to Other, and harmony to Scene. When a drop takes priority, the winning deck supplies the rhythm section, its partner supplies the vocal and the current scene decides harmony. Apply the score to hear the new arrangement.

**Precision and keyboard control.** Drag a knob vertically. Releasing the pointer records one undo step. Type in the number underneath when you need an exact value. Normalised controls use 0–1. Use arrows for 0.02 steps and Shift with an arrow for 0.002. Scene timing steps by a quarter beat, or a hundredth with Shift. The decision interval uses whole beats. The scene start stays within its neighbours and respects both fades. On the pad matrix, move focus with arrows and press Space or Enter to assign the source. On [phones](evidence/ConductorStudioPhone.png) the adaptive grid turns so stems run across the top.

**Draft safety.** An invalid score disables Apply, Save and hardware edits until you correct the source. Closing leaves the main score alone. See the recovery instructions above. Apply commits to the player. Save exports the score without recordings.

[Front panel during playback](evidence/ConductorDecksLive.png) · [Phone stem routing](evidence/ConductorStudioPhoneStems.png) · [Hardware integration](hardware/README.md#score-editor)

## Play the instrument

Load a track on either deck or press **Play both** to try the included pair. Open **Stems** to change the individual parts. Use **Reduce motion** to hold the artwork and stop the automatic platter rotation. Metering and transport controls remain active.

## Sync and Timbre

The default score adds 15 live keys and knobs to the 44 existing deck and mixer controls and displays. The front panel uses `@opsydyn/effect-knobs` 0.1.0. Its clock and status lamp are separate from that count.

| Panel | What it does |
| --- | --- |
| **Beat Lock** · L | Arm or release the shared clock. The key shows your setting. The lamp reports **Armed** while waiting, **Locked** while the decks follow the grid, or **Free** when released. Other states explain problems with the pulse, range or match. |
| **Clock** | Read the lead deck, effective BPM, beat and cycle length. The strip below shows progress through the cycle. The display uses dashes when tempo is unavailable or the first beat is still ahead. |
| **Phrase** · P and **Key Lock** · K | Control section alignment and harmonic matching. Both need Beat Lock. A dimmed key retains its setting in the score. |
| **Adaptive** · C | Switch between the conductor and written scenes. Use **Rules** or **Scenes** to edit the current mode and **Phrases** to inspect the match. |
| **Timbre** · T | Bypass or engage pitch correction for tone colour. Beat Lock and Key Lock must be on. The three knobs still accept changes during bypass. |
| **Formants** | Keep the character of voices and instruments as pitch shifts. Double-click to return to 85%. |
| **Bass** | Align low frequencies to reduce dips during stretching. Reset to 90%. |
| **Transients** | Ease off the correction during sharp attacks. Reset to 80%. |

Drag a knob vertically or use the arrow keys. Shift gives finer control. Edits on the front panel update the current `.mleko` score. During playback the knob moves immediately and the engine groups changes over 160 ms. Use **Edit** beside Timbre for [the detailed controls](evidence/ConductorTimbre.png), including precise values from 0 to 1 in 0.001 increments. Changes there remain in the draft until **Apply score**. **Save .mleko** exports the draft.

Use the letter shortcuts outside focused controls and with the editor closed. [Panel design and implementation](hardware/README.md#performance-controls)

## Play the decks

| Control | How to use it |
| --- | --- |
| Jog wheel | Turn clockwise to move forward. The hub previews your position. Release to seek. One full turn moves 1.8 seconds. The deck continues to play during the gesture. |
| Cue | Return to the start, keeping the current play or pause state. A locked follower can snap to the nearest aligned beat. |
| Play / pause | Control just this deck. The centre button operates the pair. |
| Loop | Repeat the entire recording. |
| Lead | Make this deck the lead clock in the score. |
| Pitch | Move the vertical fader to trim tempo by up to 8% either way while preserving pitch. When the pair is armed or beat locked, either fader controls the leader. Switch off Beat lock for independent trims. |
| Tune | Press **Pitch** to switch the same fader to independent tuning. Press **Tune** to switch back. This offset changes pitch at the existing tempo. The automatic key shift and your trim add together, limited to ±6 semitones in total. The key inspector shows the effective offsets and nearest keys. |
| L and R | Stereo sample peaks for this deck after mixing and echoes, before master volume and limiting. Values beside the ladders are held peaks in dBFS. A red over indicator remains lit for 1.5 seconds of playback after a full-scale reading. |

Pitch and Tune retain their own settings when switching modes. Double-click the fader to centre the selected mode. Shift gives finer adjustments. Loading another track resets the deck's trims. These settings, playback position and loop state are local to the session. The Lead button edits the score.

For exact positioning, pause and use the focused wheel. Arrows move 18.75 milliseconds. Shift and an arrow move 1.875 milliseconds. Page Up and Page Down move 225 milliseconds. Turn off Beat lock to place a follower between beats. The wheel sets cue positions and does not synthesize vinyl scratching.

[Phone during playback](evidence/ConductorDecksPhone.png) · [Deck and mixer source guide](hardware/README.md)

## Play the mixer

Open **Stems** to show four gain knobs per deck and the illuminated **M** (mute) and **S** (solo) keys. Adjusting these controls edits the score. Applying a score updates the controls. The aluminium master knob and A/B fader are live performance settings.

- Drag a knob vertically or turn the wheel while it has focus. Drag the fader horizontally. Hold Shift for fine adjustments.
- With a mixer knob or the A/B fader focused, use the arrow keys for 2 percentage points at a time, or Shift and an arrow for 0.2. Home and End move to the limits. Double-click to reset. Master returns to 72%, each stem to 100% and balance to centre.
- Moving the fader takes manual control. Press **Auto** or **M** outside the mixer controls to follow the score again. Resetting the fader to centre keeps manual control active.

[Stem edits](evidence/ConductorHardware.png) · [Phone mixer](evidence/ConductorHardwarePhone.png) · [Control integration and rebuild](hardware/README.md)

## Playback and imports

A [45-second run of the previous release](evidence/endurance-original.json) reproduced a full-scale change in a routing coefficient at the first lead loop. The player fades from the choice that actually closed the previous pass. It also refreshes the evidence on very short loops. A follower loop alone keeps the current choice until the next decision beat. If a fade would extend past the end, it shortens to fit. This can produce a quick change in a very short final interval. See [loop timing](COMPILER.md#how-the-choice-is-made).

Multichannel imports now preserve centre and surround information in the stereo mix used for analysis, playback and stem export. The conversion assumes common channel orders and omits the dedicated effects channel. Mono and stereo keep their original signal path. See [channel layouts](FILES.md).

## Hear the handover

Open the HTML file in a recent desktop browser. Press **Play both** at a comfortable volume. The two included recordings were already part of Counterpoint. Press **C** or click **Adaptive** to compare the live choices with the fixed scenes at the same point in playback.

The example checks every two beats and fades over half a beat. It accepts section confidence of at least 65%. The highest priority qualifying section has focus. During flow the more active deck takes focus. The two traces on each pad show the upcoming stem envelopes from A above and B below. The brighter trace and letter show the selected source. The meters below show the actual blend through the fade.

| Lead beat offset | What happens in the example |
| ---: | --- |
| 0 | Flow starts with A on vocals and drums, B on bass and harmony. |
| 10 | [A builds](evidence/ConductorBuild.png). A keeps the drums, B supplies harmony and the bass falls away. |
| 16 | [B drops](evidence/ConductorLive.png). B takes drums and bass while A supplies the voice. The drop has higher priority than A's buildup. |
| 22 | [B breaks down](evidence/ConductorBreakdown.png). Drums and bass rest. The remaining two parts are chosen independently. |
| 32 | A takes focus on its drop. The rhythm section comes back on A and B supplies the vocal. |

## Make your own rules

1. Drop two local files onto the player in A, B order, or drop one onto the side you want to replace. Wait for analysis and separation. Playback uses local audio and requires no account, file tags or server.
2. Click a role pad to cycle its rule for the displayed section. Shift-click reverses direction. These edits go live immediately. For precise choices open **Rules**. The [visual editor](evidence/ConductorEditor.png) and highlighted text update each other.
3. In the example, try changing the drop's vocals from **Other** to **Auto** or set its bass to **Scene**. Change section priority to decide which musical event wins a conflict. Raise confidence to ignore more uncertain detections.
4. **Apply score** commits a valid draft. **Save .mleko** exports the rules. Load the corresponding recordings separately. The mixer still supports solo, mute, stem level, visual depth, motion and dry WAV export.
5. To start with an older Counterpoint score, open it, choose **Conductor** in the editor and turn it on. The editor adds all four rules. Disabling Adaptive preserves your written scenes and rules.

```mleko
conduct(every: 2beat, fade: 0.5beat, confidence: 0.65, enabled: true)
arrange(flow, priority: 0, vocals: auto, drums: auto, bass: auto, harmony: auto)
arrange(buildup, priority: 0.8, vocals: auto, drums: focus, bass: rest, harmony: other)
arrange(breakdown, priority: 0.9, vocals: auto, drums: rest, bass: rest, harmony: auto)
arrange(drop, priority: 1, vocals: other, drums: focus, bass: focus, harmony: auto)
```

`auto` scores whole combinations using measured stem levels, peaks, rhythm cohesion and contrast between the voice and accompaniment. A silent or muted candidate receives no strength. `focus` follows the winning deck and `other` follows its partner. Use a deck name to pin a role, `both` for an equal-power blend, `rest` for silence, or `scene` to reuse the written pattern. Fixed assignments respect mute and solo.

[Phone layout](evidence/ConductorPhone.png) · [Phone editor](evidence/ConductorPhoneEditor.png)

## Limits

Conductor is a deterministic musical scoring system. It cannot guarantee that two parts sound good together. Vocal and instrumental bleed can be noticeable, especially in mono or dense mixes. Harmony includes residual sound. A rest can leave echo tails. Short events may fall between decision beats. If detection struggles, pin the tempo and origin or write section cues in **Phrases**. Browser codec support and memory limit the files you can load. Allow 92.16 MB of retained source and stem PCM per stereo minute at 48 kHz before browser overhead.

## Earlier verification

- The [Patchbay example](evidence/conductor-example.json) was loaded through Open score. A cable change updated the audition while the live score stayed intact. The exported file matched the expected edit byte for byte. Applying it produced six keys, four routes and four section reactions.
- [Audition and takes](evidence/conductor-rehearsal.json) measured a Web Audio peak of 0.343 and then silence after muting all draft stems. The test compared the original source, both held playheads, solo restoration, temporary and written choices, take recording, cancellation, undo and redo. Output was muted at the browser.
- An early audition run missed one scheduling deadline during a whole-score replacement. Audition now queues 2.6 seconds ahead. The main player keeps its 1.4-second horizon. The rerun recorded zero misses in the measured interval. Sustained load and physical audio performance still need testing.
- [Signal patch](evidence/conductor-patch.json) and [scene and sidechain checks](evidence/conductor-scene-tools.json) exercise cables, gestures, structural edits and scene audition down to 320 pixels.
- [Editing and recovery](evidence/conductor-assist.json) verifies renamed decks, completion, Unicode diagnostic positions, reload, Restore, Discard and local storage opt-in. Managed Chromium blocked direct file navigation, so the test served the exact bytes at an intercepted offline origin. File storage rules vary by browser.

- The [build log](evidence/conductor-build.log) covers 108 Blood and 623 JavaScript tests, plus shared engine parity.
- [Editor checks](evidence/conductor-console.json) compare the applied plan, source text and downloaded score. They include invalid timing, mode changes, FX recall and undo.
- [Gesture and playback checks](evidence/conductor-banks.json) exercise 11 widths from 320 to 1512 px, full cue and key memories, mouse and emulated touch editing, cancellation, the Console score and a complete transfer to deck B.
- [Inspector checks](evidence/conductor-inspector.json) exercise both cue actions, cancellation, reopening and key navigation on both decks.

### Regression tests and earlier measurements

The kit retains the Studio [panel comparison](evidence/ConductorReview.html) and [playback report](evidence/Endurance.html) for reference. The endurance, audio calibration, stress and recovery figures below come from the earlier Studio release. The current player reuses its audio engine. Compare the player SHA-256 in individual browser reports to identify the build tested.


- [Offline rendering](evidence/conductor-audio.json) compared the mixer output against isolated test tones through two competing section maps, confidence rejection, fades, bypass and solo. Peak sample error across the measured windows was below 9 × 10⁻⁸ of full scale.
- The [real-time run](evidence/conductor-soak.json) measured 20 seconds of muted Chromium playback and the scheduled lookahead. It checked both decks' sections, individual gain and light values, interpolation near beat boundaries, beat lock, timing and queue continuity.
- An early run trimmed the second deck's first eight buffers. The player now prepares both decks before committing the start time. The [slow startup test](evidence/conductor-cold.json) adds 240 ms of work to the second deck and verifies that both decks still start together, with every buffer submitted ahead of schedule.
- [Browser checks](evidence/conductor-player.json) exercised 29 viewport widths from 320 to 1728 px, dropped recordings, all eight source choices, switching modes during playback, source round trips, invalid drafts and score downloads.
- [Deck tests](evidence/conductor-decks.json) covered both jogs, transport keys, leader changes, linked and independent pitch faders, tuning, the crossfader and all four meter channels. [Touch performance](evidence/conductor-performance.json) exercised both wheels and faders on a 390 px simulated phone and changed tempo and tuning during beat-matched playback.
- [Pitch accuracy](evidence/conductor-tune.json) used 12 frequency measurements on two known tones at 48 kHz, with both lead decks and automatic and manual offsets combined. [Meter calibration](evidence/conductor-meters.json) tested 15 signal conditions and compared 384,000 samples with and without the analyser taps.
- [Score hardware](evidence/conductor-studio.json) checks all eight adaptive choices, sidechain edits, timing constraints, split and deletion, invalid drafts, undo, redo and exact source round trips. [Timeline and signal tests](evidence/conductor-routing.json) check changing route counts, typed parameters and the compiled arrangement. [Interaction checks](evidence/conductor-surface.json) cover pointer and touch gestures, keyboard navigation, 16 scenes, layout and applying a draft during playback.
- [Panel checks](evidence/conductor-panel.json) verified lock dependencies, shortcuts, the Armed and Locked indications, coarse and fine knob steps, resets, draft isolation, exact score round trips, live changes and scheduled audio during bypass. [Editor mode checks](evidence/conductor-modes.json) exercised seven enable switches, undo, the compact layout, a 256-beat cycle and adding Timbre to a score that omitted the rule.
- [Mixer tests](evidence/conductor-hardware.json) checked the mounted controls, pointer and keyboard edits, score round trips, automatic balance, and changes during playback. [Simulated touch](evidence/conductor-touch.json) checked stem gain, mute, and 24 fader drags followed by Auto balance taps across six widths.
- [Deck A](evidence/endurance-A.json) and [deck B](evidence/endurance-B.json) each led a 90-second real-time run in muted Chromium. Both recordings were set to loop. The observer checked scheduling, routing, beat phase, tempo and buffer cleanup, and sampled the visible choices between fades. The map excludes decisions still queued at pause. The raw JSON also includes the lookahead. These are scheduling checks with browser audio enabled and device output muted.
- The initial build could redraw a number field while a pad strike was waiting to update its row. Pad events now finish before the next input. A [regression test](evidence/conductor-undo.json) strikes a pad, types a fade and presses Enter. It confirms that undo restores the fade first and then restores the pad. It repeats this 12 times.
- On that earlier build, a [separate first playback run](evidence/endurance-contention-A.json) recorded three scheduling misses while multiple builds and browser tests ran together. The [concurrent player test](evidence/conductor-player-contention.json) recorded one, and the [concurrent touch run](evidence/conductor-touch-contention.json) recorded three. The results above cover runs with less CPU contention. The player can underrun during sustained heavy load.
- [Six 30-minute simulations](evidence/conductor-laps.json) exercised short and long loops at 100 Hz, alternating lead decks. They compared native weights around each wrap against an independently calculated equal-power fade. The most compressed case had just 36 ms left for a fade. Simulated clocks use synthetic evidence and do not render audio.
- [Full stereo output](evidence/conductor-mix.json) compares two 20-second offline renders at 48 kHz. The same 2,000 positions and pitch settings drove Adaptive and fixed scenes. The analysis includes the compressor, output waveshaper and echoes. It checks sample peaks, silence, stereo difference, level-matched differences and low-end energy with a fourth-order 120 Hz Butterworth filter. These results apply to the bundled pair at the default level.
- [File import checks](evidence/conductor-files.json) cover 10 drop scenarios including a centre-only 5.1 WAV, a corrupt file and overlapping imports.
- [Interruption checks](evidence/conductor-recovery.json) hold the scheduling timer briefly, then for longer than the audio queue. The second hold deliberately causes an audible gap. The test requires exactly one reported queue miss and verifies the resumed positions, solo playback, seeks, speed changes and cleanup.
- Also on the earlier build, in the [first interruption test](evidence/conductor-recovery-first.json), the position read after refilling the queue was about 93 ms ahead on deck A and 97 ms ahead on B. The [second interruption test](evidence/conductor-recovery-second.json) checked the actual scheduled restart as well. The positions matched the held tracks to within a microsecond, but 34 of 1,728 buffer starts were late and 16 had trimmed prefixes over the whole test. The test now also tracks each operation separately.

Physical listening, touch on a physical device, sustained real-time performance on other devices and hardware GPU performance remain unverified. This is an independent prototype. The main app, shared Effect Knobs package and earlier prototypes are unchanged. The meters display sampled peaks in a rolling window. They are unsuitable for certified true-peak or integrated loudness measurements.

## Reproduce

With Blood 0.0.19, Node 24, Python 3, Playwright, Chromium and FFmpeg installed, run the following inside the unpacked project. The suite reads the local HTML into an offline page, so it needs no file server or user gestures. Browser timing, screenshots and JSON can change. Verify the original checksums first.

```sh
sha256sum --quiet -c CHECKSUMS.sha256
./verify-endurance.sh
```

To check Phase 2 alone against the included player, run

```sh
node --test tests/rehearsal.test.mjs
node tools/check.mjs ./Patchbay.mleko
python3 -B tests/conductor-rehearsal.py
python3 -B tests/conductor-patch.py
python3 -B tests/conductor-example.py
python3 -B tests/conductor-scene-tools.py
python3 -B tests/conductor-assist.py
python3 -B tools/studio-guide.py --patchbay
python3 -B tests/studio-guide.py --patchbay
```

For Phrases, Harmony and Handoff, run

```sh
python3 -B tests/conductor-console.py
python3 -B tests/conductor-inspector.py
python3 -B tests/conductor-banks.py
python3 -B tools/studio-guide.py --console
python3 -B tests/studio-guide.py --console
```

The [runner](verify-endurance.sh) stops on the first failed check and returns a nonzero exit status. A successful run produces the [interactive report](evidence/Endurance.html) and [desktop](evidence/Endurance.png) and [phone](evidence/EndurancePhone.png) screenshots. The previous release's baseline JSON stays archived. To run for 30 minutes per leader, set `LEAD_A_SECONDS=1800 LEAD_B_SECONDS=1800` before the command. The default live runs total three minutes and the other checks take additional time.

[Project licence](LICENSE) · [Blood licence](licenses/blood/LICENSE) · [Third-party notices](licenses/blood/THIRD-PARTY-NOTICES.md)
