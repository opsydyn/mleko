# 0072 · Separate the live player from the answer

## Timing and ownership

Keep [Exchange](0071-midi-exchange.md) for turns on one 303. Direct gives the player a dedicated monophonic Evolution voice. The player owns its gates and accents. The existing sequenced voice owns the pattern bank, personality, five controls and automation. The two voices share a sample cursor. Selecting a route leaves input off until the operator chooses Keys or arms a port.

Use the next writable frame for monitoring. A second timestamp from the browser's estimate of the audible clock locates the attack on the swung grid for learning. Reject invalid or obsolete attacks before the monitor. Deliver a late release to the matching channel and pitch even if the learning window has closed. A step collision compresses the learned phrase to the later note. The player still hears both events. A new strike takes priority and releasing it slides back to the previous held key. A repeated strike on the top key retriggers. Velocity 96 and above accents a note.

In Direct the local conductor can answer the completed call on the following downbeat. The player can keep playing, including in the final bar. The eight-call memory is fed only by input and each planned reply expires on its own bar. Manual fills, reservations, slide safety and pattern capacity retain priority over a generated answer.

## Audio and capture

The square patch uses a 520 Hz cutoff, 0.74 resonance, 0.58 envelope amount, 215 ms decay, 0.78 accent and 0.36 drive. A 4 ms attack brings the player to 54% and reduces the sequencer to 46%. On release, preserve the short attack of a same-block tap, then return to the sequencer over 40 ms. Disconnect and Forget release the voice with a 5 ms ramp. The idle path skips the second voice. The underlying sequencer keeps running at its own level and the two pre-mix renders retain their original envelopes.

Take v1 gains an optional ordered monitor array of applied frame, MIDI status, pitch and velocity. Status zero with zero data is the local all-off marker. No controller identity or permission is saved. Keep legacy serializations unchanged when there is no input. Older strict readers require a newer build to open duet takes. Preserve the track on a control punch, and scale timestamps when changing playback rate. A score, pattern version or score MIDI file describes the sequenced part. The take and audio print preserve both parts.

Reserve space before recording for 16,384 monitor entries. Crossing 64 events on one render frame forces a single all-off and skips further packets on that frame. Overflowing the recording log fails the take explicitly. Recording failure must never prevent a release. The held stack covers every channel and supported pitch. Neither the input path nor the render loop waits for the UI, a device request, a model or file I/O.

## Browser scheduling

AudioWorklet renders on the browser's graph clock. The UI transfers one 512-byte scratch packet per poll. Rust snapshots transport, peak, learned statistics and the current row with one host borrow. The worklet adds block and graph counts. The UI decodes the returned packet, publishes generated notes once per bar and schedules the next poll after handling this one. A stalled display cannot accumulate a backlog of polls. Only the final response can serialize a recording.

Treat a correct sample count, an uninterrupted graph clock and a clean device pass as separate tests. Use the paired live runs and the silent clock in [the verification guide](../phase-3-55.md). Browser counters cannot measure physical key-to-output latency.
