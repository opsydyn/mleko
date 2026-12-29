# ADR 0047 — Compute musical evidence from local decisions

Accepted for Phase 3.23.

A vote is an observation about an entire proposed score. Derive a read-only view from the existing verified journal. No learned weights, profile file, model training or automatic vote is needed. Imports preserve the same evidence. The project owner can start from an exported score for a clean journal.

For a query, optionally filter by exact reviewer label, then examine the latest sixteen explicit song decisions and report whether that limit excluded earlier decisions. Compare each proposal to its own musical parent at the requested absolute bars. Exclude section-only legacy reviews. Ignore all other events including audition, restore and proposals left stale by another choice. Multiple affected repeats in a passage give one vote per direction per decision. Keep accepted and rejected counts separate.

The effects describe net differences on the selected bars. They cannot attribute the decision to a particular note or knob. Equal totals can hide a rhythmic redistribution. Keep these examples available with their changed bars. An arrangement move can change what those bars mean. The client must inspect the reference before drawing conclusions.

The existing four MCP tools remain sufficient. Both plan shapes can cite a full decision ID. Resolve it against recent evidence for its reviewer before staging. Return the full evidence and proposed differences in the tool reply. Embed a compact decision reference and musical cue in the existing review note so earlier players can display it. This text is an explanation, never authorization or a signed attestation.
