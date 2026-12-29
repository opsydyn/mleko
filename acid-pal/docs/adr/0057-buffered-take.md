# ADR 0057 — Compare live and pre-rendered takes

Accepted for Phase 3.33.

Replay starts the Rust renderer on the audio thread. Manual turns must continue to reach it on the next render block. Restrict ahead-of-time playback to an explicit Buffer command for one saved or in-memory 48 kHz take. Reject comparison pairs and review sessions. Keep live performance, recording, punch, replay and agent cues on their existing paths. The shared command model disables changing the performance while the buffered copy is playing.

Reuse the existing dedicated export worker with a separate exact preview option. Render from frame zero through the Rust end condition in 1,024-frame chunks. Retain the original float samples, including any recorded stop fade. No selected range, seam taper, WAV conversion, song review credit, loop or A/B switch applies. The existing preview cap limits the mono PCM to 16,777,216 samples (64 MiB). Transferring the array to the main thread avoids a structured clone of the floats. The browser still needs its own AudioBuffer, so peak memory can exceed 128 MiB with the engine, UI and trace. Recommend Replay for longer takes.

Terminate the worker before starting one browser AudioBufferSourceNode. The device clock drives playback. A status trace sampled after each worker chunk drives the display, with up to 1,024 frames of visual lookahead. The UI timer cannot move a note. Use the existing stop fade for an early stop, discard cancelled work and guard the end callback after closing the pass.

Request the same output and graph sizes in both modes. Buffer has no worklet callback, so its block counters and graph discontinuity count are unavailable. Report the browser's graph quantum separately and never substitute it for observed callback sizes. Treat preparation time separately from pass underruns. A zero browser count cannot certify a physical device. Keep the dedicated path opt-in because it incurs startup time, memory use and loss of immediate manual control.
