# ADR 0019 — Branching a composition and transforming stored patterns

Accepted for the first Phase 2 slice in Rust. [ADR 0018](0018-rust-reference.md) remains in force.

## Musical unit

The [Phase 0 pattern research](../research/phase-0.md) and [Steps bank](0012-pattern-bank.md) informed this design. A step can be part of a longer note, and a stored pattern can play at several points in a performance. Address one-based pattern numbers. Every visit hears the same transformed cells and keeps its original panel automation. Show each affected bar in the review. A stored but unused pattern has an empty bar list.

Work in score space before compiling a plan. Reverse whole note spans and transfer each slide to the opposite end of its edge. Preserve the outgoing slide at the bar boundary when possible. Rotation uses a signed number of sixteenths and moves slide flags with their notes. A new seam may lead into a different note. Revalidate the complete playing order, including its wrap. Reject a split tie, an impossible slide, or an out-of-range pitch without changing the score. Never silently repair articulation.

Euclidean accents distribute pulses over note attacks, including slide destinations. Rest and tie cells consume no pulses. Seeded variation uses the existing SplitMix64 stream starting at the chosen pattern. The original whole-score commands keep a single stream across all stored patterns. The [Phase 1 reference](../../tests/parity-v1.sha256) guards the old behavior.

## History and review

Start with a validated local score on `main`. Each fork shares its source snapshot and revision until an edit. The operation ID orders project history. A revision identifies a point along one named branch. Restore by appending a new revision, following only that branch's first parents to find the earlier music. Reject locked scores, stale expectations, duplicate names and edits that change no cells.

A merge pins both heads. Find the most recent common ancestor using both parents of earlier merges. Reject ambiguous ancestry. Merge at the pattern level because joining cells independently could reassign a tie or slide. Preserve changes unique to the receiving branch and apply changes unique to the source. Identical changes agree. Divergent edits to the same pattern require human resolution on a new fork. Validate the combined score again. A side-by-side diff shows all differences between the two heads. The merge preview shows only what would change on the receiving branch. The CLI requires explicit approval to commit a merge.

## Local persistence

Store the exact input as `base.json`. Replay the numbered, versioned JSON records under `history/` with the same Rust validation used for new edits. No timestamps or environment-dependent IDs enter these bytes. Stage a complete record in the project directory, sync it, then publish it by creating a hard link to the next history filename. A competing writer cannot replace that record. Projects require local storage supporting hard links. Copy the entire directory when moving a project.

This is a trusted local format. Manually altering the base, trimming the end of the journal or changing a valid record can change the result. Keep backups. Replay checks IDs, versions, gaps, revisions and musical validity. Preserve v1 semantics when introducing new transforms or versions. The [example checksums](../../tests/branches-v1.sha256) pin a complete replay. Rebuilding history takes memory for the snapshots and time proportional to the edits and their ancestry checks. No file access, replay, diffing or transform runs in the audio callback.

## Scope

This slice handles pattern cells in one score. The synth, transport, MIDI scheduler and browser UI are unchanged. It introduces no agent permissions, MCP server, DAW file merge or device access. Phase 1 zero-xrun playback at 512 frames or less, physical audio and MIDI tests, and final listening approval remain open.
