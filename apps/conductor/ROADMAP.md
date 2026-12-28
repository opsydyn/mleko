# Conductor roadmap

Conductor is an independent prototype. These milestones describe the standalone player and its score editor. The main app and shared hardware library have their own release cycles.

| Phase | Goal | Status |
| --- | --- | --- |
| 1 | Finish the Effect Knobs conversion for Phrases, Harmony and Handoff. | Implemented in Console |
| 2 | Complete graphical routing, draft audition and score editing. | Implemented in Patchbay |
| 3 | Harden real-time audio scheduling and memory management. | Implemented in the standalone browser player |
| 4 | Implement adaptive stem-aware handoff. | Implemented in Stem Relay |
| 5 | Add hot cues, beat loops, monitoring and professional metering. | Implemented in Cue |
| 6 | Introduce session persistence and performance recording. | Duplex captures stereo and gestures. Cinema renders after recording. Live encodes synchronized video during the performance. |
| 7 | Unify Conductor with the visual instrument and patching engine. | Implemented in Stage |
| 8 | Add MIDI, OSC and desktop audio integration. | Implemented in Port |
| 9 | Run endurance tests on physical GPU and audio hardware. | Deferred |

## Phase 2 scope

- Patch ducking, echo, section responses and stem sidechains from the editor.
- Copy, paste, duplicate, reorder and audition scenes.
- Preview adaptive decisions, audition temporary overrides and write selected choices into a section.
- Snap timeline points and record parameter gestures as typed score automation.
- Complete source text, navigate Blood diagnostics, audition drafts and recover score text.

## Phase 3 verification

The hardware selector is adopted. Both decks now stage live changes before fading, refill a bounded queue and reuse ended buffers. Draft-only stems are released on close. Each deck limits import work and stores three stem estimates plus the original recording.

The [comparison report](evidence/ConductorRealtime.html) covers browser playback, offline audio checks and memory. The [test script](verify-realtime.sh) includes the repeatable interruption and cancellation tests. Physical hardware testing remains deferred to phase 9.

## Phase 4 verification

[Stem Relay](StemRelay.mleko) uses four typed policies to transfer vocals, drums, bass and harmony. The [test instructions](README.md#rebuild-and-verify) cover both lead directions, rendered reference signals, local file changes, the hardware editor and legacy mix compatibility.

## Phase 5 verification

[Cue](Cue.mleko) adds two saved pad banks, independent beat loops, local pre-fader monitoring and a stereo master meter. The [verification script](verify-cue.sh) exercises the editor, rendered audio, device routing, timed loop boundaries, meter calibration and the previous handoff. Audio interface and listening tests remain deferred.

## Phase 6 verification

[Take](Take.mleko) records the protected stereo main as 24-bit PCM. Its portable sessions and optional local slot preserve both sources, the applied score and the last completed recording. [Automated checks](verify-take.sh) include live and accelerated renders, cross-profile restore, interrupted saves and six handoff recalls. Physical device verification remains deferred.

## Phase 7 verification

[Stage](Stage.mleko) connects the two decks to the Moiré visual archive with 37 typed signals and 11 visual inputs. [Stage Relay](StageRelay.mleko) follows each incoming stem independently. The [verification script](verify-stage.sh) exercises compiler diagnostics, the Effect Knobs panel, audible playback timing, session recall, all 11 rendered outputs and stereo parity with Take. The visual integration uses a Canvas 2D compositor and sampled 3D geometry. Dedicated GPU testing remains open.

## Phase 8 verification

[Port](Port.mleko) adds 46 destinations for MIDI CC, note and local OSC input. The [hardware panel](evidence/ConductorPortHardware.png) writes assignments into the applied score. The browser can select an audio output where supported. The [verification script](verify-port.sh) checks all destinations with virtual MIDI, score recall, real loopback OSC, private cue safety with simulated interfaces and the stereo comparison with Stage. Physical MIDI and interface behavior, output latency, GPU load and sustained live runs remain deferred to phase 9.

## Performance automation

[Trace](Trace.mleko) extends Port while physical testing remains deferred. It introduces 21 typed beat-based gesture lanes, MIDI, OSC and console recording, graphical edits and replay. The [automated checks](verify-trace.sh) include an exported pass, session recall without the input devices, visual readbacks during playback and after seeks, rendered PCM and compatibility with Port. Hardware and listening checks still belong to phase 9.


## Long-form performance automation

[Longplay](Longplay.mleko) extends Trace with timestamped capture, indexed Blood/WASM replay, zoom and playhead follow, precise source edits, recovery in parts and v2 session storage. [Automated checks](verify-longplay.sh) cover a two-hour simulated performance, a 100,000-point draft, a controller burst, session recall, rendered stereo audio and visual replay. The remaining hardware work includes real-time long sets on a Mac, physical MIDI timing, audio routing, listening and GPU endurance.

## Synchronized stereo and automation

[Duplex](Duplex.mleko) links the 24-bit stereo recorder to Longplay’s gesture lanes. A version 3 session retains the applied score, recording-time score, sample-to-beat map, chronological movements and stereo take. The recorder plays back the captured performance through seeks and repeated loops. The gesture rack replays the edited beat-based score. Duplex supersedes the earlier Take duration, WAV size and session size cutoffs. The [format reference](COMPILER.md#linked-recording-in-duplex) covers RF64, storage requirements and compatibility.

The [player checks](tests/conductor-duplex-player.py) exercise linked recording and session recall. The [offline endurance check](tests/conductor-duplex-endurance.py) crosses the former 15-minute and 256 MiB limits with deterministic stereo input. The [RF64 session check](tests/duplex-session-rf64.mjs) verifies export and recall beyond 4 GiB using repeated immutable test blocks. Physical Mac recording, controller latency, listening and GPU endurance remain open under phase 9.

## Stage recording and movie export

[Cinema](Cinema.mleko) records the visual controls, two deck envelopes, section maps, projection leader and motion state alongside Duplex audio and automation. Its [version 4 session](COMPILER.md#cinema-video-clock) keeps the recorded stage separate from later edits. **Movie** renders 1920 × 1080 at 60 fps and includes the original stereo PCM and a copy of the recorded score in a seekable Matroska file. **To disk** supports direct sequential writes and patches the seek table on completion.

[Video checks](verify-cinema.sh) cover the Blood clock, section tracking, real WebCodecs exports and simulated multi-hour offsets. Real-time 60 fps display on physical hardware, long-run thermal performance and the native file picker remain unverified.

## Safeguard · Standalone phase 1

[Safeguard](SAFEGUARD.md) adds checkpoint recovery, playback and monitor separation, space estimates, recording headroom, cache cleanup, independent movie motion and explicit score sharing. The [verification record](evidence/README.md) covers browser and simulated failures. Continuous source replacement during a linked set and physical Mac validation remain later milestones.
