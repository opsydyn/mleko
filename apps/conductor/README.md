# Mleko experimental lab

[PR #72](https://github.com/opsydyn/mleko/pull/72) · [Mac verification and open release gates](VERIFICATION.md)

[Mac setup and local agent instructions](MAC-HANDOFF.md) · [Compiler and DSL](COMPILER.md) · [Prototype history](MILESTONES.md) · [Synapse Spectrum](synapse/spectrum/README.md)

From this folder with Node 24, npm and Python 3, run `npm run setup`, `npm run build:lab` and `npm start`. Open [Instruments](http://127.0.0.1:8765/Mleko.html) or [Conductor Live](http://127.0.0.1:8765/Carbon-Live.html). Start Spectrum separately with `npm run synapse:spectrum`. The default `npm run build` packs only the live desk.

## Conductor Live / Perform

[Starting score](Live.mleko) · [Controls](hardware/README.md) · [Recording internals](SAFEGUARD.md) · [Milestones](MILESTONES.md)

Perform is an independent Conductor Live build for playing a set through two reusable decks. The HTML contains the Blood/WASM engine, SIMD renderer, local demo material and Effect Knobs controls. Everything runs on your device. It uses its own recovery directory and session slot. No changes to the main app or shared hardware library are required.

## Synapse

[Synapse](synapse/README.md) is a separate agent visualiser built with Blood/WASM and Effect Knobs. From this directory run `npm run setup` once, then `npm run synapse:build` and `npm run synapse`. Open the printed address to replay the demo or connect to a local event stream.

## Standalone project

From the Mleko repository root, use Node 24 or later and Python 3.

```sh
cd apps/conductor
npm run build
npm start
```

Open [Conductor](http://127.0.0.1:8765/Carbon-Live.html). The player runs independently of the main app. This project uses its own npm lockfile in `hardware` and stays outside the root Bun install, development server and deployment jobs.

The initial build works offline with the checked WASM binaries and prebuilt controls. To develop controls, run `npm run setup` once, then `npm run build` after changes. npm links [Effect Knobs](../../packages/effect-knobs) directly and reads the same [Pleat archives](../../vendor/pleat) as the rest of Mleko. The build verifies the control inputs, including the shared TypeScript sources. Run `npm test` for the regression suite and `npm run verify` for browser and capture checks.

## Perform

Use current desktop Chromium. For consistent access to recovery files, use a stable local address. From this folder, run `python3 -m http.server 8765 --bind 127.0.0.1 --directory dist` and open [the player](http://127.0.0.1:8765/Carbon-Live.html). Reopen with the same browser profile, protocol, host and port. Some browsers restrict storage or audio processors on local files.

1. Press **Play Both**. The handoff readout predicts the next role change in beats. If a loop will wrap sooner, the display counts down to the loop.
2. **Hold** keeps the current balance and stem routing while both clocks advance. **Take over** puts the crossfader in your hands. **Return** releases the override and resumes the score at the current beat. Seeking or restarting clears a hold. Use Return to release a manual balance.
3. **Compose** opens gestures, recorded passes, scenes and movie controls. **Perform** brings both decks, the mixer and headphone controls back into view. Switching work surfaces keeps the audio graph and any running take alive. **Edit score** opens the typed score editor.
4. **Audience** opens one clean 1920 × 1080 canvas in a separate window. Allow pop-ups for the player. Move it onto a second display and double-click the picture or press F for fullscreen. Click **On air** on the desk to close it. The window uses one outstanding render at a time and may skip late preview frames. Its refresh rate depends on the display and browser.
5. The three motion controls are independent. **Still monitor** affects the operator. **Motion out** switches the audience picture to **Still out** and can be set before opening the window. **Setup → Next movie** sets the recording. A still take stays still during replay. Full motion can include flashes. Start with still output if anyone is sensitive to movement or flashes.

## Preparing a take

* The four displays report audio, score, video and estimated space. **Score** toggles linked capture. **Video** switches between live encoding and a deferred render. **Setup** exposes monitoring, recovery, movie motion and sharing. The storage estimate is approximate and depends on browser quota.
* **Arm** checks available storage and prepares the recorder and live encoder without printing audio. Press **REC** when ready. Arm is optional. **Cancel** or **STOP** cancels preparation or a pending count-in. During recording, STOP finishes the take. The score editor retains a Stop key while recording.
* Enable **Next bar** before REC for a four-beat count based on the playing master or solo deck. Start a deck if the display asks for one. The audio clock schedules the next eligible downbeat at least 50 ms ahead. If the grid is unreliable or the loop has no downbeat, adjust the grid, release the loop or turn off Next bar. This mode assumes four beats per bar.

## Correct one pass

1. Enable Score and record through at least three loop cycles. STOP the take, choose **Compose** and find **Take automation**. Each backwards clock jump of at least one eighth of a beat starts a pass, including a manual rewind.
2. Choose **Pass 2** and a destination such as `ring.morph`. Select an absolute sample frame with the scrubber or number field. Use **Prev** and **Next** to find movements, **Cue** to listen, and **Set** to apply a percentage with a hold or linear curve.
3. Changes stay inside the selected pass. **Revert** restores one point, **Undo** backs out a recent edit, and **Reset** clears corrections for that pass. The original controller events and printed stereo stay intact. The UI distinguishes stage and movie changes from control readbacks.
4. **Export session** preserves the corrections. Render **Movie** again for the revised picture. The plain .mleko score describes the reusable performance, while the session retains sample positions, the exact take and its corrections. Local recovery checkpoints preserve the recording as captured.

## Play a continuous set

1. Load your first two tracks. Enable **Link**, choose your movie settings and press **REC**. Let deck A lead into B using the score or the deck controls.
2. When **Load A** lights up, choose the next file or drop it on the left. B keeps playing while Blood analyses the new track. **Hold A** means that deck is still in use. Finish the handoff or pause A and release its headphone cue. Drop just one file during linked recording.
3. When the file is ready, start A at your chosen cue or use the next scored handoff. B now leads into A. Reuse B for the following track. The physical controller lanes, hot cues and stem routes stay with their decks.
4. Open **Set list** to see the two initial tracks and each successful load. Times mark the instant a file became available, which can precede its first audible beat. After **STOP**, **Cue** moves the take to that sample. **Original** retrieves a supplied source file.
5. Export a **Session** to keep the current setup, all available original files used in the take, the editable score and the recorded performance together. **Recovery** keeps the recorded mix, gestures, stage and set list. It does not duplicate original tracks. An exported session can contain private original audio and file names.

The score still uses two typed deck roles. The player applies the same checked score to the next pairing, reversing the transition direction when needed. The starting [Live.mleko](Live.mleko) stays portable. Load times and actual performance history belong to the take and session.

[Memory and session format](CONTINUOUS.md)

## Playing and recording

1. Choose **Still monitor** if you prefer a stationary stage on screen. The monitor follows the operating system motion preference on startup. Choose **Still** under **Next movie** before REC for stationary movie output. **Full** can contain flashes and fast motion even on a still monitor.
2. Drop a track on either deck or use the bundled pair. Choose **Link** to capture stereo, gestures and stage data. **Live** adds encoding during recording. Turn Live off for deferred rendering. Turn Link off for stereo alone.
3. Check the estimated remaining time and recording mode under **Setup**. The main **Master** gain and mute affect the printed signal. **Monitor** controls main listening volume. **Mute Out** silences physical listening outputs including cue while recording continues.
4. Press **REC** and wait for recording to begin before the first cue. Press **Play Both** or start individual decks. The saved time indicates the last closed checkpoint. Avoid sleeping the machine or suspending the tab.
5. Press **STOP** and wait for the take to finish. **Play** auditions the recorded mix through the monitor path. **WAV** downloads 24-bit PCM stereo with RF64 for long files.
6. **Session → Export session** includes the current decks, their source audio where supplied, the editable project and the retained take. New linked takes also retain the original tracks replaced during recording. Older session formats still have a 512 MiB limit per source. Save your finished movie separately.
7. **Public** is the default for **Movie** and **To disk**. The resulting MKV contains picture and stereo. Choose **Archive** to include the applied score, including comments and controller mappings. The two versions use identical encoded media for the same live take. Archive alone cannot recreate a session's chronological controller stream. **To disk** requires the browser's file picker API.

## After an interruption

Open **Setup → Recovery**. Its key shows the number of local takes when present. Select a take, press **Recover** and confirm. The recorder verifies consecutive checkpoints and stops at the first unreadable or missing segment. A partial recovery explicitly warns that the tail may be missing. It never joins audio across a gap.

* The recovered take opens paused. Use **Play**, **WAV**, or render its linked stage with **Movie**. The original source tracks are not needed for this playback.
* **Recovery → Download take score** exports the recovered linked score. Open it separately in the score editor to resume editing. Recovering a take leaves the currently loaded score and decks alone. Export a session before leaving to preserve the original source tracks as well.
* **Unload take** releases the loaded copy and its temporary movie. The local checkpoints remain available. **Remove** permanently removes a selected recovery copy after confirmation. Another tab or an in-progress download can hold a file open.
* **Keep on device** requests persistent browser storage. The browser may decline. **Clear unused movie files** removes abandoned movie spools in the shared Safeguard cache after confirmation. It leaves active files, audio checkpoints and downloads alone.
* This build retains local checkpoints including audio, score and recorded gestures until removed or evicted. Private browsing, clearing site data or changing browser profile can lose access. Keep independent exports of important work.
* Without writable private storage and Web Locks, choose **Allow temporary recording** in Recovery to use session-only chunks. This mode has no restart recovery or live encoder. Download the WAV and export a session before leaving.

## Build and verification

Use Node 24 or later. Run `npm run build` to regenerate the player from the bundled controls and binaries. Run `sh test.sh` for the regression suite. Run `sh verify-perform.sh` to rebuild, run regression tests and exercise the desk, audience, session editing, streaming, recovery and 1080p60 capture in Chromium. Browser tests use Python 3, Playwright, Chromium, FFmpeg and ffprobe. Run capture tests sequentially on an idle machine. Use `LONG_SOURCE=1 sh verify-perform.sh` to include the 30-minute input scan. Run `python3 -B tests/perform-evidence.py` for a quick consistency check of the saved reports against the packed player. Generated reports and screenshots stay in the local `evidence` directory.

The audio clock and WAV/RF64 headers use the existing Blood engine. To rebuild that binary use Blood 0.0.19 from the engine directory with `blood build mleko --target wasm32-unknown --emit cdylib -o ../dist/mleko.wasm`. The stage's SIMD helper uses `sh tools/build-live-raster.sh`. The optional hardware rebuild runs `npm ci` and `npm run build` inside hardware. The runtime has no package installation step.

Earlier milestones are documented in [the prior roadmap](ROADMAP.md) and [the compiler history](COMPILER.md). Perform builds on the Continuous deck rotation and Safeguard recording paths. The desk, window management, bar scheduling and take edits live in the host. The checked Live score and Blood/WASM kernels are unchanged.
