# ADR 0018 — Rust reference and byte comparisons

Accepted. This supersedes the language choices in [ADR 0001](0001-local-first.md) and [ADR 0002](0002-first-instrument.md).

Complete ACID PAL in Rust before assessing Blood. Keep the score, edits, control logic, event scheduler, MIDI compiler, synth and native renderer together in Rust. Keep Effect Knobs and the TypeScript browser interface. The comparison concerns the observable outputs of the instrument. Compiler binaries and private memory layouts are outside its scope.

## Reference v1

This is a Phase 1 checkpoint. At completion, freeze the final Rust revision, build details, inputs and outputs before starting any Blood work. Retain this checkpoint for historical comparisons. Version deliberate changes to the fixtures or expected bytes separately so a later change cannot silently redefine a previous result.

Run `acid-pal parity capture DIRECTORY` with a new directory. The two inputs come from `compositions/ap-001` and are embedded at build time. No audio or MIDI device is opened.

| Output | Recipe |
| --- | --- |
| `line.json`, `evolution.json` | Parse and save `line.json` and `pressure-evolution.json` respectively using the native score writer. |
| `mutated.json`, `transposed.json` | Mutate line revision 0 with seed 303 and amount 35%. Transpose the resulting revision 1 down five semitones. |
| `direct.wav`, `line.events.jsonl`, `line.midi.jsonl` | Original line, two passes, Direct saw, 44,100 Hz. Includes swing and fractional frame boundaries. |
| `fitted.wav` | Transposed revision 2, one pass, Fitted square, 96,000 Hz. |
| `evolution-saw.wav`, `evolution-square.wav` | Pressure Evolution, one pass per wave, Evolution voice, 48,000 Hz. Each take lasts 60 seconds. |
| `evolution.events.jsonl`, `evolution.midi.jsonl` | The shared Pressure Evolution schedule, captured from the saw plan. |

Text files are UTF-8 with LF endings and a final LF. Scores use the standard pretty JSON writer. Traces use one compact JSON array per line, preserving sequence order even for simultaneous events.

- Event rows begin with absolute tick, absolute frame and action. A quarter note spans 4,800 ticks. A `note` adds MIDI pitch, accent and legato flags. A `release` has no payload. A `sweep` adds start panel, end panel and duration in frames. Each panel holds cutoff in Hz, resonance, envelope modulation and accent in that order.
- MIDI rows hold scheduled nanoseconds from start, frame and an array of unsigned bytes. Use channel 1, Start, 24 clocks per quarter and Stop. Timestamps specify when each packet is due.
- WAVs use the normal offline renderer, 128-frame blocks, mono signed 24-bit little-endian PCM, no listening gain. Compare the complete file including the header. The writer rounds each float32 sample multiplied by 8,388,607 to the nearest integer with ties away from zero.

## Comparison

Run `acid-pal parity compare REFERENCE CANDIDATE`. Both directories must contain exactly the twelve nonempty regular files above. Compare each byte with zero tolerance. A mismatch exits nonzero and reports the file, zero-based byte offset and both values or EOF. Use [the saved checksums](../../tests/parity-v1.sha256) to verify the reference independently before comparing. Two identical builds can share a regression.

The initial capture used Rust 1.101.0, a locked release build and the x86_64-unknown-linux-gnu target. Keep the target, compiler settings and math environment fixed when diagnosing differences. Test each new platform explicitly. Record which components a future candidate reuses, especially if it calls the Rust renderer. Matching output in that configuration would test the integration only for the reused components.

Keep randomized blind order, wall-clock timings, device jitter and xruns out of the byte comparison. Measure device behavior separately and keep listening tests for timbre and groove.
