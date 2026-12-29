# ADR 0053 — Compile musical directions into existing scene plans

Accepted for Phase 3.29.

Use an optional direction object in jam_context on the current unlocked song. Treat first and last as the build. Put an opening block before it, then a drop and a return after it. All four blocks are the same length. This keeps the drop on the same downbeat across alternative briefs. Density can split the opening or return into sparse and full scenes.

Map the four integers to existing scene roles, downbeat dial targets and curves. Preserve the motif's note timing with the existing scene transformations. The breakdown retains opening gestures, the build prepares a slide, the drop accents downbeats and the return recalls the motif. Compute attack counts from the actual candidate. These controls describe musical intentions. Their effects depend on the hook, source dials and transition context.

Prefer an explicit motif. With optional memory use the first eligible current occurrence from the ranked, reviewer-filtered repertoire that has more accepted than rejected appearances. Verify its citation. Fall back to the build for a fresh direction. Never infer a decision from playback.

Return a standard plan for separate pinned rehearsal and submission. Reuse score validation, slide checks, bank limits, the agent kill switch and human review. Keep all computation off the audio callback. No new journal record, transport protocol or renderer is needed.
