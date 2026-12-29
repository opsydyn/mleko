# ADR 0056 — Separate playback counters and output buffering

Accepted for Phase 3.32.

The Web Audio graph clock advances in sample frames. The Rust clock advances only when rendering a live block. A browser may miss an output deadline while both clocks remain contiguous. Track the next expected graph frame from each actual block length. Count discontinuities without seeking, repeating or dropping any notes. Leave the field unknown when the graph clock is unavailable.

Read browser counters on the main thread through the existing status path. Snapshot primitive values because the statistics object can be live. Mark a counter unknown for the remainder of a pass if it disappears or moves backwards. First and last observations timestamp the delivery of a counter change. A gap between status replies alone cannot diagnose audio loss. Keep all message construction outside process().

In live Eco mode request 512 output frames even when the performer selects 256-frame worklet blocks. At 48 kHz that permits a nominal 10.67 ms queue with a 5.33 ms render block. Browsers and devices choose the actual latency. Preserve the regular 256 option, the 512 default, manual intervention and the independent pre-rendered comparison path. A trial disabling all CSS transitions and animations under the plate increased mean style calculation time. Keep the existing Effect Knobs styles.

Use separate tests for the browser clock with a minimal graph, the actual studio under visual load and offline PCM equality. Preserve full-pass and measurement-window counts independently. A missing counter cannot pass the zero-underrun gate.
