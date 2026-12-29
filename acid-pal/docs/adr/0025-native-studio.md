# ADR 0025 — Native studio playback

Accepted for the first Phase 3 slice. The Mac device tests remain open.

## One native voice and clock

Use the existing Rust Evolution voice and the validated score's performance order. The `studio` feature builds a separate `acid-pal-studio` executable. On macOS, CPAL 0.18.2 opens the default Core Audio output on Play. Request 512 frames initially, with 256 available while stopped. Respect the device's current rate within the scheduler's 44.1–96 kHz range. Route the monophonic voice to channels one and two when available, silencing the remaining outputs. Keep the existing CLI and its synchronized [MIDI transport](0023-shared-transport.md) independent.

The first desktop session plays one pass. Render directly into the device buffer so knob changes can affect the next block. Build the event plan, musical boundaries, control storage and meter queue before starting the stream. The callback reads a latest value per knob and an independent stop flag. A full table is validated before publishing its individual targets. Changes and returns to automation use the existing five-millisecond ramps, calculated at the output rate. Stop cancels future events and fades out even if the display falls behind.

Use rtrb 0.4.1 to deliver bounded meter snapshots. Preserve a final slot for completion and keep accumulating the peak if the queue fills. The panel reads a bounded batch per poll, looks up the last rendered frame against the scheduler's swung boundaries and reports the active bar, pattern and step. Display updates do not schedule notes. The owning thread drains the final output using the driver's playback estimate, bounded to two seconds. A failed stream or three seconds without progress during polling releases the output. Quitting has a separate bounded shutdown.

## Keep the panel local

Use objc2 0.6.5 with AppKit and WebKit bindings 0.3.2 and block2 0.6.2. Bundle the logo, fonts where applicable, Effect Knobs, CSS and JavaScript into one local resource. Navigation is restricted to the bundled page loaded at `about:blank`. Use a nonpersistent website data store and a content security policy that disallows external resources. No HTTP service, Web Audio engine, remote dependency or model participates in playback.

Receive small JSON commands from the main frame only. The six operations are Poll, Demo, Open, Play, Set and Stop. The native picker alone chooses a JSON score. A rejected file leaves the previous session intact. Clipboard access for a timing report comes from the native app menu. The report excludes paths, device names, settings, notes and account information. No desktop operation writes a score, approves a proposal, starts a MIDI receiver or enables an agent.

## Evidence

Keep the [Rust reference](0018-rust-reference.md) frozen. The device-free self-check compares every output bit on both channels to a reference run at a different block size. Use a private ALSA null device for playback-state tests on Linux. Only a separate physical test can establish Core Audio behavior, latency and audible continuity. The [studio guide](../phase-3-studio.md) defines those checks.
