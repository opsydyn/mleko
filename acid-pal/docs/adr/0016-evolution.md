# ADR 0016 — Couple the accent paths and integrate slide pitch

## Decision

Preserve the Direct and Fitted voicings. Select Evolution explicitly with `--evolution` or `Plan::with_evolution_voice`. The event clock, accent flags, notes, gate fractions, swing, slides, oscillator shape and calibrated ladder parameters stay the same. The previous Fitted renders are regression references. All three paths still oversample fourfold.

## Accent

[Robin Whittle’s manual](https://www.firstpr.com.au/rwi/dfish/Devil-Fish-Manual.pdf), pages 4–5, describes a contribution to the amplifier from the accent sweep alongside the direct envelope current. The [sweep circuit](https://www.firstpr.com.au/rwi/dfish/303-unique.html) retains charge on C13. The earlier [audition](0008-sweep-and-takes.md) tested this interaction on the Direct voice. Fitted calibrated the attack, filter and static resonance levels from isolated notes. Applying the earlier extra gain to that calibration without accounting for its existing accent lift would count part of the response twice.

Evolution feeds the existing sweep tap through 1.55 ms smoothing and adds 0.36 times that signal to the amplifier control ahead of saturation. It rebalances the direct current with a continuous curve across the accent dial. The original sweep send, 74 ms fast envelope and 1.44 s volume time constant stay in place. The charge can lift the next note even when its accent flag is off. A slide switches the accent circuit at the destination while retaining both envelopes. The VCA mix and current shape are empirical. The references give no measured ratio for these normalized controls.

We compared five variants on 320 development notes from sets A, B, D and E of the [Din Sync archive](../research/dinsync.md). The selection criterion was mean absolute error of accent lift across the four early windows. We also tracked the change in normalized spectral bands. The prior fit and the five candidates gave 0.3143, 0.3479, 0.3099, 0.3676, 0.3003 and 0.3041 dB respectively. The fourth variant retained the previous filter send. The fifth improved high-resonance peak position slightly, with larger level and spectral errors. We froze the fourth curve before evaluating set C. The [results](../benchmarks/phase-1-evolution.md) include both the improvement in lift and the small overall spectral regression.

## Slides

The original [circuit description](0005-articulation.md) gives 100 kΩ and 220 nF. Their 22 ms time constant applies to voltage, which is linear in semitones. An octave covers about 93.46% of its interval by 60 ms. Keep that behavior in both directions. A slide starts on the target step. A further slide begins at the current voltage. The [sequencer investigation](https://www.firstpr.com.au/rwi/dfish/303-slide.html) includes a caveat about exact timing. We have no measured hardware trace of this phrase.

Fitted advanced the voltage once and used the end frequency for all four oscillator increments. Evolution converts both frame endpoints to frequency and samples their linear interpolation at the four substep midpoints. The sum gives a trapezoidal approximation of the frequency integral while keeping the oscillator free-running. This corrects a small phase bias. The change in amplifier response during slides is more substantial. The test integrates an independent continuous RC model at eight substeps and compares phase after 60 ms in both directions at three sample rates. This tests numerical accuracy against the stated circuit model.
