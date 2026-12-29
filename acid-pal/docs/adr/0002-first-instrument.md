# ADR 0002 — One clock and one local voice

[ADR 0018](0018-rust-reference.md) supersedes the language choices below.

Accepted for the headless slice. Accept ADR 0001's local-first constraint.

## Decision

Build an independent Cargo package under acid-pal in its own Mleko worktree. Use a Rust library and a thin local file/CLI host. Keep the score independent of the runtime. Use Effect 4/TypeScript for the later control plane in preference to Blood until its tooling and interop pass the gates in [Phase 0](../research/phase-0.md). There is no agent or UI process in this slice. A second runtime to coordinate a single render would duplicate validation and add an installation step.

Compile a finite chain into absolute musical events on the host. One sixteenth is 1200 units, exactly divisible by six MIDI clocks and twelve gate divisions. Swing moves alternate boundaries, leaving the pair duration and external clock intact. Convert each absolute position once by nearest-integer rational scaling. Render using the audio frame cursor, never a timer per note. Send MIDI separately on monotonic deadlines, with explicit opt-in transport. Do not claim synchronised duplex playback. No locks, resizing, I/O, inference or control messages in the voice. A future live editor should exchange bounded commands at musical boundaries.

Use a behavioural approximation with four unequal poles, feedback saturation, two envelopes, resonance-dependent accent memory and pitch-CV glide. Budget one frame of scheduling resolution (at most half a frame rounding). The time available per audio block is its frame count divided by sample rate. Log misses against that physical deadline, measure clock error at both ends where possible, and withhold device latency claims until loopback. Listening and hardware comparison remain release gates.

## Consequences

Finite playback is straightforward to reproduce offline, including note transitions across loops. Precomputation uses memory proportional to the requested bars, so bound the performance length. A shared clock does not make a general-purpose OS a real-time MIDI scheduler. For tighter physical output investigate CoreMIDI packet timestamps on a Mac. No device presets or CC mappings inferred from front panels.
