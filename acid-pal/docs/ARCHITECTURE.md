# Architecture

## Implementation decision

Complete ACID PAL in Rust, including the control logic and real-time engine. Keep TypeScript and Effect Knobs for the browser interface. Assess Blood after completion against a frozen Rust reference. [ADR 0018](adr/0018-rust-reference.md) defines the byte comparison for scores, edits, scheduled events, MIDI and native WAVs.

The [first Phase 2 slice](adr/0019-musical-branches.md) adds Rust pattern transformations and named composition branches. The CLI stores and replays local operations. The score library validates each new snapshot before the existing scheduler sees it.

[Variations](adr/0020-variation-audition.md) runs the same project operations and Evolution renderer in a browser worker. The Effect Knobs panel schedules matched buffers on the Web Audio clock and exports the native journal. The CLI and panel each edit independent local copies.

The [local MCP server](adr/0021-local-mcp.md) runs one operator-assigned actor per stdio connection. The Rust CLI offers inspection, pattern changes on owned forks, rendering and submission. The browser replays an immutable review through the same validation path and keeps human approval local. See the [Phase 2.3 guide](phase-2-mcp.md).

[Device routing](adr/0022-midi-devices.md) uses a single precomputed Rust MIDI sequence for ports and files. The offline studio exports channel 1 MIDI for each audition. The human-operated CLI selects a profile, explicit live destination and optional controls. See the [Phase 2.4 guide](phase-2-midi.md).

The [shared transport](adr/0023-shared-transport.md) delivers the local voice and external MIDI from the audio frame clock, with explicit clock transmission, a signed device offset and cancellation on clock loss. See the [Phase 2.5 guide](phase-2-transport.md).

[Review acceptance](adr/0024-review-acceptance.md) checks that the proposed merge changes played material and that the browser journal can hold the merge and one undo. The [acceptance suite](phase-2-acceptance.md) compares browser exports with independent native replays.

## Native studio

The [first Mac build](adr/0025-native-studio.md) hosts the existing TypeScript and Effect Knobs controls in a local WKWebView inside an AppKit window. The Rust host owns the validated score, CPAL output stream, live voice and audio frame clock. A bounded queue carries meter readings from the callback. Core Audio runtime behavior remains unverified. See the [studio guide](phase-3-studio.md).

The [desktop recorder](adr/0026-studio-takes.md) captures actual targets and releases on the audio frame clock. A bounded handoff transfers the finished take to the window. Replay follows the saved score and oscillator under a separate layer of live controls. Local WAV export uses the same replay engine on a worker. See the [performance guide](phase-3-takes.md).

The [native voice panel](adr/0028-native-dials.md) expands the [cutoff trial](adr/0027-native-cutoff.md) to five AppKit sliders. They run Effect Knobs in one JavaScriptCore context and share the scale definitions, versioned edits, meter snapshot and Rust recorder with the embedded web panel. The [renderer study](research/native-ui.md) explains the host options.

The [native performance panel](adr/0029-native-studio-controls.md) adds Effect Knobs buttons, step selection, a clock display and an output meter. Both hosts send commands to the same Rust session. A single AppKit display timer pushes ordered snapshots to both views during playback and export. Only the audio callback advances musical time. Stopped edits create validated revisions of stored patterns. See the [panel guide](phase-3-performance.md).

## Pattern bank and live arrangement

The [chain engine](adr/0030-chain-studio.md) uses one Rust bar compiler for fixed orders, live cues, MIDI and replay. A validated order selects stored patterns while the downbeat controls stay on the timeline. One AudioWorklet instance runs the Evolution voice and recorder. An independent worker exports the score or take on demand. The [web guide](phase-3-chain.md) includes the CLI and the timing protocol.

The [automation and loop renderer](adr/0031-automation-loops.md) stores five downbeat lanes and applies them in the existing sweep event. Live sessions publish one meter peak per read. Effect Knobs components receive only the values they display. The worker renders from the beginning of the source and prints the chosen range to either a ZIP or a browser buffer. The buffer source owns loop timing. See [the automation guide](phase-3-automation.md).

The [punch recorder](adr/0032-punch.md) replaces one automation lane on a take's original sample clock. A and B share the same order, length and source format. Both preview buffers start together. A separate score conversion samples the recorded downbeats, including held values from the lead-in. See [the workflow and timing protocol](phase-3-punch.md).

The [section editor](adr/0033-sections.md) keeps names and one-based spans in the score and stores transferable automation separately. Rust validates structural edits and phrase writes before publishing a revision. The offline worker splits a continuous performance into complementary 24-bit section WAVs on the Rust downbeat clock. See [the arrangement guide](phase-3-sections.md).

## Song history

The [song journal](adr/0041-song-history.md) stores a validated import and an ordered chain of immutable changes. Rust shares typed score edits between the WebAssembly editor and CLI. The expected song version identifies the musical parent. A separate link preserves every checkpoint and agent decision even when the song stays unchanged. The [operator guide](phase-3-history.md) covers the local file handoff. No audio callback or MCP tool writes the journal.

[Portable review](adr/0042-portable-review.md) adds a private WebAssembly editor with a verified copy of the Rust journal. The web panel and headless native adapter share a typed view and commands pinned to both the song and the latest journal change. A worker renders and fingerprints each A/B buffer. The browser stores recovery data separately from user downloads. The CLI imports a verified bundle into a fresh directory. See [review and restore](phase-3-18.md) for the controls and file limits.

[Song proposals](adr/0043-bounded-song-reviews.md) describe a step, a pattern, a transformation or an automation range against an exact base. The Rust validator checks the complete song and reports all affected uses. The offline renderer advances a fresh voice from one bar before the audible range using the absolute sample clock. New renders have a separate format ID so earlier audition hashes remain replayable. [Chain Studio](phase-3-19.md) and the MCP audio tools use the same Rust window calculation.

[Versioned jams](adr/0044-versioned-jams.md) give an operator-selected MCP client a short score excerpt and a page of history. Rehearsals use offline Evolution. Submission publishes a separate portable history with up to three pending local phrases. The source journal stays unchanged. The operator can verify that the returned bundle extends the exact handoff before creating a new working directory. The [Astra 6.3 playbook](phase-3-20.md) is optional.

[Personality evolution](adr/0069-personality-evolution.md) shares the Rust gesture writer between short phrases and linked arrangements. The local agent and the browser can each propose eight scenes with a recurring motif, a breakdown and two personality changes. The existing voice plays the compiled score.

[Live personality changes](adr/0070-live-personalities.md) use the same gestures on the swung song clock. The operator sets the three styles manually or borrows them from a pending proposal. The Rust conductor reacts to the player's five controls, one-bar fills and played replies. Generated notes stay separate from the input and take recording stores the decisions as performed music.

[Live MIDI exchange](adr/0071-midi-exchange.md) brings one explicitly armed Web MIDI input or laptop keyboard into the same Rust conductor. The next bar voices the captured call, then the active personality answers a gap. The last eight nonempty human calls shape the rhythm and articulation. Only performed music goes into the take.

[Direct Duet](adr/0072-direct-duet.md) adds a second Evolution voice for the performer. The chain timestamps monitor events at the render cursor and learns phrasing on the input clock. A sparse take track preserves the duet and the existing score holds the sequenced voice. A transferable snapshot lets the UI follow the audio without driving its scheduling.

[Room to Play](adr/0073-space-mixer.md) adds independent player controls and a two-voice gain matrix to the take path. Space applies optional rhythmic constraints to the local conductor's answer at a downbeat. The worklet batches live dial changes in fixed WebAssembly memory and keeps MIDI delivery ordered. See [the audition guide](phase-3-56.md).

[Live phrasing](adr/0082-astra-phrasing.md) carries the player's accents, overlaps and relative gate lengths along with the pitches that Astra answers. Direct and Exchange share this rule. Space can still shorten the reply. Replay uses the recorded notes.

[Phrase awareness](adr/0083-astra-phrase-awareness.md) lets Direct with Space wait for a late pickup to resolve. A complete phrase supplies the pitches and articulation. The current bar supplies the gaps. Both native and browser sessions use the same Rust decision.

[Shared motifs](adr/0084-astra-shared-motifs.md) connect a human edit of Astra's performed ending to the source call. A later statement can bring back that change after the new personality and Space have shaped the answer. Four session-local edits stay independent of human votes and saved repertoire.

[Long Memory](adr/0074-long-memory.md) tracks repeated human figures inside one Direct performance and lets the local conductor quote one at a safe phrase entrance. The worklet translates delayed MIDI timestamps across discontinuities in the browser clock. The panel can defer routine redraws independently of the audio and input clocks. See [the listening and timing checks](phase-3-57.md).

[Second Nature](adr/0075-develop-and-keep.md) develops each remembered figure in the current personality. The editor captures ranges as separate versions on the same song and renders their original performances for A/B. See the [listening and capture guide](phase-3-58.md).

[Countercurrent](adr/0077-motif-repertoire.md) shares one definition of a motif across listening choices and live input. Rust ranks the source versions, schedules calls and replies, and changes the texture at breakdowns and peaks. The editor sends at most four rows at arm time. See the [listening guide](phase-3-60.md).

[Afterimage](adr/0076-saved-motifs.md) rebuilds an index of explicit A/B choices from the portable history. Direct can start with an earlier performed figure. A new repeated live call takes priority. See the [listening guide](phase-3-59.md).

## Further work

Separate composition, pattern algebra, transport, scheduler, synthesis, devices, recording, rendering, versioning, agent operations and presentation. Canonical composition independent of DAW and agent. Targets: internal synth, MIDI, Ableton, offline renderer and future AP-16.

Provisional repository layout: apps/{cli,studio}, packages/{domain,patterns,protocol,composition,devices,agent}, crates/{audio,acid,scheduler,midi}, compositions/ap-001, docs/{adr,research,benchmarks}, moon.yml. Create only what the working slice needs.

Cloudflare Artifacts can be evaluated for Git remotes; R2 for stems; Blood Golem for durable production actors. None is required for MVP. Durable replay must not blindly repeat external DAW commands: use idempotency and reconciliation. Astra audio feedback is an unvalidated integration; keep model providers replaceable and outside real-time execution.
