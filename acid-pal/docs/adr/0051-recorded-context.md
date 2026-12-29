# ADR 0051 — Inspect the active take through jam_context

Accepted for Phase 3.27.

Use an opt-in field on the existing read tool. Keep the four-tool surface and reuse the pinned proposal, rehearsal and review workflow. A version must resolve to a session or its promotion source. A restored version keeps that source. Never guess which unrelated recording the player meant.

Group take commands on the original integer sample clock outside playback. Omit partial bars and release tails. Provide performed cells, written points, held targets and movement summaries for the requested interval. Never return the raw recording log or infer authorship from changed notes.

Rank complete sounding windows by changed steps, articulation and distinct moved lanes. Cap the contribution of changed cells at four times the window length and of accents and slides at twice the length each. Count a touched lane once regardless of controller sampling frequency. Break ties in timeline order. Greedily skip overlaps. This is a deterministic activity heuristic with a bias toward busy phrases. Sparse or sustained passages can be musically stronger.

Emit candidate recipes against matching current notes only. Validate each through the existing Rust proposal path. Rehearsal still checks current pins, control authority, duplicates and rendered differences. No new history action or audio callback work is necessary. A vote remains a separate human action.
