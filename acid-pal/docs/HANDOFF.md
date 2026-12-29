# Engineering manifesto and implementation brief

## Mission and culture
Build an instrument for raw, authentic acid house, techno and trance. Agents manipulate real musical state; humans judge the sound. Study Phuture (Acid Tracks), Hardfloor (Acperience 1), Josh Wink, Plastikman (Sheet One), Union Jack, Emmanuel Top (Acid Phase), A Guy Called Gerald and Underground Resistance for structure, restraint, tension and articulation, not copying. Study TB-303, TR-808/909, Elektron, Renoise, TidalCycles, SuperCollider, Strudel, Orca and VCV Rack before inventing abstractions.

## Principles
Functional core, imperative shell; algebraic data types, immutable composition state, explicit effects and typed failures. Deterministic seeded transformations, sample-accurate internal scheduling and measured external MIDI timing. No blocking or inference in audio callbacks. Inspectable reversible agent operations, replaceable adapters, no mandatory network. Prefer small correct abstractions.

## Acid engine
One convincing monophonic voice first: saw and square oscillators, resonant low-pass filter, envelope modulation, decay, accent, slide/portamento, saturation, ties, rests, variable lengths, transposition, chaining, swing and seeded mutation. Study the interaction of original 303 envelope, accent circuit, filter and note transitions. Accent and slide are articulation, not cosmetic metadata. Do not claim circuit-level emulation without evidence. Sound and groove outrank feature count.

## Musical algebra
Pitch, Note, Step, Gate, Accent, Slide, Pattern, Phrase, Sequence, Clock, Tempo, Modulation, Instrument, Arrangement and Performance. Pure transforms: rotate, reverse, repeat, transpose, stretch, interleave, Euclidean distribution, probability, controlled mutation and polymeter. Investigate existing pattern algebras. See compositions/ap-001/pattern.txt for an illustrative original sketch; syntax is not a committed API.

## Agent protocol
Proposed typed MCP operations: studio.inspect, studio.transport, pattern.read/create/transform/mutate, instrument.inspect/configure, device.discover/configure, composition.fork/diff/merge/revert, audio.render/analyse, performance.lock/stop. Validate every mutation; require expected revision, operation identity, audit history, reversal where possible and permission boundaries. Locked tracks are immutable to agents. Schedule live changes at musical boundaries. Local KILL disables agent control without interrupting human control.

## Musical pull requests
Fork, transform, render, semantic diff, human A/B audition, approve and merge. Preserve playback position when comparing. Diff notes, steps, accents, slides, timing, instrument settings, automation and arrangement. Canonical text format plus content-addressed audio assets; never auto-merge binary DAW files.

## Hardware
First targets Roland T-8, S-1, TR-6S and generic USB MIDI. Verify official MIDI charts. Typed device capabilities, clock/start/stop, timestamped notes, supported CC automation, discovery, reconnect and drift measurement. Never claim unsupported knobs or pattern access. Ableton optional: assess Producer Pal and AbletonOSC. Traktor: export club-ready audio, loops and stems rather than undocumented control. Future AP-16 controller: RUN/STOP/MUTATE/FORK/A-B/MERGE/REVERT/LOCK/KILL.

## Visual identity
Industrial black, acid-green phosphor, amber LEDs, screen-printed labels, tracker density, brutalist type, photocopied rave flyers, demoscene terminals. No SaaS cards, purple gradients, glass, chatbot sidebar, fake meters or meaningless waveforms. Every element reflects actual state. Keyboard-first, hardware-first. Studio views: transport, pattern editor, instrument controls, routing, timeline, agent command console, branches, A/B, real meters and timing diagnostics. Fully useful without AI.

## Roadmap
0: feasibility, dependencies, MIDI matrix, ADRs, timing and synthesis design.
1: headless acid voice, 16-step sequencer, accent/slide, seeded mutation, transport, MIDI, WAV, serialization.
2: MCP, agent variations, branching, semantic diffs, A/B and hardware adapters.
3: native macOS studio, performance, Ableton, recording, arrangement and stems.
4: optional Cloudflare Artifacts/R2, Blood Golem, remote experiments, AP-16 and shared repositories.

## First EP — A FISTFUL OF ACID (AP–001)
The Harmonica (142 BPM, dark cinematic acid trance); The Undertaker (138, industrial acid); Blood Meridian (145, psychedelic acid); The Last Duel (140, cinematic hard trance). Original music or licensed samples only. Long-form club arrangements, hypnotic repetition, restrained melodies and spaghetti western atmosphere. Publish source, reproducible patterns, renders and production notes. No AI-generated marketing music.
