# ADR 0078 · Chain Studio in the Mac app

Accepted for Phase 3.61.

## Context

The desktop performance window and its ⌘K companion edit one score. Chain's richer model owns a journal, pending decisions, timed cues, a second voice, a repertoire and a take with an independent clock. A second implementation of those controls in AppKit would duplicate the approval rules and the transport. WKWebView also lacks the browser's Web MIDI and directory picker.

## Decision

Ship the production Chain Studio Effect Knobs component as an offline application resource, opening on ⌘J. Run the editor, history and offline rendering in the same Rust WebAssembly builds used on the web. Keep ⌘K as the small AppKit renderer for the performance window. Chain owns its own session. Transfer scores and takes explicitly through files. Block concurrent native transports within the app.

Use the native Rust Chain through CPAL for Play, Record, Replay and Punch. Keep the 90-value snapshot, cue encoding and figure parsing in one Rust module for both hosts. The browser retains its AudioWorklet. A/B, Listen and Buffer use a worker and scheduled Web Audio PCM in both hosts. Report Core Audio counters only for native passes.

A single trusted main frame receives three reply handlers. Restrict navigation, disallow network loads, and keep filesystem paths in AppKit. The user chooses a new destination for each save. Commit the UI's saved flags only after the last chunk succeeds. Leave journal approvals, Use Memory and physical MIDI arming explicit. Auto Link observes new published histories in the chosen local project and rechecks the MCP control epoch. It never starts a server.

## Real-time boundaries

The audio callback receives bounded, ordered musical commands, latest knob targets and an independent stop signal. It owns the renderer until completion. It neither parses the project nor serializes the finished take. A stalled display can lose intermediate meters but cannot take the completion slot. Reserve space for all-notes-off on MIDI overload. The Core MIDI callback writes short note messages to a bounded ring. The main thread relays their ages to the controller, so a stalled UI can delay live input. The native conductor and synth continue on the audio clock.

## Consequences

The Mac app now needs the Rust wasm32 target and the local Effect Knobs package. It can jam with the local deterministic Astra 6.3 conductor without inference, an account or a browser window. External agents still require a separate MCP host. Scoped file access and browser storage differ across WebKit releases. Save History remains the portable copy. Physical Core Audio, Core MIDI and Mac WebKit validation remain separate acceptance gates.
