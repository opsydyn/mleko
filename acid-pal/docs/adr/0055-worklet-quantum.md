# ADR 0055 — Request the worklet block size and measure actual delivery

Accepted for Phase 3.31.

A latency hint of 512 frames can still yield 128-frame calls. Pass both the render quantum and latency hints for live worklet modes. Keep 512 as the default and 256 as the lower latency choice. Browsers may ignore unknown fields. Retry with latency alone if a browser rejects the requested size. Use the processor's smallest and largest observed block for diagnosis. The browser device period can differ from either value.

Allocate three PCM views at worklet construction and copy one rendered block directly for 128, 256 and 512 frames. Keep the bounded chunk path for other sizes. Preserve Rust's sample clock, recording and smoothing. A manual control reaches the engine at the next block, so a larger block can add control latency. The separate pre-rendered A/B path continues to use its existing context options.

Keep telemetry and control delivery independent. The browser marks the current cell in the fixed roll between full Effect Knobs updates. Bound regular dashboard paints to one every 200 ms (300 ms in Eco), retaining the peak between updates. Human commands, bar changes, queue changes and completion can redraw sooner. No timer determines note placement.

Measure processor execution separately from browser underruns. A fast isolated callback cannot establish device reliability. Preserve missing counters as unknown, and report the workload, block sizes and observed events with each run.
