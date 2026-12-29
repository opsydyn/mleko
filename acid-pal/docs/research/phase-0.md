# Phase 0 feasibility notes

Investigated on x86-64 Debian 13. The handoff contains a sketch and no executable score or test suite. Keep Mleko's existing playback and build separate. See [decision 0002](../adr/0002-first-instrument.md).

## Toolchain probes

**Correction from the [native renderer study](native-ui.md#where-blood-fits)** — The Blood UI and Golem projects point to [anomalyco/blood](https://github.com/anomalyco/blood). The original compiler observations below concern another project and cannot establish feasibility for Anomaly's language.

- Assumed [jkindrix/blood](https://github.com/jkindrix/blood) based on the effects brief. Its README identifies a pre-release research compiler, native LLVM 18 bootstrap and golden test tooling. Its [FFI spec](https://github.com/jkindrix/blood/blob/main/docs/spec/FFI.md) describes C interop. [Limitations](https://github.com/jkindrix/blood/blob/main/docs/KNOWN_LIMITATIONS.md) and README flag partial effects, limited resume and missing integrated scheduling. No blood or LLVM 18 tools here. No local compiler stability, ABI or Apple proof. Revisit with a repeatable pinned bootstrap, typed error and concurrency tests, C round trip from Swift, native audio/MIDI discovery and a cancellable MCP request on Apple Silicon.
- Matched Mleko's Effect 4.2.1 and TypeScript 7.0.2 in a scratch npm project on Node 24.22.3. Strict typecheck and runtime passed for Schema.decodeUnknownEffect(Schema.Struct({revision: Schema.Int, locked: Schema.Boolean})), Effect.runSync on valid input and Effect.runSyncExit failing on malformed input. Suitable for typed operations outside audio. Bun and Moon absent here. Cargo builds the slice independently.
- Rust/Cargo 1.101.0. Built CPAL 0.18.2 (Apache-2.0), midir 0.11.2 (MIT) and rtrb 0.4.1 (MIT or Apache-2.0). A one-slot RingBuffer push/pop round trip passed. Defer the queue until there's a second producer of state. CPAL gave a default device handle but default_output_config failed. MidiOutput::new failed without /dev/snd/seq. No physical audio/MIDI devices. The live CLI, library and tests passed `cargo check --locked --features live --target aarch64-apple-darwin --all-targets` including coreaudio-rs 0.14.2 and coremidi 0.9.2. This is a cross-target type check only. No Apple SDK, linking or Apple execution here. midir's CoreMIDI send implementation can stamp **now** via coremidi_send_timestamped, with no caller-supplied future timestamp in send(&[u8]). midir's JACK adapter sends at offset zero in a subsequent buffer. Measure the difference from the host clock.
- [Tidal cycles](https://tidalcycles.org/docs/reference/cycles/) support arbitrary subdivisions. [Strudel patterns](https://strudel.cc/technical-manual/patterns/) query spans and distinguish complete events from fragments. Borrow absolute cycle positions and keep held events whole across buffers. Prefer explicit tracker-like note/rest/tie cells for inspecting a 16-step line. Defer a general pattern language, probabilistic streams and polymeter.

## Synthesis assumptions to test

- [Robin Whittle on the accent circuit](https://www.firstpr.com.au/rwi/dfish/303-unique.html) distinguishes a long volume decay and a main envelope with a short decay on accents. Accent adds smoothed VCA current and drives a sweep capacitor via the second section of the resonance control. Test the temporal shape and successive accents, beyond peak level.
- [Slide investigation](https://www.firstpr.com.au/rwi/dfish/303-slide.html) describes a sustained gate and glide starting on the destination. The author flags uncertainty about timing. Use 7/12 of the last cell as a default adjustable gate, treating it as a design choice. Lag in semitone space approximates a pitch voltage RC. Avoid oscillator reset or fresh attacks on ties and slides.
- [Tim Stinchcombe's diode ladder analysis](https://www.timstinchcombe.co.uk/index.php?pge=diode) gives the half-capacitance TB small-signal denominator 8x⁴ + 32x³ + 40x² + 16x + 1. Its negative real roots give four distinct rates. At x = j/√2 the denominator is −17, suggesting a feedback boundary of 17 for this simplified linear model. Use prewarped trapezoidal poles and solve the feedback within each oversample. Omitted coupling networks, oscillator shape, nonlinearities, knob ranges and envelope constants need listening and hardware measurements. This is not a component model.

## MIDI reception from official charts

Defaults below are configurable. Values describe documentation, not tested hardware.

| Device and source | Channel and notes | Clock and control |
| --- | --- | --- |
| [T-8 p.31 v1.02](https://static.roland.com/assets/media/pdf/T-8_eng01_W.pdf) | Bass 2, 12–96. Rhythm 10, BD 35/36, SD 38/40, clap 48/50, tom 45/47, CH 42/44, OH 46. | Clock, Start, Continue, Stop. PC 0–63 on default 16. No ordinary CC or bend. Do not assume velocity threshold or legato behaviour. |
| [S-1 pp.73–74 v1.02](https://static.roland.com/assets/media/pdf/S-1_eng02_W.pdf) | Synth 3, 0–127, note-on velocity. PC channel 16. | Clock, Start and Stop, no Continue. Bend, CC 5 portamento time, 24 filter envelope, 65 portamento, 71 resonance, 74 frequency, 75 decay. PC 0–63. |
| [TR-6S v1.00](https://static.roland.com/assets/media/pdf/TR-6S_MIDIImpleChart_eng02_W.pdf) | 10. Configurable BD 36/35, SD 38/40, LT 43/41, HC 39/54, CH 42/44, OH 46/55. | Clock, Start, Continue, Stop. CC 9 shuffle, 20/23/24 BD tune/decay/level, 71 accent. PC 0–127. No All Notes Off. |
| Generic USB MIDI | Explicit output name and channel. | Verify destination settings. A USB connection alone promises no synthesis, control mapping or transport support. |

None of these charts specifies SysEx pattern access. Program selection is distinct from pattern editing. Use explicit note-offs. On real devices check firmware, sync source, channel, echo/thru, note range, velocity, same-pitch ties, overlap and disconnect safety with local sequences muted before enabling clock.

## Later integration gates

[Producer Pal](https://github.com/adamjmurray/producer-pal) exposes Ableton via MCP and HTTP, [AbletonOSC](https://github.com/ideoforms/AbletonOSC) uses an OSC remote script for Live 11+. Both require a Live host test and reconciliation before retries. Neither belongs on the audio clock. [Cloudflare Artifacts](https://developers.cloudflare.com/artifacts/) is an optional Git remote candidate. No authenticated or durable replay experiment. No verified Blood Golem binding or specific Astra audio feedback endpoint. [Gemini Live](https://ai.google.dev/gemini-api/docs/live) is a separate documented interface. Leave these open. No audio or project data uploaded, no model required.

## Dependency review

Cargo.lock records resolved versions. Checked direct package manifest licences with Cargo's downloaded sources. clap 4.6.10, ctrlc 3.5.4, serde 1.0.230, serde_json 1.0.157 and thiserror 2.0.24 offer MIT or Apache-2.0. hound 3.5.1 and CPAL 0.18.2 use Apache-2.0. midir 0.11.2 and jack 0.13.5 use MIT. The JACK server and ALSA development files are external system tools. No third-party recordings, copied filter code or embedded runtimes. Before distributing binaries, review transitive and system-library obligations for each target and include notices. This is a source feasibility review, not a distribution audit.

The [loopback result](../benchmarks/first-slice.md) changed the implementation. See [ADR 0003](../adr/0003-midi-scheduling.md) for the distinction between midir's JACK adapter and native frame offsets.
