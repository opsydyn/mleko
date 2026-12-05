# Preserve the native framebuffer orientation for thick custom waveforms

Accepted 5 December 2026 for standalone Widmo. This extends [programmable MilkDrop scenes](0003-programmable-milk.md).

## Decision

Rasterize each consecutive run of thick custom line strips into one session-owned intermediate texture at the history resolution. At the start of the run, copy the current RGBA history into that texture with reversed row order. Draw in preset order using the existing blend factors and the native clip-space Y sign. Copy the texels back in reversed row order before the next stage. Integer texture loads preserve individual channel values, including alpha.

A graph stage can request `loadIntermediate` to preserve a named render attachment during its draw. Graph validation requires an earlier writer of the same target in the same frame. The session uses a WebGPU load operation for that stage. The existing graph allocator owns the texture through resize, replacement and disposal.

## Evidence and cost

The first 6,132 isolated comparisons include 41 endpoint differences and one interior difference. Moving vertices downward at diamond boundaries corrected 35 of the 42 and broke four previously exact masks. Using the native framebuffer orientation matched all 6,132 and all 4,088 new masks. [Measurements and remaining limitations](../../verification/classic/custom-wave-orientation/RESULTS.md)

Every consecutive run adds two full-resolution copy draws. All runs reuse one RGBA8 intermediate, or four bytes per history pixel. The 640 × 400 parity replay measures rendering correctness. The incremental 1080p frame-time cost remains unmeasured.

## Verification

The graph tests exercise initialization and read/write hazards. The preset tests check ordering for adjacent thick slots separated by an ordinary line. The hardware mask test checks native pixel membership, and the corpus replay exercises the full Effect UI rendering path with feedback and overlays.
