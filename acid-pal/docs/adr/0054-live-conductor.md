# ADR 0054 — Make live guidance a local, opt-in transport policy

Accepted for Phase 3.30.

Astra prepares bounded note packets. Only the human can arm the conductor in the Effect Knobs player. Keep the MCP protocol unchanged. The model cannot see the running clock and network or UI timers cannot place a note or a control event.

Use the existing swung sixteenth boundaries for unheld cutoff, resonance and accent. A 16-bar cycle follows the absolute song position so arming halfway through a build retains the same drop. Derive pressure from the written bar and cycle. Leave decay and envelope modulation written. A held cutoff can reduce automatic accent and a high held resonance limits automatic cutoff. Merge after reading the human targets, ahead of the existing smoothing and recorder. Cut removes guidance on the next block while preserving held controls.

When the first available answer arrives in the build, defer it to the drop if the queue, phrase length and remaining arrangement allow it. Retain the human bar between replies. Keep existing seam validation, bounded recording slots and manual cue priority. A manual launch takes control only after validation succeeds.

A silent bar is a musical possibility. On a second consecutive empty bar, with no reply due, borrow the latest heard bank pattern that starts with an attack and has no outgoing slide. Never seek ahead for a replacement. Silence is determined from rest cells. Quiet audio, lost packets, a stopped device and an xrun do not constitute empty bars.

Store the performed order and the effective target changes. Replay consumes the existing take format and runs without a conductor or agent. No new per-sample allocation, model call or independent clock is required.
