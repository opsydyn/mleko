# ADR 0032 — Punch a recorded lane on the sample clock

Phase 3.8 extends the [automation and loop renderer](0031-automation-loops.md). Keep the original take available throughout. Store B as another ordinary studio take so existing renderers, loop archives and the CLI can replay it. Keep native Mac work deferred.

## Monitor exactly what will be saved

The capture lane and inclusive range are fixed at launch. Compute both absolute boundaries from the score clock at the take rate. Reject incomplete recorded bars or a locked score. The browser allows punching on its 48 kHz clock. The Rust API uses the original rate. There is no frame conversion during a punch.

Replay the original from the beginning. Keep the latest staged value during the lead-in. If there is no staged value, the original moves pass through until the first touch inside the selected range. At the first replacement, ignore the old moves on this lane through the end of the range. Explicit releases inside the pass follow the written automation. At the next downbeat, restore the original target using the normal smoothing path. A move already present on that exact sample takes precedence. An early stop before completing the range discards the pass. A stop after the range leaves the original ending intact.

Reserve storage before starting the renderer. Split the replay block at changes and range boundaries. Feed replacements through the same recorded-control path used for saved moves. Merge into a sorted, bounded take after playback. Check the combined move count, including any hand-back event, against 65,536. Do not truncate either side to make a take fit.

## Two forms of a performance

**Save Take** preserves every original or replaced target and release, including changes between beats. **To Score** samples the last active target on each selected downbeat. An inactive lane keeps the score's own point. Round cutoff and decay to their score units. Keep the performed order, oscillator, tempo and swing. Check the score lock and revision and increment the revision once. The result is a new editable arrangement. Its interpolated motion can sound different from the detailed take.

## Comparison

The existing export worker renders both selected ranges in series, including the source history and edge tapers. Use one audio context and a common start time for both looping sources. Switch using complementary eight-millisecond linear gain ramps, accounting for an unfinished previous ramp. Preserve the original output levels. Limit the combined preview to 16,777,216 mono samples. Save and export use the currently selected side. Confirm before discarding the other take.

## Timing evidence

Probe a private JACK server or join a named, already running server as an unconnected client. Read the actual Linux scheduling policy on the first and last callback. Compare the thread CPU clock with the wall clock in the diagnostic client only. Use preallocated arrays and sort after deactivation. Reject missing measurements, a mismatch between the requested and actual period, gaps above twice the period, overruns, xruns or replay differences. Require FIFO or round-robin scheduling in the strict test. A non-real-time test can describe a host's behavior while real-time acceptance remains open. See [the guide](../phase-3-punch.md).
