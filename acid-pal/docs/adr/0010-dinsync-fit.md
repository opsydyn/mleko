# ADR 0010 — Offer the measured voicing alongside Direct

Accepted for Phase 1 audition. The native default and Pressure A are the coupled ladder with direct accent current from bc67d21. Use `--fitted` on render or play to select B without changing the score. Both are ACID PAL synthesis. See the [measurements and source](../research/dinsync.md).

## Evidence and boundaries

The Din Sync archive gives us isolated unaccented and accented saw and square notes from one TB-303 with approximate knob positions. It constrains the relationship between controls and spectral shape, level and time. It gives little information about pitch dependence, rapid retriggering or slides. Keep the existing pitch voltage glide, accent capacitor, gate timing, oscillator, score clock, 4× oversampling, anti-aliasing FIR and DC blocker. Retain an independent reference path so that the default sound and previous comparisons are reproducible.

## Fitted voice

Interpolate continuously between the five marked dial positions. The numerical knots approximate this particular recording. They are empirical choices, including the extra shelf and gain. They are not measured component values.

- Use a resting offset and a depth in octaves. As Env Mod rises, the initial filter excursion increases and the resting frequency drops. The score still supplies a nominal cutoff in Hz. Apply the offset inside the modulation path. Clamp the instantaneous crossing to 15,500 Hz, allowing the upper settings to open further than Direct. At the lowest supported sample rate, the largest feedback times the product of the four pole gains is below 0.016. The additional coupling terms decrease the direct gain further.
- The ladder still solves the feedback loop twice per oversample. Model a shallow beginning and steeper middle on the resonance dial. Keep maximum feedback below the ideal four-pole instability threshold of 17. A one-pole 150 Hz shelf outside the feedback loop restores more upper harmonics as resonance rises. The 1.8× return trim sets the drive into the VCA saturation. The later listening trims have no effect on the synthesis.
- Accents switch the envelope decay to a 74 ms constant. Apply separate thresholds to the direct amplifier current and the input to the existing C13 network. The accent knob starts opening the amplifier before it raises the cutoff. The ordinary amplitude decay is 1,440 ms. The candidate uses the direct current for the amplifier. The separate experimental Sweep comparison from [ADR 0008](0008-sweep-and-takes.md) remains available for audition.

## Live comparison

Choose the comparison at initialisation. The original player compares filters and accent paths. The Fit player runs Direct and Fitted with independent envelope and filter histories, one oscillator pair and one sample clock. Each worklet runs two paired filters. Both voices see the same gate events, slide decisions, control moves and cue points. Seeks reset the preallocated states in place. The export worker uses the same choice and measures both renders before writing any output.

Use one fixed listening trim per waveform and voice, measured over all of Pressure. Preserve musical changes in local level. For a quick comparison, the short reels independently match every two-bar excerpt. The full renders and reels come from the native engine. No third-party recording is required to play, build or export.
