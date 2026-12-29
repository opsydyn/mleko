# ADR 0043 — Audition an edit inside a full song

Accepted for Phase 3.19. Extends [musical branches](0019-musical-branches.md), [song history](0041-song-history.md) and [portable review](0042-portable-review.md).

## Scope belongs to the proposal

Pattern 13 occurs ten times in the 192 bars of AP-001. A note change at bar 81 can mean one occurrence or all ten. Require `local` or `shared` in each note, pattern or transform recipe. A local change appends a copy and assigns it to the selected bar in one revision. A shared change updates the existing slot. In both cases reconstruct the complete candidate and validate every use, including ties, slides across bar boundaries and the loop seam. Fail on a full bank when a copy is needed. Automation addresses a contiguous bar range with a target or null for each of the five lanes.

The `acid-pal/song-review/1` packet carries the exact base score, actor, expected revision, operation ID, listening note and typed recipe. Rust derives the candidate, changed steps, source and destination patterns, all uses and affected bars. Edits to the playing song invalidate pending approvals, even after a restore to the original score. Preserve the format and serialization of existing arrangement packets and history.

The local MCP server can return a direct proposal or package an agent-owned branch for review. A branch submission with a listening bar must resolve to one shared pattern. Require the candidate rebuilt from the packet to match the proposed merge in full. Agents have no authority to alter main, start transport or decide a review. The branch project and song journal remain separate. The human transfers the file.

## Budget the audio work

Inspection, branch creation, transformation and diff need no synthesis. Limit each new preview to 120 seconds of rendered audio at 48 kHz, including warmup. Start with the requested bar or automation range, add an audible bar on each side where available, then prime the voice with one preceding bar where available. Discard the warmup samples. The MCP audio tools also accept an explicit audible range. Requests for the whole song retain the existing duration limit.

Use the absolute downbeat sample positions from the original Rust plan. Seeking a fresh offline voice breaks the incoming legato at the start of warmup. Events through the audition then run continuously on the original clock. This bounds synthesis even near the last bar. Oscillator phase, long releases and filter state can differ from a render starting at bar 1. Keep the existing render path for full exports, takes and prior comparisons.

## Preserve the decision

New comparison records use `evolution-window-f32le/1`. Retain the renderer ID, absolute bar range, frame count, taper, switch time and both hashes. Existing `evolution-mono-f32le/1` comparisons keep their original interpretation. A playback mismatch blocks acceptance.

The Effect Knobs panel shows the scope of the whole change alongside the shorter listening range. Require playback across the first changed step at the selected occurrence on both sides. For a ramp, use the first downbeat whose values actually changed. The operator must stop and accept against the same song and journal tip. Playback time cannot establish whether a person heard the device. All preparation, serialization and hashing happen outside the real-time callback.

See the [walkthrough and checks](../phase-3-19.md) for reproduction and the remaining hardware limits.
