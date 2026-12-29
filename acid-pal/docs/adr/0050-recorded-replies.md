# ADR 0050 — Keep exact performances alongside editable passages

Accepted for Phase 3.26. Extends ADR 0049 to recording.

Keep the manual order separate while scheduling. Reserve enough pattern capacity for pending answers before enqueueing. At each actual launch, record the matching slot or copy the 16 steps into preallocated storage. After the final block, materialize one performed score with new patterns in first-use order. The existing take carries the performed score, stop frame and sample-timed movements. Playback needs no agent or proposal files.

Reconstruct the performed score from the parent and compare the entire canonical document on import. The existing bank and written controls stay intact. Reject duplicate, reordered or unused appended slots. The capture records the resulting music, without asserting who authored identical notes.

Promote references a saved session by history ancestry and a closed one-based bar range. Capture and promotion share a single pinned batch when needed. Copy only selected downbeats and their referenced patterns into the parent, remap new slots, then validate the whole arrangement. Preserve the exact session as a restorable version. This keeps editing independent of the recorder and avoids silently turning live gestures into permanent score changes.
