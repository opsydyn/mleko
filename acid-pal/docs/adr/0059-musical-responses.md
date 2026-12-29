# ADR 0059 — Answer a written call with local phrase proposals

Accepted for Phase 3.35.

Keep the four-tool jam protocol. The optional respond_to field on jam_context selects one earlier sounding bar on the same current version. Require agent control and an unlocked score. Reject an arrangement direction in the same call. The server has no access to the running transport. A saved performance can inform the agent, but its notes must be promoted to the score for this operation.

Derive a pickup from the last different pitch before the final attack. Fall back to a repeated note for a one-pitch call. Echo places short answers in consecutive rests on alternate bars, ending with the final bar if it has space. Build places approaches immediately before existing attacks and can add a second attack later in the phrase. Release removes complete connected gestures, protecting the opening, held notes, slide destinations and seams. Leave steps 1 and 16 and all five automation lanes unchanged. Use only local pattern copies.

Report a density suggestion separately from the choices. Three attacks or fewer favour Build, eight or more favour Release and intermediate counts favour Echo. The thresholds are musical heuristics. Do not infer the producer's preferences. If the preferred choice is unavailable leave the recommendation empty. Skip infeasible roles with a reason. Limit each plan to sixteen edits on at most eight bars and check free slots before validating the recipe with the existing Rust proposal and preview functions.

A draft writes nothing. Ordinary rehearsal, operation IDs, journal pins, decision memory, human A/B review and publication rules still apply. Live playback consumes only note packets and keeps the existing launch checks. The latest eligible idea goes first in the deck. No model, file access or musical planning enters the audio callback.
