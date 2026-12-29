# ADR 0008 — Isolate the accent sweep and replay panel movements

Accepted for the listening instrument. This extends [ADR 0007](0007-live-comparison.md). The existing coupled filter and the native CLI voice stay available as references.

## One audible change at a time

[Robin Whittle, Devil Fish manual](https://www.firstpr.com.au/rwi/dfish/Devil-Fish-Manual.pdf), pp. 4–5, describes an additional contribution from the standard TB-303 accent sweep to VCA volume alongside the direct envelope current. At high resonance the lag matters. Repeated hits can arrive before the capacitor discharges. The previous voice models this memory in the cutoff path but only drives the amplifier with the direct accent current.

The new pair shares the exact same [coupled ladder](0006-filter.md) output for each oscillator. A uses the previous amplifier. B adds 0.38 times the [C13 network's wiper voltage](0005-articulation.md) to the amplifier control before saturation. Smooth that contribution with the same 1.55 ms pole as the direct current. Keep separate saturation, anti-aliasing and DC histories. The 0.38 coefficient and reuse of that smoothing time are provisional choices. The reference describes the interaction without establishing a calibrated ratio for our normalised signals.

Keep the previous Filter bank intact. Share the pitch, gate and envelope calculation, tuning coefficients and oscillator samples, and reuse FIR coefficients on seek. Crossfade the banks over 384 samples. A and B in each bank use fixed trims measured on the entire unedited performance. The player opens on Accent A. Blind mode permutes the mapping once and uses a common waveform until Reveal. This is a listening aid. There is no scoring or ABX inference.

## Reproducible performances

Record the initial manual values and the absolute frame when each control message takes effect in Rust. This includes the UI-to-worklet delivery delay. Coalesce writes to the same control on the same frame. Each event starts the normal 240-frame ramp. Null hands a lane back to the score. An override during replay wins on that lane until the next pass. Comparing oscillators or banks leaves the take unchanged.

Allocate 32,768 events and import staging space at initialisation. Validate sizes, numeric domains, score bounds and ordering before replacing a take. At capacity finish at the current frame and retain the playable prefix. Starting a recording or replay cues a downbeat. A two-bar loop records one pass and replays it automatically. A manually shortened take gets a short tail fade inside its duration on replay. The repeatable comparison begins at the cue and excludes earlier oscillator and envelope history.

Keep the ordinary render call free of file access, growing arrays and locks. Snapshot the take while paused so large serialisations cannot contend with playing audio on the worklet thread. Render a fresh Wasm instance in a worker. For each file apply a single gain calculated with 48 kHz mono BS.1770 K-weighting and gated loudness. Use a common target of −22 LUFS or lower when necessary to leave 1.5 dB sample headroom on both sides. This is a sample limit. Intersample peaks require a separate true-peak measurement.

## Scratch bar

The Effect Knobs editor copies the selected bar into 16 fixed cells. Its controls start at the downbeat's values. Sample changes at note boundaries, carrying the oscillator, slide and accent state across the wrap. Compute every gate and step by rounding absolute ticks. Successive bars can therefore differ by one frame. A note reads its tie chain when it sounds. A slide needs a following note. A tie with no sounding predecessor remains silent. Exiting the editor discards the copy. This keeps the Pressure score and saved knob take independently reproducible.
