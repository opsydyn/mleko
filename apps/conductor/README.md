# Mleko · Conductor Live / Continuous

[Player](dist/Carbon-Live.html) · [Starting score](Live.mleko) · [Controls](hardware/README.md) · [Recording internals](SAFEGUARD.md) · [Verification](evidence/README.md)

Continuous is an independent Conductor Live build for playing a set through two reusable decks. The HTML contains the Blood/WASM engine, SIMD renderer, local demo material and Effect Knobs controls. Everything runs on your device. It uses its own recovery directory and session slot. No changes to the main app or shared hardware library are required.

## Play a continuous set

1. Load your first two tracks. Enable **Link**, choose your movie settings and press **REC**. Let deck A lead into B using the score or the deck controls.
2. When **Load A** lights up, choose the next file or drop it on the left. B keeps playing while Blood analyses the new track. **Hold A** means that deck is still in use. Finish the handoff or pause A and release its headphone cue. Drop just one file during linked recording.
3. When the file is ready, start A at your chosen cue or use the next scored handoff. B now leads into A. Reuse B for the following track. The physical controller lanes, hot cues and stem routes stay with their decks.
4. Open **Set list** to see the two initial tracks and each successful load. Times mark the instant a file became available, which can precede its first audible beat. After **STOP**, **Cue** moves the take to that sample. **Original** retrieves a supplied source file.
5. Export a **Session** to keep the current setup, all available original files used in the take, the editable score and the recorded performance together. **Recovery** keeps the recorded mix, gestures, stage and set list. It does not duplicate original tracks. An exported session can contain private original audio and file names.

The score still uses two typed deck roles. The player applies the same checked score to the next pairing, reversing the transition direction when needed. The starting [Live.mleko](Live.mleko) stays portable. Load times and actual performance history belong to the take and session.

[Continuous recording](evidence/continuous-capture.png) · [Set list](evidence/continuous-list.png) · [Memory and session format](CONTINUOUS.md)

## Playing and recording

Use current desktop Chromium with site storage enabled. For consistent access to recovery files, use a stable local address. From this folder, run `python3 -m http.server 8765 --bind 127.0.0.1 --directory dist` and open [the player](http://127.0.0.1:8765/Carbon-Live.html). Reopen with the same browser profile, protocol, host and port. Opening the single HTML directly also works in browsers that provide the required local file APIs. Some browsers restrict storage or audio processors on local files.

1. Choose **Still monitor** if you prefer a stationary stage on screen. The monitor follows the operating system motion preference on startup. Choose **Still** under **Next movie** before REC for stationary movie output. **Full** can contain flashes and fast motion even on a still monitor.
2. Drop a track on either deck or use the bundled pair. Choose **Link** to capture stereo, gestures and stage data. **Live** adds encoding during recording. Turn Live off for deferred rendering. Turn Link off for stereo alone.
3. Check the estimated remaining time and recording mode on the Safeguard strip. The main **Master** gain and mute affect the printed signal. **Monitor** controls main listening volume. **Mute Out** silences physical listening outputs including cue while recording continues.
4. Press **REC** and wait for recording to begin before the first cue. Press **Play Both** or start individual decks. The saved time indicates the last closed checkpoint. Avoid sleeping the machine or suspending the tab.
5. Press **STOP** and wait for the take to finish. **Play** auditions the recorded mix through the monitor path. **WAV** downloads 24-bit PCM stereo with RF64 for long files.
6. **Session → Export session** includes the current decks, their source audio where supplied, the editable project and the retained take. New linked takes also retain the original tracks replaced during recording. Older session formats still have a 512 MiB limit per source. Save your finished movie separately.
7. **Public** is the default for **Movie** and **To disk**. The resulting MKV contains picture and stereo. Choose **Archive** to include the applied score, including comments and controller mappings. The two versions use identical encoded media for the same live take. Archive alone cannot recreate a session's chronological controller stream. **To disk** requires the browser's file picker API.

## After an interruption

Open **Recovery** on the Safeguard strip. Its key shows the number of local takes when present. Select a take, press **Recover** and confirm. The recorder verifies consecutive checkpoints and stops at the first unreadable or missing segment. A partial recovery explicitly warns that the tail may be missing. It never joins audio across a gap.

* The recovered take opens paused. Use **Play**, **WAV**, or render its linked stage with **Movie**. The original source tracks are not needed for this playback.
* **Recovery → Download take score** exports the recovered linked score. Open it separately in the score editor to resume editing. Recovering a take leaves the currently loaded score and decks alone. Export a session before leaving to preserve the original source tracks as well.
* **Unload take** releases the loaded copy and its temporary movie. The local checkpoints remain available. **Remove** permanently removes a selected recovery copy after confirmation. Another tab or an in-progress download can hold a file open.
* **Keep on device** requests persistent browser storage. The browser may decline. **Clear unused movie files** removes abandoned movie spools in the shared Safeguard cache after confirmation. It leaves active files, audio checkpoints and downloads alone.
* This build retains local checkpoints including audio, score and recorded gestures until removed or evicted. Private browsing, clearing site data or changing browser profile can lose access. Keep independent exports of important work.
* Without writable private storage and Web Locks, choose **Allow temporary recording** in Recovery to use session-only chunks. This mode has no restart recovery or live encoder. Download the WAV and export a session before leaving.

## Build and verification

Use Node 24 or later. Run `node tools/pack-carbon.mjs --live-only` to regenerate the player from the bundled controls and binaries. Run `sh test.sh` for the regression suite. Run `sh verify-continuous.sh` for offline browser tests and the streaming benchmark. The inherited `sh verify-safeguard.sh` exercises additional failure paths. Browser tests use Python 3, Playwright, Chromium, FFmpeg and ffprobe. Run capture tests sequentially on an idle machine.

The audio clock and WAV/RF64 headers use the existing Blood engine. To rebuild that binary use Blood 0.0.19 from the engine directory with `blood build mleko --target wasm32-unknown --emit cdylib -o ../dist/mleko.wasm`. The stage's SIMD helper uses `sh tools/build-live-raster.sh`. The optional hardware rebuild runs `npm ci` and `npm run build` inside hardware. The runtime has no package installation step.

Earlier milestones are documented in [the prior roadmap](ROADMAP.md) and [the compiler history](COMPILER.md). Continuous extends the Safeguard capture and replay path in this build.
