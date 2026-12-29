# ADR 0044 — Give a jam client a copy of the song and four bounded tools

Accepted for Phase 3.20. Extends [the MCP server](0021-local-mcp.md), [portable history](0042-portable-review.md) and [short auditions](0043-bounded-song-reviews.md).

## One musical decision

A pickup, the slide into the next bar and the filter trajectory can form a single musical idea. Accepting these as separate proposals would invalidate the remaining parts. A `phrase` recipe carries 1–16 distinct replacement steps across 1–8 consecutive bars, plus a curve and five optional targets. Allocate one local slot per bar containing changed steps, in ascending bar order. Apply every step and dial point to a private document. Validate all note transitions, the loop seam, the bank and score limits before advancing the revision once. The existing song packet and journal keep their formats. Earlier software needs an update to interpret a phrase.

The studio shows the changed positions and dial lanes. A phrase earns listening credit only after one uninterrupted pass over the entire requested span on each side. The audible lead-in and exit are extra context. Playback time cannot prove anyone heard a device. Existing single-step and automation comparisons retain their own listening rules.

## Let the client see enough to answer

Keep the existing pattern branch server separate. A jam server is bound by the operator to one song directory and one actor. The four tools provide a page of history, a local score excerpt, a rehearsal and a pending export. Context includes neighbouring steps, dial values and the actual version identity. A prior candidate can be read against its saved base. Stage notes and section names are untrusted application data.

The client receives measured levels and sample differences from offline Evolution synthesis on the absolute bar clock. These checks catch silence, invalid output and duplicate alternatives. No model or network call runs inside a renderer. The comparisons have no authority over live playback, acceptance or restore. KILL invalidates an in-progress rehearsal or publication, including through an immediate resume. Inspection stays available. A kill flag belongs to the operator's directory. A newly imported copy has an independent switch.

## Preserve both versions

Check both head and tip on every rehearsal and submission. A checkpoint, rejection or audition can change the tip while preserving the exact music. Build the batch on a replayed in-memory history and only append pending Stage actions. Never change the operator's source journal. Distinct alternatives share the same musical parent. Publish the entire portable bundle to a new project-local file after all checks pass. An identical retry with the same source recovers the same bytes. An existing filename with different content blocks publication. Batch names are per actor and directory. Different output files are independent branches.

On return, the operator can require the reviewed history to extend the exact file that was sent. Replay both files. The first additional entry must link to the sent tip. An unchanged, truncated or divergent return fails before installing any history. Import into a new directory and preserve both prior copies. This establishes continuity and the recorded decisions. It cannot authenticate the reviewer or automatically incorporate concurrent edits in another file.

The [Astra 6.3 profile](../phase-3-20.md) supplies a Codex playbook and local configuration. Model availability, native audio input, actual musical judgement and hardware timing need independent evidence. The Rust protocol remains usable without the model.
