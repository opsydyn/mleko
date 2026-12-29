# ADR 0007 — Share the Rust voice with the live Pressure comparison

Accepted for the Phase 1 listening tool. Keep the native CLI and its audio and MIDI backends independent. The optional `player` feature exposes a Pressure transport and a small Wasm interface. The browser is an audition surface. It does not store edits or send MIDI.

## Sound and timing

The five controls affect the voice before filtering and amplification. This preserves the connection between resonance, accent sweep, envelope, gate and slide. A generic filter type selects the earlier implementation from 29a0370 or the [coupled ladder](0006-filter.md). The native voice defaults to the revised ladder.

Use one precomputed event plan and one integer sample cursor. Compute pitch, slide, accent and envelopes once per sample. Each oscillator feeds both revisions. Four continuously running filter and output paths cost CPU but keep their histories intact across switches. Mix the selected signals with independent 384-frame linear crossfades. Use the four [measured trims](../benchmarks/phase-1-filter.md) throughout. Automatic gain correction during knob movements would obscure the change in passband gain.

The score keeps interpolating under manual edits. Each control approaches its target over 240 samples. On release it follows the current automation destination over the same interval. The decay ramp interpolates the per-sample coefficient. The accent circuit still selects its own short decay.

A cue locates a precomputed downbeat by binary search, clears the voices and articulates the incoming note. Replaying several million samples to warm a seek would stall the worklet. Cue resets and loop edge fades trade the preceding note's history for bounded work and reproducible comparisons. A normal A/B change keeps that history.

## Browser boundary

Effect UI renders the worktree's Effect Knobs components. The TypeScript shell starts audio on a user gesture, compiles the embedded Wasm and passes the module to one AudioWorklet. At initialization the worklet loads the embedded score, prepares the plan and maps a fixed PCM buffer. The audio callback renders in batches of up to 128 frames and copies samples to the mono output. The port handles control changes and replies to meter requests outside the render method. UI refresh and browser timers never schedule notes.

The reference waveform comes from an offline build-time pass. The playhead, values and sample peak come from the live worklet. Request 512/48000 seconds of base latency to allow four conventional processing blocks. A browser may resample the 48 kHz output or choose its own device buffer. Where available, display the browser’s reported base latency and cumulative underrun count. See the [verification report](../benchmarks/phase-1-player.md) for the scope of the timing tests.
