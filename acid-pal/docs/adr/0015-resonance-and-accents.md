# ADR 0015 — Calibrate resonance and the two accent paths together

The previous fit had two systematic errors on the [Din Sync measurements](../research/dinsync.md#second-calibration-for-pressure-motion). Raising resonance attenuated darker tones too much relative to open tones. During the first 140 ms of an accent the emphasized saw harmonics tracked low around three-quarter Accent and high near maximum. Simply increasing feedback or accent depth cannot correct both sides.

Keep the four-pole topology and its coupling networks. Use the measured voice only for these changes.

- Lower the output shelf corner from 150 to 120 Hz. Reduce the maximum feedback from 16.5 to 16.35. Correct the effective crossing downwards by at most 8.5% near the bottom of the filter range at full resonance. This correction falls smoothly as cutoff increases. The crossing stays monotonic, including through the 330 Hz transition.
- Apply a small resonance-dependent gain correction outside the feedback loop. It changes sign around 600 Hz, and falls towards the fully clockwise resonance position. Leave more headroom ahead of the VCA saturation at minimum resonance. Tests bound the entire compensation curve and exercise extreme retuning.
- Shape the current into the VCA so the first part of an accented attack stands out more than the tail. Change the separate send to C13 to rise earlier and flatten towards maximum. Keep the existing diode thresholds, capacitor, pitch glide, envelope timing, fourfold oversampling, anti-alias filter and score clock. The constants are empirical. No test waveform is used in synthesis.
- Re-measure the full 48-bar Pressure performance. Use fixed trims of −1.471 and −2.269 dB for the new saw and square paths respectively. Keep Direct identical. Measure the eight-bar comparison separately, with one fixed gain per master. The new and previous Fitted masters have the same order, waveform and controls.

The earlier articulation probe reports the previous fit. With the updated send, the isolated full-resonance sweep peaks after 54.0 ms at 48 kHz. At 142 BPM the three pre-correction sweep peaks are 1.175, 1.547 and 1.628 octaves. The lag and accumulation survive. The hardware archive does not resolve the amount of carryover between closely spaced notes.
