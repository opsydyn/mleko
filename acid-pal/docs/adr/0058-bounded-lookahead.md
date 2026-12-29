# ADR 0058 — Test a bounded worker queue separately from live playback

Phase 3.34 experiment. Keep direct rendering in the shipping studio.

An audio worker owns a single Rust WebAssembly instance, including the sequencer, guided automation, five control lanes and take recorder. The worker can publish one or more whole render quanta up to 512 frames. A single AudioWorklet reader copies the next complete block from shared memory. Atomic write and read counters publish ownership. Only the worker waits. The audio callback has no waiting, heap allocation, message construction or inference. The test preallocates a separate capture buffer for verification.

If the queue is empty, the callback explicitly outputs silence and counts it. The reader never consumes an unpublished slot or rewinds the song. A delayed block remains next in musical order. A gap can therefore stretch a live performance relative to wall time. The Rust take preserves the musical stream, not the silent callback or any subsequent physical output glitch. Counting only successful samples or only the browser underrun counter would conceal this failure.

The test uses a single atomic gesture index into a deterministic five-lane script. Updates apply at the first unrendered frame. A newer value can supersede an older unrendered gesture. The stop signal is separate and drains queued audio and the recorded fade. Queued audio cannot be changed retroactively. For a fair correctness comparison, tests also submit turns early enough to align their effective sample positions across queue depths.

The experiment requires SharedArrayBuffer and a cross-origin isolated origin. Playwright fulfills a local page with the isolation headers. There is no external server, user-facing experimental control or isolation requirement added to the standalone Effect Knobs studio. The lab is a scheduling probe, not a replacement UI or an alternate native implementation.

Do not ship this queue without evidence that the added lead and wake-up risk are acceptable. Direct live playback keeps human control, while Buffer remains available for fixed takes.
