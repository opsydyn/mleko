# ADR 0028 — Five native Effect Knobs controls in one session

Accepted for Phase 3.4. Extends [ADR 0027](0027-native-cutoff.md).

## Share musical values and keep gestures separate

Give each control its own AppKit view, accessibility slider and Effect Knobs drag model. One JavaScriptCore context hosts the five instances of the same Effect Native component. The channel index belongs to the Rust view. Its gesture can only request a value or release its own hold. Tab moves focus and ends the previous drag. A changed score or replay epoch resets gesture state.

The [range table](../../player/channels.ts) and [dial properties](../../player/voice-scale.ts) define the scale marks, taper, rest point, units and readout for both hosts. Cutoff and decay use logarithmic travel. Resonance, envelope modulation and accent keep normalized values through the bridge. Only the readout converts them to percent. A zero value is a hold. A null is a release.

## Read the session once

Keep a single meter consumer and use the web poll's last sample to compute all five native values. Holds display the requested target while the audio engine smooths the change. The inverse decay coefficient can round outside 60–1,500 ms at the endpoints. Clamp that display conversion so a musician can capture the displayed value with Auto. Preserve the existing audio coefficient and sample clock.

Each web command refreshes the visible native panel from one snapshot. A native edit updates its own view immediately and sends a bounded versioned notification to WebKit. Reopening the panel reads all five controls again. An unchanged view skips JavaScript and drawing. Rendering and gesture handling stay on the main thread.

The [verification guide](../phase-3-dials.md) covers both directions, the installed module check and the limits of the Linux tests.
