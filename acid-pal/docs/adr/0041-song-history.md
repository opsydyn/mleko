# ADR 0041 — Pin song changes and human decisions to immutable versions

Accepted for Phase 3.17. See the [roadmap review](../roadmap-review.md), [pattern journal](0019-musical-branches.md), [arrangement review](0036-arrangement-review.md) and [Chain recovery](0037-project-recovery.md).

## Identity

Two songs can both be revision 67 after an undo. A portable Chain project can also carry a pair of takes whose embedded score must remain exact. Keep the score revision and canonical bytes unchanged on restore. Make restore a new change whose parent is the current song and whose target is the named checkpoint or earlier version. Keep both versions available.

Create a random 128-bit project ID once, outside the musical code. Retain it when copying a project. A fresh import creates a different project even if the source is identical. The initial version binds the project, the original source and the resulting canonical score. Each later ID binds the previous journal ID, full request including its expected song version, and the result. IDs use SHA-256 via RustCrypto. The v1 encoding is compact UTF-8 serde_json in declared field order. The score fingerprint is over the exact Rust score JSON without a trailing newline. Preserve encoding and operation semantics for old histories when introducing a new format.

## Two positions

The journal advances for every request. Only an edit, accepted proposal, capture or restore moves the song head. A checkpoint permanently maps a name to the current head. Staging a proposal or rejecting one leaves the head unchanged. An actor and operation ID identify a retry. The same typed request returns the original receipt even after later edits. Changed arguments are an error.

A stage record stores the exact typed packet including its full original score, agent label, recipe, seed, operation ID and listening note. Rust validates and recomputes the candidate. A human accepts or rejects by the stage record ID. Acceptance requires the identical head and rechecks the proposal and candidate fingerprint. Even restoring identical score bytes leaves a proposal for the earlier head stale. A stale proposal can still be inspected or declined. Generic edits cannot carry approvals. No new MCP authority is granted. The CLI records an explicit operator decision. It cannot certify listening or authenticate an actor.

## Imports and recovery

Keep old branch projects and portable Chain files readable. Copy the original pattern base and numbered records, replay their v1 and v2 operations, and select one head as the starting song. The old branch graph remains independently exportable. Preserve an imported or captured Chain document exactly after validating the score, controls, clipboard, optional review and related takes. No import fabricates a decision. A captured project must match the current canonical score. Subsequent edits start a score version. Prior recordings remain attached to the original version so an incompatible take can never silently follow a changed arrangement.

## Durability and scope

Validate in memory before publishing a complete record by hard link into the next numbered slot. A competing writer cannot overwrite that slot. Discard the losing process view. On reopen, verify the root, sequence, request identities, previous links, operation rules and result fingerprints. Keep JSON, hashing, replay, storage and inference away from the worklet and audio callback.

This is a trusted local format. It needs a filesystem with hard links. Missing middle entries fail replay. Backup and independently retained IDs are still needed to detect a truncated tail or wholesale replacement. Replay time and memory grow with history, especially saved takes. The first implementation keeps complete Chain files. It leaves deduplication of audio assets, branch merges across arrangements, a common review UI and automatic synchronization for later work.
