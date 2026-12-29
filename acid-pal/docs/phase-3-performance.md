# ACID PAL 0.3.5 · Native performance panel

Open **ACID PAL.app** on a Mac and press **⌘K**. The floating Effect Knobs studio and the main web window share one Rust voice, score, playhead and recorder. Start with your monitoring volume low.

## Try a phrase

1. On the built-in Pressure Evolution score, select step **04**. Press **Pitch +**, **Accent** and **Gate +**. The main window's roll follows each edit. An orange dot shows an accent, an arrow shows a slide and the green line shows gate length.
2. Press **P** to play. The bright green step follows playback. Turn Cutoff, then use **Esc** to stop. Click **Hold** under Cutoff to return it to the score.
3. Use **Undo** to back out individual changes or **Save Score** to keep the edited sequence in a new JSON file. **An edit changes every occurrence of the stored pattern.** Bar browsing leaves playback set to start from bar one.
4. Press **R**. Move the five dials in either window. Press **Esc** to keep a short take, then **T** to hear it. **Save Take** keeps the score, oscillator and knob moves together. **WAV** exports the stored performance as 24-bit mono PCM at the recorded rate.

## Controls

| Area | How to use it |
| --- | --- |
| Transport | **Play** starts at bar one. **Stop** ends a pass with a short fade or cancels a WAV export. **Reset** releases all five holds. |
| Output | Choose **Saw** or **Square** and request **512** or **256** frames while stopped. The footer reports output size and xruns after playback. The web window has more timing detail. **⌘T** copies the timing report. |
| Files | **Open** accepts a local score or a desktop take. **Demo** reloads Pressure Evolution. Use new filenames for every save. **Save Score** stores the score with its original patch. Use a take to capture oscillator overrides and manual turns. |
| Steps | Use **Bar −** and **Bar +** to browse. Selecting a pad leaves the music unchanged. Use **Pitch ±** for semitones and **Gate ±** for lengths from 1 to 11 twelfths of a step. |
| Articulation | **Accent** and **Slide** toggle the selected note. A slide must reach a following note, including across repeats. **Tie** extends the preceding sound. **Rest** removes a note. **Note** creates a note on a rest or tie using the preceding pitch in this pattern, defaulting to C2. Invalid edits leave the pattern unchanged. |
| Voice | Drag vertically, use the wheel or use arrow keys. Hold **Shift** for fine movement. **Auto** captures the current value. Amber **Hold** releases it to score automation or to the recorded moves during Replay. |
| Recording | **Record** captures the five knob lanes, including initial holds. **Replay** uses the recorded oscillator. Live changes made over Replay expire when it ends. **Clear** asks before removing the in-memory take and leaves files on disk intact. |

Use **Tab** or **Shift Tab** to move between enabled controls. **Space** or **Return** activates the focused key or toggles a focused dial's hold. **P** plays in the native window. The web window keeps **Space** for playback. **R**, **T** and **Esc** work in either window.

Step changes require a stopped, unlocked score with no attached take or active export. Save any take you want to keep, then clear it to edit the score. Unsaved notes block **Open** and **Demo** until you save the score or undo the edits. Saving a score clears its undo history. A WAV alone leaves the take marked unsaved.

## Verification

The [Mac build and test commands](phase-3-studio.md) cover the app and both UI bundles. Run `bash tools/build-studio.sh` from the Rust package on macOS with Xcode Command Line Tools, current Rust and Node with npm. Keep the sibling Effect Knobs and Pleat folders. The build script runs Apple's signature verification, the bundled JavaScriptCore control check and the offline audio comparison.

The Linux tests run the native Effect Knobs module without a DOM. They exercise step selection, bounds, disabled actions, confirmation, playback lights and stale snapshots. Rust tests cover repeated patterns, invalid slides and ties, lock state, revision checks and undo. The browser harness drives the real Rust session through a local adapter, simulates native input, compares the two views and checks the saved take and WAV against the CLI. Chromium exercises polling. WebKit simulates the host display timer. These tests use a private null output.

The Apple Silicon development build targets macOS 13 or later. It was cross-compiled on Linux and signed ad hoc. It has no Apple notarization. Use the local build if Gatekeeper blocks it. Native panel images are previews rendered from the drawing code. A Mac is still needed to verify launch, AppKit drawing, input focus, VoiceOver, dialogs and Core Audio.

For the next pass, repeat the [Mac timing checks](phase-3-studio.md#measure-on-a-mac) with the native panel hidden and visible. Run Play, Record and Replay at both 512 and 256 frames while switching windows and moving the dials. Keep the actual period and timing counters for each pass. The [previous Linux timing failures](phase-3-dials.md) and physical TB-303 and MIDI checks remain open.
