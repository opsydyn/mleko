# ADR 0048 — Develop one motif across multiple scenes

Accepted for Phase 3.24.

The client chooses source bars, roles, positions and five dial contours using an arrangement map. Rust applies the recipe to a private document. Each scene reads the same immutable motif and restarts its phase. Original pattern slots remain untouched. Reuse an identical step sequence when possible because panel values belong to the destination timeline. Validate all changes together, including cross-bar slides, the loop seam, capacity and unchanged scenes. One decision advances the revision once.

The producer chooses whether to hear all scenes. Keep the existing bounded review contract with one focused scene, one surrounding bar where available, complete A/B playback of that scene and a single receipt. Show the complete list of scenes and approval scope in Effect Knobs. First Scene and Next Scene use read-only comparisons and never earn listening credit.

The server checks the original and candidate at the focus and renders every other candidate scene for signal checks, including in duplicate detection. Each extra measurement uses a preceding warmup bar where available. These short windows do not reproduce the entire preceding voice history. A full export uses continuous synthesis. No song planning runs in the audio callback.
