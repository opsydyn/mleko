# ADR 0035 — Move complete phrases of music

A section move exchanges two neighbours. Preserve the order of the bars inside each label, the unlabelled gap between them and the positions of all other sections. The start of a section identifies it even when names repeat. Move each bar as a unit with its bank reference and all five automation values. Validate the entire loop on a copy because moving an ending slide in front of a rest would change the articulation. One move creates one revision.

Apply linear, quadratic ease-in, quadratic ease-out or smoothstep progress to an inclusive range of downbeats. Cutoff and decay retain logarithmic travel. Resonance, envelope modulation and accent retain linear units. Set the endpoint literally, including a one-bar write. Bake the points into existing bar records, so existing players and MIDI exports keep the same clock. A curved motion needs at least one intermediate downbeat. Between downbeats the engine retains its usual interpolation.

The CLI and browser share the edit in Rust. Chain Studio keeps the selected label and range after each move and restores them on undo. The shape button changes only the next ramp. Earlier scores do not need migrating.
