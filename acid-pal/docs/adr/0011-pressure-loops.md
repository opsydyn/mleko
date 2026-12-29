# ADR 0011 — Alternate voices at the loop seam and reuse matching audio

Accepted for the [Direct and Fitted comparison](0010-dinsync-fit.md). Preserve the same oscillator phase, note timing and knob response as fresh synthesis. A user can switch voices, change waves or turn a knob at any time.

## Transport

Add Auto A/B to the Effect Knobs player. The Rust transport chooses the next voice at a loop wrap. The last sample has already faded to zero. The new selection is ready at the next sample even when the downbeat falls inside a worklet block. Manual selection still uses the 384-sample crossfade. The oscillator choice and blind mapping are independent. UI replies carry the selected target so that an oscillator change just after a wrap cannot restore a stale voice.

Auto A/B and 2 Bars share the same region. Switching between them in the second bar preserves the downbeat. A saved performance repeats at its own length. Cueing, scratch pattern wraps and ordinary score playback never trigger an automatic comparison change. The gain trims remain fixed across knob edits. The [matched excerpts](../benchmarks/phase-1-loops.md) measure each complete take separately for listening.

## Bounded reuse

Reserve storage at worklet initialisation for the longest pair of bars, rounded up to a multiple of 128 samples. The live player starts on the same immutable score at 48 kHz every time. A fresh cue resets the oscillators, filters and envelopes and dispatches the same note events. A matching starting frame and an identical sequence of five control values therefore produce the same four filter and amplifier outputs. Compare all five f64 bit patterns at every sample, after smoothing and take overrides, before reusing a row. The first difference discards the entire remaining suffix. Changing the downbeat also invalidates the saved prefix.

Each row stores four f32 samples at the point where the original engine converts to f32. Both sources, oscillator phases, control ramps, take recorder and musical clock keep advancing. Gain, tail fades, A/B mixing and oscillator selection happen after lookup. Scratch editing uses continuous oscillator and envelope histories across the seam, so it always synthesises directly. Ordinary full performances, older comparison banks, export workers and native playback need no matching buffer.

Save both filters and their amplifier, decimator and DC histories every 128 frames. On a hit at that boundary restore the checkpoint. Between checkpoints, retain the inputs needed to reconstruct those histories. At the first changed sample replay at most 127 inputs from the preceding checkpoint, discard those outputs, then process the new input. No delayed control application or block rounding. The cache also ends on a checkpoint so a longer take can continue beyond it. A cold reset discards pending inputs.

The extra memory is a deliberate trade for repeated auditions. The measured Wasm heap, CPU costs, recovery tests and remaining deadline misses are documented in the [verification report](../benchmarks/phase-1-loops.md).
