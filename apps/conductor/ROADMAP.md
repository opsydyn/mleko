# Conductor roadmap

Conductor is an independent prototype. These milestones describe the standalone player and its score editor. The main app and shared hardware library have their own release cycles.

| Phase | Goal | Status in Patchbay |
| --- | --- | --- |
| 1 | Finish the Effect Knobs conversion for Phrases, Harmony and Handoff. | Implemented in Console |
| 2 | Complete graphical routing, draft audition and score editing. | Implemented in Patchbay |
| 3 | Harden real-time audio scheduling and memory management. | Next |
| 4 | Implement adaptive stem-aware handoff. | Planned |
| 5 | Add hot cues, beat loops, monitoring and professional metering. | Planned |
| 6 | Introduce session persistence and performance recording. | Planned |
| 7 | Unify Conductor with the visual instrument and patching engine. | Planned |
| 8 | Add MIDI, OSC and desktop audio integration. | Planned |
| 9 | Run endurance tests on physical GPU and audio hardware. | Deferred |

## Phase 2 scope

- Patch ducking, echo, section responses and stem sidechains from the editor.
- Copy, paste, duplicate, reorder and audition scenes.
- Preview adaptive decisions, audition temporary overrides and write selected choices into a section.
- Snap timeline points and record parameter gestures as typed score automation.
- Complete source text, navigate Blood diagnostics, audition drafts and recover score text.

## Phase 3 starting point

Measure queue headroom and missed deadlines while switching drafts, changing stems and seeking. Profile memory as recordings get longer and as files are replaced. Track cleanup after repeated rehearsals, including closing while audio is being prepared. Distinguish browser timing measurements from offline simulations and physical hardware tests.
