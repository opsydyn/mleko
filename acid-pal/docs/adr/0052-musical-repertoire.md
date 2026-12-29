# ADR 0052 — Derive repertoire from a single verified song history

Accepted for Phase 3.28.

Keep the existing sixteen-decision passage summary. Add a bounded repertoire to the same opt-in context. Rebuild it on the control side from explicit song acceptances and rejections against their original parents. Limit the search to this journal and respect the reviewer filter. Restores keep prior evidence. Pending plans, manual edits, playback and measurements provide no votes.

Group changed one-bar lines by intervals from the first attack and exact articulation. Preserve ties, rests, timing and slide flags. Deduplicate inside each decision. Rank accepted shapes by presence on requested bars, acceptance count, current occurrences and recency. Keep accepted scene maps separately so automation and structure remain inspectable even when a plan introduced no new hook.

Rehearsal uses a stricter comparison for repeated results. Compare every changed bar's resulting cells, five written controls and relative position. Return both outcomes when reviewers disagree or reconsider. Keep the final decision with the producer. Human-directed reprises and fresh sessions remain possible.

The implementation adds no journal events, model calls, persistent profile, audio callback work or new MCP tools. Query cost grows with the number of song decisions. The existing journal limits bound the work. Matching several bars as a single transposed phrase and perceptual audio similarity remain outside this version.
