# ADR 0030 — Bar launches and performed orders

Accepted for Phase 3.6. Extends [studio takes](0026-studio-takes.md) and [the step editor](0029-native-studio-controls.md). This increment covers the portable Rust core and a self-contained browser instrument.

## Separate notes from time

Keep up to 64 immutable stored patterns and a finite order of 1–256 one-based pattern numbers. A bar owns its automation point. Changing the pattern at that position leaves the automation in time. When extending an order, wrap the previous automation timeline. Materialize the implicit order before copying a slot so a copy cannot lengthen the song. Validate the revision, lock, notes, ties, and every slide destination including the loop seam.

## Let the sample clock perform the launch

Use the same absolute tick conversion and bar compiler for a static performance and a live launch. Split rendering at the sample that starts the next bar, even when a block straddles it. Rewrite only the next bar's events in preallocated storage. Carry the oscillator, envelopes, filter and outgoing slide across the transition. The display reports progress and has no scheduling authority.

Keep one pending command. Check its resulting order before replacing a valid cue. A fill changes one bar, a latch changes the remaining bars, and a return restores the planned suffix. Cancelling a pending command leaves previous launches intact. The timeline always advances. This gives every recorded action an unambiguous position and bounds the storage needed before playback.

## Preserve the performance

At completion, embed the actual order and the original bank in the take's score. Keep sample-indexed control overrides, their releases and any stop frame in the existing take format. A replay needs no cue timestamps or UI reconstruction. A live pass leaves the editable score intact. Save Score and Save Take therefore have distinct meanings.

## Browser boundary

Run separate WebAssembly instances for editing, audio and offline export. The Effect Knobs panel sends gestures to the AudioWorklet and reads status at most once per refresh interval. Start the transport after connection. Prepare the Rust buffers before the first render and serialize the take after the final render. A worker writes a bounded chunk of PCM at a time. Match the Rust writer's single-precision scale and rounding, including negative half steps.

Treat browser latency requests as hints. Keep reported underruns, JACK timing and sample equality as separate observations. See [the guide](../phase-3-chain.md) for the protocol and limits.
