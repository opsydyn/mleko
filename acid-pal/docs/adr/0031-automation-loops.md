# ADR 0031 — Separate playback, display and printing

Phase 3.7 builds on [the chain studio](0030-chain-studio.md) in portable Rust and the offline browser. Native Mac work is deferred.

## Scheduling and measurement

Keep the live Evolution voice, capture cursor and launches on the sample clock. Reuse the peak accumulated in Rust across every sub-block. A read consumes that peak once and computes the five displayed values once. Pre-create a view onto the common 128-frame output in the worklet. Other block sizes use the existing bounded scratch buffer.

Present the latest position on a browser animation frame. Coalesce intermediate meter values by maximum. Refresh immediately for edits, cue acknowledgements and completion. Separate the Effect Knobs LCD, bank, bar order, automation plot, step row and dials so unchanged inputs can skip view construction. A late paint cannot move a downbeat.

For diagnosis, play the same take through the real worklet with and without display updates. Use the resulting timestamped telemetry to feed the same UI from a silent worklet. Run that clock alone too. Measure independently from JACK and offline parity. Chromium's requested latency, base latency, worklet block length and the output device period are different quantities.

On Linux pair the live JACK test with a buffered control. Prepare the same cue changes and automation before activation. In the control callback copy consecutive blocks from that memory into the same capture buffer. Compare both captures with a 128-frame replay. Measure gaps between callbacks separately from time filling the buffer. A late start can lose audio even if every fill finishes well inside its period. Sample Linux guest CPU counters outside the callback to characterize each run. These counters cover the whole guest, so they cannot attribute an individual underrun.

## Score and recording

Write only held lanes. A single downbeat gets the target value. A multi-bar ramp preserves its first value and reaches its target on the final selected downbeat. Use logarithmic travel for frequency and decay time, linear travel for resonance, envelope depth and accent. Round the two physical units to whole Hz and ms. Resolve omitted decay points from the patch, so existing scores keep their original representation. During synthesis, interpolate the envelope loss per sample geometrically. The short accented decay remains a separate circuit path.

Keep all changes behind the score's revision and lock checks. Editing an automation point leaves repeated note patterns alone. An editable score describes a plan. The recorded order and manual turns in an attached take describe what actually played.

## Printing

Choose the bar range in the original sample timeline. Render from frame zero and discard the prefix to preserve incoming oscillator, filter, slide and control state. Keep exactly the difference between the two absolute boundaries. Apply a raised-cosine taper over two milliseconds at each end. This trades the very edges of the original audio for a zero-valued join and keeps every note on its original clock.

Rebase the selected MIDI and score to bar one while preserving the original bank and lock. Validate the new closing slide and reject incomplete recorded bars. Include the complete source and frame bounds for reproducibility. A later synth render of the clip alone can differ because it starts with a fresh voice.

The worker can also hand the exact quantized PCM to a looping audio buffer. The buffer source repeats on the audio clock until stopped. Release the worker before playback and leave gestures to the live transport. Limit in-memory preview to 16,777,216 mono samples, with one 64 MiB float copy on each side of the transfer at most. The ZIP writer streams the audio in chunks, so longer regions can still be exported. See [the operator guide](../phase-3-automation.md).
