# 0068 · Musical personalities for Astra 6.3

The browser editor and local MCP server share one deterministic Rust phrase writer. Each personality describes where to place or remove attacks, how to articulate them and how to move the existing five controls. The writer borrows pitches from each sounding bar and keeps silent bars quiet. Processing stays outside the audio callback. The voice, clock, swing and accepted journal format stay unchanged.

A standalone draft covers 1–8 bars. The existing phrase budget allows 16 changed cells, with at most one new pattern slot per changed bar. The writer preserves ties and cross-bar slide exits. A short phrase can receive more changes per bar. Even a dense pattern with no rests can receive articulation changes. Existing validation rejects an unsafe seam, full bank, locked song or empty change. A single-bar selection uses its target immediately.

For a call, keep the underlying answer's positions and pitch contour. Give the new notes the selected gates and accents. Leave space when the live recommendation has no plan. A Release closes the filter even in Peak Time. The normal live queue uses only note cells. The review and accepted score include the five automation lanes. The conductor retains its existing override and cancellation rules.

The local session brief can remember the producer's preferred style. The Astra client passes that preference explicitly when drafting. Requests without a personality keep their previous behaviour. The web editor binds both head and tip before drafting and can reopen the same pending choice on that version.

The demo harness rehearses and submits each style independently through stdio. A separate local review journal collects the four verified review packets from the same score. This keeps the three-plan MCP batch limit intact. Each candidate remains pending. Constant gain aligns the listening copies. The editable score and review data retain their original gain.
