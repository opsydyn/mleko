# ADR 0040 — Share Effect Knobs state and commands

Accepted for Phase 3.16. Extends [the two-window session](0029-native-studio-controls.md).

## Decision

Use one TypeScript model for the session panels and a portable arrangement model for Chain Studio. Both use the same musical controls. Effect Knobs renders to HTML and supplies the DOM-free controls used by the native adapter. Rust continues to own score validation, revisions, timing, recording, synthesis and audio export.

The UI modules run on the control side. Applying an edit supplies the expected revision as a decimal string. Rust must accept the edit before selection, history, range or holds change. No callback, worklet or DSP code imports these modules.

## Session panels

`player/studio-session.ts` projects a Rust reply and an editor cursor into the 42 key states, readouts, warnings and legal actions. Both `studio.ts` and `native/deck.ts` call this projection and its command resolver. The renderer owns geometry, accessibility, redraw and confirmation presentation. Stop stays available while a request is pending. Native clear uses host confirmation and web clear requires a second press.

Only a newer full snapshot moves the playhead. Each window can inspect a different step of the same bar. Selecting a pad moves a local Effect Knobs StepRow cursor and sends no write. The audio position takes over during playback. Loads, bar changes and control epoch changes reset selection. The existing native pad identifiers start at zero. Rust step numbers and Chain Studio pad numbers start at one.

A control notification can arrive before a full reply. Keep the web queue of unsent turns and reconcile acknowledgements by version separately from the transport serial. A new epoch invalidates both queued turns and pointer captures. A held zero is a value. Only a release sends null.

## Arrangement host

`player/chain-model.ts` defines the portable state and selectors used by Chain Studio, its shortcuts and the DOM-free native adapter. `chain-commands.ts` maps gestures to guarded commands, including revision-bound score edits. Web-only markup and local handles stay outside the snapshot. A caller supplies the visible 16 notes and the Rust editor metadata, never a project path. The host resolves clipboard and review bytes from its own session.

The arrangement interface is separate from the smaller Rust desktop request protocol. The session can replace a saved take and switch its playback oscillator. Chain Studio protects both punch sides and treats an oscillator change as a score edit. An arrangement display can inspect commands through `AcidDials.arrangement` without enabling any new host capability. The Mac window, transport connection for arrangements, persistence and export adapters are deferred.

Approval requires a staged review, hearing A and B, a stopped transport and an explicit human action. Rust checks the exact base again at commit time. A confirmation to replace or discard work applies only to the same action and protects the unselected punch side as well.

## Evidence

See the [parity guide and test setup](../phase-3-parity.md). Compare real control bindings and resulting score bytes as well as model predictions. A matching render establishes deterministic output. Live scheduling, physical audio and accessibility on the target platform require separate tests.
