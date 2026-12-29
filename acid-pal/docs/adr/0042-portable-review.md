# ADR 0042 — Carry the song journal between Effect Knobs and Rust

Accepted for Phase 3.18. Extends [song history](0041-song-history.md), [shared UI](0040-shared-ui.md) and [project recovery](0037-project-recovery.md).

## One history, two positions

A named checkpoint, an audition or a decision can change the journal while leaving the score untouched. Effect Knobs commands carry the complete song head and the ID of the last journal entry, called the tip. Rust checks both before mutation. The first restore press binds confirmation to both IDs and the selected version. A different selection or an intervening operation invalidates confirmation. Only an explicit second press appends a restore. Checkpoint or restore can include a capture of the current recordings in the same transaction. The WebAssembly editor rolls both actions back on failure.

The editor has a private Rust WebAssembly instance. Each file opens in a fresh instance. Rust derives version labels, take counts, proposal states, changed lanes, section order and comparison range. Both renderers use the same typed panel state and command functions. The browser owns playback and files. The native adapter is exercised without a window or device. No AppKit work is included.

## Reproducible review

Render the adjacent affected sections from the exact base and recomputed candidate, preserving the original musical clock. Fall back to the full song if either clip would have an invalid slide seam. The existing loop memory limit still applies. Hash each finished mono float buffer in the worker before transfer. A single immutable audition record for a pending proposal references both SHA-256 values, the renderer and sample format, one-based range, sample rate, frame count, edge taper and switch time. The stored form contains the recipe and score needed to regenerate the audio. It does not contain rendered WAVs. Replaying a referenced pair must match both fingerprints.

The UI credits a side only once the audio clock has run on it for more than 80 ms. A switch uses an 8 ms linear fade. The host can observe playback time but cannot tell whether a person heard the device. Acceptance requires a stopped comparison, both sides in this review, a recorded matching pair, the current IDs and human input. Recovery resets listening credit. A decided or stale plan remains available for read-only comparison. Resubmitting an identical rejected packet on the same head creates a separate pending entry and preserves the earlier rejection. A different recipe cannot reuse its operation ID. The CLI retains the explicit operator workflow of ADR 0041. Agents gain no decision or transport authority.

## Handoff and recovery

The JSON format `acid-pal/song-bundle/1` contains the original root, ordered records and final tip. Keep revision-bearing documents in Rust or opaque strings. Verify identities, replay semantics and the final link before installation. An import into the CLI must use a fresh directory. Identical exports preserve all IDs. Two independently extended files remain separate. There is no implicit synchronization, merge or actor authentication.

The portable limit is 2,048 changes and 64 MiB per file, with 24 MiB per Chain document. The in-memory history and replay cost grow with the number and size of records. A previous valid bundle remains available if a batch exceeds a limit. IndexedDB stores one recovery value containing the current project snapshot, bundle and optional open comparison ID. Two generations, the existing stale-tab check and recovery of older project-only saves remain in force.

Hashing, JSON, journal replay, project storage and all UI commands stay outside the real-time audio callback.
