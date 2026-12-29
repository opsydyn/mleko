# ADR 0024 — Reversible review and Phase 2 acceptance

Accepted.

## What the musician can approve

Use the Rust project replay for every path into review, including a reopened ZIP. A merge must change at least one pattern in the playing order. Keep the whole semantic diff so a musician can also inspect changes to unused patterns. Deduplicate proposals using only the played changes. This checks musical state, without making a claim about the audibility of an individual edit.

Before enabling approval, serialize the exact next merge and its compensating restore. Check both record numbers and the combined UTF-8 bytes against the panel limits. Repeat the check at merge time. Check each sibling after generation so the complete set fits as one transaction. A proposal that cannot be accepted remains available as a source when browsing an existing journal. A new review packet with any invalid candidate fails as a unit.

One Undo is reserved at approval. Further edits, including Redo, still require space. Disk journals edited by a human with the CLI retain their existing semantics. Browser limits do not apply to ordinary CLI editing.

If a complete take has no measurable loudness, leave the comparison at unity, show UNITY and save a null target. A silent score retains its full audio duration and its MIDI end tick. A silent excerpt of an otherwise measured comparison continues to use the full-take gains.

## Evidence

Start each acceptance run in a new directory and isolate the browser origin and downloads. Replay each proposed merge on a separate copy made from the exported journal. No test can approve a take in the supplied session. Test immediate kill and resume at the publication boundary with a saved control generation, independent of host render speed.

Keep the [original reference](0018-rust-reference.md) and [branch replay](0019-musical-branches.md) intact. The [review manifest](../../tests/review-v1.sha256) pins the unapproved Phase 2.5 release at `b06199f`, including the four raw WAVs and twenty MIDI files. Compare raw audio, canonical scores, records and MIDI separately from listening gain. ZIP timestamps, UI screenshots, physical response and scheduling delays have different verification methods. See the [acceptance guide](../phase-2-acceptance.md).
