# ADR 0023 — One audio clock for the synth and outbound MIDI

Accepted for Phase 2.5. Extends [device routing](0022-midi-devices.md) and [small-period playback](0014-small-periods.md).

## Use the audio frame as the musical position

Launching two processes gives the synth and the receiver independent origins. A scheduled note can be correct in each process while the instruments disagree on the downbeat. The new native `perform` command produces the Evolution voice and the outgoing events from one validated score, one Rust `Plan` and one frame cursor. The device's callback advances both outputs. There is no transport or port access through the browser or MCP.

A notes-only performance is the default. `--clock` adds Start, 24 straight pulses per quarter and Stop. `--clock-only` is mutually exclusive with note routing. Use it for a receiver playing its own pattern. Only these two explicit choices send transport. ACID PAL is the master. An external clock input would require a separate tempo-following design.

In `perform`, Start gives the receiver one pulse of preparation before the first Clock. That Clock and the score's first grid position agree. The lead is rounded once to an audio frame. Every later event retains its own absolute position in the score. The command keeps an end-boundary Stop even if it falls in the next block. The original MIDI-only `send`, file export and parity fixtures keep their original ordering.

For signed MIDI offset D and Start lead L in samples, audio begins at max(0, L − D), the MIDI downbeat is D frames later, and Start is L frames before the MIDI downbeat. Advancing the receiver adds silence before local sound. Delaying it can extend the transport beyond the last audio sample. Neither operation cuts audio or changes tempo.

## Match the device backend

- JACK uses one client, one mono audio port and one MIDI port. Arm after connecting both exact destinations. Write into the same graph cycle using sample offsets. Check the server's wrapping frame counter for a discontinuity. Connection changes trigger a control-thread check. This avoids querying the graph on every wake-up. A heartbeat detects a stopped server.
- The portable path uses CPAL 0.18.2's predicted playback timestamp plus the offset within the buffer. An rtrb 0.4.1 queue carries up to 256 timestamped packets. The control thread converts each deadline using the same stream's current time and sends through midir 0.11.2. A late dispatch leaves later deadlines unchanged. Host dispatch is still subject to thread wake-up and MIDI driver latency.
- Both use the same bounded render-ahead policy as `play`. For the one-minute 48 kHz Pressure Evolution take at 512 or 256 frames, prepare the whole mono track before activation. Longer streaming passes refill outside the callback. Never send through a blocking device handle, allocate memory, log or take locks inside the process function.

## Handle a lost clock

Cancel and attempt held-key releases plus Stop on interrupted playback, disconnected JACK routing, failed writes, queue depletion or invalid device timing. A pre-roll cancellation suppresses sound. After playback starts, cancellation uses the existing five-millisecond fade. A successful note-on owns a release, including both pitches if a slide was interrupted. Stop is only due after Start. No automatic reconnect, replay of missed notes or automatic approval.

JACK can stall in wall time while preserving every frame. Normal mode follows continuous graph time and measures late callbacks. An actual missing or repeated period or changed sample rate stops the run. With `--strict-clock`, an xrun notification or a callback at least one whole pulse late beyond its expected period also triggers cleanup at the next available callback. A stalled host cannot transmit cleanup until it runs again. The portable path always cancels on a reported xrun, queue overflow or a send delayed by a whole pulse, since pending deadlines can no longer be trusted.

The [operator guide](../phase-2-transport.md) distinguishes callback phase, packet placement, reported xruns and unverified electrical or acoustic latency.
