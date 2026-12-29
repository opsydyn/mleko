# ADR 0045 — Compare saved scores on one bar clock

Accepted for Phase 3.21. Extends ADRs 0042–0044.

## Identity and decisions

History resolves each full ID independently, including a proposed score against its original parent. The browser pins A while the selection moves through versions and plans. A passage is temporary. It cannot append records, record an audition receipt, grant listening credit or issue an approval. Close restores the prior selection. Saved projects retain their own take references.

## What counts as a change

Compare absolute bars up to the shorter length. Resolve the pattern on each side before comparing all step fields and effective five-knob settings. This catches later repeats of a shared edit. Report section and pattern identity separately from changed notes, since copying a pattern can leave the audio identical. Report global changes and unequal lengths separately. No attempt is made to align phrases by content after an insertion.

## Listening

Rust validates inclusive bounds with the existing two-minute window budget including one preceding bar when available. Render a disposable B score at A’s tempo, retaining B’s own swing. Use the existing offline Evolution renderer and simultaneous buffers with a short crossfade. This sacrifices comparison of original tempo differences to keep downbeats aligned. The marked range stays exact. Navigation selects a fresh window with one bar of context on either side where possible and wraps to the first changed bar. All comparison work occurs outside live audio callbacks.
