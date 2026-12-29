# ADR 0076 — Remember a recorded figure across sessions

Accepted for 3.59.

## Evidence belongs to the song

The portable song history already carries the exact recording behind each favourite. Reuse its played pattern order to find the first self-contained melodic bar in the marked range. Require three attacks across at least two pitches. Skip rows that borrow a slide landing from the following bar. Keep the pitch, gate, accent, ties, internal slides and empty steps. This is the sequenced voice of the duet. A recorded performance includes both instruments, but the monitor notes are a separate track. The selected bar can be an earlier response, including one that quoted the player.

The editor rebuilds its index from validated histories. No extra song file, device ID, network account or model inference is involved. A Preference contains both exact favourite version IDs, the preferred ID or null, and the expected journal tip. The request already carries the working head, actor and operation ID. Require different moments in this history with matching BPM, bar count and sample rate. Reject an unrelated choice, a stale tip, a no-op or a non-moment. A retry with the same ID and identical content has its original receipt.

The current choice belongs to the unordered pair. Replace it when the producer changes their mind, and withdraw it with Clear Pick. Both actions append a record. They leave the original evidence in the journal and do not move the working head, approve a plan or overwrite a recording. The studio enables a pick after at least 400 ms of continuous playback on each side of the same A/B run and Stop. Timing demonstrates playback only. The human makes the decision. The CLI accepts explicit operator decisions without claiming to verify listening.

Rank eligible figures by wins minus losses, then wins, then latest winning decision. Require a strictly positive balance. Compare exact favourite IDs even when two versions have similar music. A single saved moment can be recalled manually without contributing a vote. If a song has several favourites there is no automatic fallback to an unchosen version. The optional reviewer filter applies to the current choices. Reversing the A/B slots never adds support.

## Two separate lifetimes

Use Memory is an explicit opt-in before arming Direct + Memory. A fresh browser opening starts disarmed. Load Pick reads a second portable history in a separate editor and borrows only the chosen figure for the current session. Drop Pick releases it. Neither command merges journals or changes votes. Reopening a song discards any borrowed source. Only the resulting music enters a new recording.

The editor sends one source bar and 16 packed steps with the input arm. The worklet copies those cells into its fixed buffer. Rust validates the source range and steps again. Neither the recorded take nor the journal enters the audio callback. The saved source has zero live votes and its old bar number has no bearing on the new transport. The snapshot reports imported status explicitly in field 85.

Astra introduces the saved figure at a safe phrase opening from bar 9 and optionally develops it. The second matching live statement establishes a new favourite, relinquishes the saved source, and starts a fresh cycle. Existing protection for holds, calls, pickups, breakdowns, fill reservations, slide landings and pattern limits stays in force. Forget and disconnect clear the armed memory. Clear Pick changes the portable evidence separately.

## Agent access

The existing read-only jam_context response with memory enabled includes memory.favourite when eligible. It contains the full version and decision IDs, reviewer, original bar, 16 steps and current counts. jam_history includes the preference event without the take. The MCP surface gains no decision tool. A listening pick cannot serve as a song approval or as an approved proposal for inspired_by.
