# ADR 0027 — One cutoff across AppKit and WebKit

Accepted for Phase 3.3. Extends [the desktop recorder](0026-studio-takes.md) and the [renderer study](../research/native-ui.md).

## Use one hosted view

Keep the main Effect Knobs panel in WKWebView. Add an optional floating AppKit panel with one native NSView. Its bundled program uses `@effect/ui-native` 4.2.1's `Native.component` and `Native.hostedView` to produce the props for that view. The adapter runs the component in a private JavaScriptCore context on the main thread and draws with AppKit. It accepts only the known cutoff element. Effect Knobs supplies the gesture model, hold button behavior, logarithmic scale, angles and display segments. Both panels import the same cutoff range.

This narrow adapter keeps the macOS 13 target. Effect's full Fabric host would bring React Native macOS, Hermes and a macOS 14 minimum. The nested npm lockfile isolates the component dependency and skips unused native peers. We own focus, accessibility, input mapping and painting. Extending this approach to arbitrary view trees needs a separate decision. Rust remains the reference under [ADR 0018](0018-rust-reference.md).

## Keep one writer and one clock

The Rust session owns five optional holds. Either window can set or release one lane. The main thread applies accepted edits in arrival order, preserving the other lanes. A new score or replay layer invalidates old gestures via an epoch. Each accepted change advances the version. The web panel discards stale snapshots. It flushes pending edits on focus loss. The native host bounds outbound WebKit notifications to one active delivery and one latest snapshot.

The web poll drains the meter once. The floating panel reads the last sample from that same poll and can send edits or Stop directly. WebKit stalls can delay visual automation. They cannot stall the renderer. Hiding the floating panel keeps the hold. Restoring it reads the current session. Closing the studio still protects unsaved takes.

The callback continues to consume the existing bounded control handoff. No JavaScript, window code, serialization, extra voice or new clock enters it. The recorder stores targets at the frame where they reach the voice. Replay restores the previous live holds on exit. See the [checks and limits](../phase-3-cutoff.md).
