# ADR 0003 — Preserve frame offsets through JACK

Accepted after the [loopback spike](../benchmarks/first-slice.md). Refines ADR 0002.

A compiled packet carries both a frame and an absolute nanosecond offset from the same musical instant. The portable midir adapter uses the latter on a separate thread. It sleeps between deadlines, spins for at most the last 150 µs, and aborts on a full MIDI clock period of lateness to avoid replaying a stale backlog. Host send time cannot establish receipt.

midir 0.11.2's JACK output handler reserves every event at offset zero. Increasing the buffer for reliable playback would also coarsen the groove. With the optional Linux JACK feature, retain midir for listing ports and use the jack crate directly for delivery. Connect before advancing the cursor. Write normalised messages into the owning block at each packet's frame offset. Precompute packets outside the callback. On cancellation, release held keys and send Stop if we started the clock. Drain before disconnecting.

The test receiver checks every message byte and relative JACK frame. Callback arrival and JACK timestamps measure different things. Wall-clock wake times, missed buffers and external hardware can still change the result. Keep Apple timestamps and physical loopback open until a Mac is available.
