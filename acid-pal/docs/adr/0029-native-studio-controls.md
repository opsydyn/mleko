# ADR 0029 — One transport for two studio windows

Accepted for Phase 3.5. Extends [the native dials](0028-native-dials.md) and [take recording](0026-studio-takes.md).

## Session ownership

Keep the selected oscillator, requested period, score, transport, recorder, export job and edit history in the Rust session. A Play command names only a mode. The host resolves all other settings at start. Replay uses the take's own oscillator and restores the live holds afterward. An open or demo load invalidates gestures from the old score and keeps the chosen period.

Use the DOM-free Effect Knobs `StepRow` selection model and `PushButton` actions alongside the existing dials. JavaScriptCore produces the LCD segments, meter level, key descriptions and commands. AppKit draws and focuses the keys, confirms clearing a take and chooses local paths. Both windows call the same Rust dispatcher. The editor cursor is local to the native panel. The web roll follows the selected bar and committed notes.

## Ordering and timing

The AppKit run loop samples the existing audio meter at 20 Hz during playback and export, also during drag tracking. One snapshot feeds both views. The embedded Mac page leaves polling to the host. The test bridge retains a polling fallback. Display refresh does not schedule a note or change a callback.

Every full snapshot has a serial that increases across file loads. A delayed response may acknowledge a web gesture without changing a newer playback state. Manual values have their own versions and epochs so a stale notification cannot displace a newer hold. Limit the native push queue to one evaluation in progress, the latest snapshot and the latest controls. Encode filenames and error messages as JSON data. Send the leading web turn immediately, coalesce further drag events per frame and flush on release or loss of focus. This keeps an initial web hold available when the next action is native Record.

## Pattern edits

Allow edits only while stopped, with an unlocked score and no attached take. Check epoch, revision, bar and one-based step. Pass the changed note, tie or rest through the score's existing validation for every occurrence and the loop seam. An invalid slide, tie or range leaves the old score intact. Undo applies the previous step as a fresh revision. Score edits never rewrite an existing take.

Undo history ends at a successful Save Score. A pending change blocks Open and Demo and triggers a close warning. Save Score, Save Take and WAV use distinct operations and create new files. Playback always starts at the first bar. Bar browsing is for editing only. See the [performance guide](../phase-3-performance.md).
