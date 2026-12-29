# ADR 0026 — Record native knob performances on the audio clock

Accepted for Phase 3.2. Extends the [one-voice studio](0025-native-studio.md).

## Keep the played performance reproducible

Use the Evolution voice, one validated score snapshot and one pass. Each desktop take includes the selected oscillator, actual sample rate, applied targets and the optional frame where Stop cancelled future events. The score snapshot retains the original patch, revision and lock state. Opening a take never applies a branch operation.

The [earlier Steps format](0008-sweep-and-takes.md) has its own 48 kHz conventions. Desktop takes cover the full score range, including the 36-bar Pressure performance. Version the new document as `acid-pal/studio-take/1` and preserve existing Steps imports. Enable serde_json's round-trip float parser for the studio so serialized targets reproduce the same binary floats. Validate the entire document before replacing the current session.

## Record at the input to the voice

Store changes at the callback's first rendered frame in lane order. Several window events can collapse into the latest target at that instant. Record initial holds at frame zero with the same five-millisecond ramp as live playback. A null value hands the control back to score automation. A discrete stop wins over any pending knob change. Its stored frame preserves event cancellation even when the fade crosses a note or slide.

Preallocate 65,536 changes and a separate one-slot rtrb transfer before starting the stream. At completion move the whole recording to the session. A stalled display cannot consume its space. If the recorder fills, continue audio and honor Stop. Reject the incomplete take and retain the previous one. Only the control thread serializes, picks files and starts export work.

## Replay and export

Split rendering at each stored change and at Stop. Replay can use a different block size. At another sample rate, convert every position from its absolute source frame, round to nearest and coalesce collisions per control. Calculate decay coefficients at the new rate in advance. Keep the score, recorded moves and live overrides as separate layers. A live return chases the moving recorded target.

Use the recorded rate for WAV output. Run the same replay in 1,024-frame blocks on a worker with 24-bit mono quantization. No gain, limiter or other processing is added. File creation refuses existing names. A cancelled render removes its incomplete output. Saving the JSON remains a separate explicit action.

This captures the instrument's intended signal and control sequence. It cannot reproduce analogue output coloration, a driver glitch, a lost callback in wall time or another application's audio. Compare device timing separately using the [Mac protocol](../phase-3-studio.md#measure-on-a-mac).
