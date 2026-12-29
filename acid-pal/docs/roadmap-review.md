# ACID PAL core roadmap

## After Phase 3.20

The next useful studio milestone is **hearing an answer in context while the groove keeps running**. The first release still needs clean hardware timing and a convincing dry voice. Those checks remain separate from any progress on the agent.

| Priority | What works | What closes the gap |
| --- | --- | --- |
| 1 · Sound and time | One Rust voice, the sample clock, offline rendering, scheduled notes, accents, slides and automation. | Demonstrate uninterrupted live, buffered, recording and replay passes at an actual period of 512 frames or less under verified scheduling. Repeat at 256. Compare filter resonance, repeated accents, slides and decay against dry TB-303 evidence and get a human listening decision. |
| 2 · Agent collaboration | The [versioned jam session](phase-3-20.md) can read decisions and checkpoints, rehearse a local phrase with knob changes and return three pending alternatives. | Try a real Astra 6.3 session and a return after human selection. Record whether the second pass responds to the actual decision, preserves the motif and respects the stop switch. Direct model audio input is unverified. |
| 3 · Studio | Web Effect Knobs, shared headless native commands, arrangement, punch, recording, history, clips, MIDI and stems. | Finish real native arrangement dispatch and device testing when Mac work resumes. Verify T-8, S-1 and TR-6S timing and reconnect. Import and play the Live export in Ableton. |
| 4 · Production and later work | AP-001 has one 192-bar dry arrangement and repeatable review material. | Judge and finish *The Harmonica*, then build the remaining three tracks. Freeze the completed Rust fixtures before a byte comparison with Blood. Shared repositories, remote services, AP-16 and Blood Golem remain optional. |

### Recommended next increments while away

1. **3.21 · Version comparison.** Pick two historical song versions or a checkpoint and a proposal. Show what actually changed in notes, gestures and order, preserve their original take links and play a chosen passage from each. Include every later occurrence of a shared pattern. Make it possible to review the next repeat without resubmitting the edit.
2. **3.22 · Bring back one idea.** Lift only selected bars from a past plan onto the current song. Detect changed source notes, neighbouring slides, shifted sections and overlapping dial changes. Preserve unrelated work. Return conflicts for review and require a fresh audition before a new decision.
3. **3.23 · Rehearse a handoff on the beat.** Prepare an alternative off the audio thread, let the producer arm it, then switch at a scheduled bar boundary. If the buffer is late or the score changed, keep the current phrase playing. Verify cancellation, undo, repeatability and continuous timing under load before considering live device use.
4. **3.24 · Explicit preferences.** Let the producer record what to keep or change and choose which decisions to reuse across sessions. Distinguish a preference from a single vote.
5. **3.25 · Multi-section writing.** Review several connected phrases across section boundaries, preserving local edits, transitions and one clear way back.

The agent never owns transport, device setup, unlock, approval or merge. A live handoff needs explicit human arming. Compare these increments with the [original brief](HANDOFF.md) and [acceptance criteria](ACCEPTANCE.md).

## Historical assessment after Phase 3.16

Review of `2eed06c` against the [original brief](HANDOFF.md) and [acceptance criteria](ACCEPTANCE.md). The milestones below are recommendations.

**Update after the review.** [Phase 3.17](phase-3-history.md) adds the Rust song journal and CLI. [Phase 3.18](phase-3-18.md) adds portable history, checkpoint and review controls to Chain Studio and the headless native adapter. [Phase 3.19](phase-3-19.md) adds local and shared pattern edits, individual steps and automation proposals with short auditions on the full AP-001 score. The assessment and recommended sequence below describe the 3.16 baseline. Hardware timing at 512 frames or less, TB-303 listening checks and the native Mac window remain open.

**Keep sound and timing first.** The instrument can play a full song and an agent can propose musical changes today. The biggest gap for writing an EP is the ability to reopen the project tomorrow, see exactly what changed and hear or restore any approved version. Pattern branches cover part of that workflow. Chain Studio keeps the current song and its recovery copies.

## What remains on the core roadmap

| Area | Working today | What would close the gap |
| --- | --- | --- |
| 0 · Feasibility | Local Rust engine, deterministic fixtures, WebAssembly, Effect Knobs and MIDI profiles | Keep the reference fixtures current as changes are approved. Revisit optional technologies when there is a specific integration to test. |
| 1 · Sound and timing | Saw and square, filter, envelopes, accents, slides, ties, swing, 16-step sequencing, deterministic rendering, MIDI and WAV | Demonstrate uninterrupted playback at an actual period of 512 frames or less. Finish level-matched listening and compare resonance, repeated accents and slide transitions against a known dry TB-303 performance. |
| 2 · Musical collaboration | Local MCP, named pattern forks, seeded changes, musical diffs, A/B, human merge and restore | Extend history to whole songs and takes. Enable short pattern reviews inside long songs. Verify the [MIDI profiles](phase-2-midi.md) on T-8, S-1 and TR-6S, including clock drift, articulation and reconnect. |
| 3 · Studio | Web arrangement, live cues, five automation lanes, recording, punch, replay, recovery, clips, stems and Live ZIP. [Shared session controls and headless arrangement commands](phase-3-parity.md) | Connect the native arrangement window to playback, storage and export. Verify both windows, accessibility and Core Audio on a Mac when resumed. Test actual import in Ableton Live. |
| 4 · Optional | The instrument and reviews run locally | Defer shared remote repositories, cloud storage, Blood Golem and AP-16. [Freeze the finished Rust reference](adr/0018-rust-reference.md) before comparing Blood outputs byte for byte. |

**Why timing still gates release.** In the [3.10 diagnostics](phase-3-10-15.md#timing-evidence-for-310) at 512 frames, the live client reported 12 xruns and playback from memory reported 13 with the UI absent. The host denied real-time priority. This leaves scheduling and delivery as well as synthesis to investigate. Repeat the buffered and live runs with verified real-time scheduling at 512 and 256, then check physical output during performance, recording and replay with UI activity. Record actual periods, late fills and client and server xruns. Matching offline samples and a browser latency request cannot establish this result.

**Music still to make.** [The Harmonica](phase-3-10-15.md#315--ap-001--the-harmonica) is a dry single-voice arrangement. Production, listening approval and release assets remain, along with *The Undertaker*, *Blood Meridian* and *The Last Duel*. More pattern lengths, interleaving, stretching and polymeter can follow a concrete writing need.

## How far can an agent go?

The [local Rust MCP server](../src/mcp.rs) exposes [ten tools](phase-2-mcp.md#eleven-tools-through-phase-319). A client chooses what to try. The supplied [variation](../tools/mcp_variations.py) and [arrangement](../tools/mcp_arrange.py) clients run scripted recipes. There is no built-in model judging a take, learning preferences or directing a session.

| Workflow | Available to a client | Human boundary |
| --- | --- | --- |
| Inspect | Read tempo, swing, order, sections, lock, branch heads, owner labels, instrument, notes and every use of a pattern | No device setup, unlock or live transport control |
| Vary | Fork from main and transform a stored pattern on an owned fork. Choose vary, mutate, rotate, reverse, transpose, invert or Euclidean accents | Writes require the expected revision and an operation ID per actor. Transforms include a listening note. A human edit ends agent ownership. No direct writes to main. |
| Compare | Diff the proposed merge, render a mono 48 kHz 24-bit WAV or measure duration, peak and RMS | Measurements help check output. People judge groove, articulation and preference. |
| Submit patterns | Submit one to three candidates as a `.acid.json` review for Variations | Synchronized, level-matched A/B. Explicit **Approve** then **Merge** into the browser copy. Save ZIP to keep the journal. |
| Propose arrangement | Return a recipe that the client can save as `.review.json`. Swap neighbouring sections and shape cutoff, resonance and accent with a seeded rise or retreat. | Chain Studio requires playback on both sides, stop and explicit **Accept**. Rust rechecks the exact base. Reject leaves the music unchanged. |

Browser decisions do not flow back to a running MCP project. To retain a pattern merge, save the browser ZIP or have a human [merge the reviewed heads in the original project](phase-2-branches.md). For an arrangement, save the updated Chain project.

The [operator stop switch](phase-2-mcp.md#human-override) persists across restarts, blocks agent changes, proposals and audio work, and leaves inspection and human playback available. This is a trusted local workflow. Actor labels are operator supplied and a client with independent shell access can bypass MCP permissions.

### A real song exposes the limit

On a disposable project from [The Harmonica](../compositions/ap-001/the-harmonica.json), the server inspected all 192 bars at revision 66. A retreat with seed 303 moving Signals earlier from bar 97 returned an unapproved comparison covering bars 81–120. The main score and empty journal were unchanged.

On the same song, `composition.fork`, `audio.render` and `audio.analyse` each rejected the full duration. The [two-minute check](adr/0039-long-form.md) also applies to MCP transform, diff and submission. It allows inspection and bounded arrangement reviews. The full song still plays and exports outside that MCP path.

Pattern 13 plays at bars 81, 82, 83, 85, 86, 89, 90, 93, 97 and 99. A request to change bar 81 needs to show all ten uses. A useful next capability is to audition a short passage with its lead-in and slide continuity, then choose explicitly between editing the shared pattern and making a local copy for one occurrence.

## Which versions survive reopening?

| State | What survives | Limits |
| --- | --- | --- |
| [Pattern project](adr/0019-musical-branches.md) | `base.json` and ordered `history/` records replay forks, transforms, merges and appended restores. Agent edits retain actor, note, recipe and operation identity. Historical scores can be exported. | Fixed song structure. The [Variations archive](../src/score/studio.rs) allows 512 records and 1 MiB for base plus history. Keep backups of this trusted local journal. |
| [Chain project](../player/chain-project.ts) | Current score, optional take and partner, selected side, phrase, controls, cursor and pending review. Reopening requires a fresh audition. | [Undo and Redo](../player/chain.ts) are session-local with up to 64 prior snapshots. Accept keeps the resulting score. Accept and Reject both clear the proposal. There is no durable decision log. |
| [Recovery](adr/0037-project-recovery.md) | Two rotating IndexedDB generations with stale-tab protection | Useful after a crash. Older edits roll off and cannot be named or branched. |
| [Desktop session](phase-3-parity.md) | Saved score and exported recordings | Saving a score ends step undo. The standalone browser project is independent of the desktop session. |

The [three-way merge](../src/score/branches.rs) pins both heads, preserves independent pattern changes, and rejects ambiguous ancestry or divergent edits to the same pattern. Treating a pattern as a unit protects ties and slides. There is no equivalent history for tempo, patch, section order, automation or takes. The journal captures a merge, but there is no common record of the auditioned material, reviewer and decision across both workflows.

**Revision numbers can repeat.** In the Rust WebAssembly editor I changed 142 BPM at revision 66 to 143 BPM, restored the original bytes using the same operation as Chain Undo, then changed to 141 BPM. Both distinct results had revision 67. The [arrangement review](../src/score/proposal.rs) already compares the complete original on preview and acceptance, so this experiment showed no approval bypass. Keep that protection.

A file format version tells the reader how to decode a file. A score revision guards a local edit. A journal number orders records. An actor's operation ID detects fork and transform retries. An autosave generation protects against stale tabs. None alone identifies the exact musical state across independent copies.

## Recommended sequence while Mac work is deferred

1. **3.17 · Durable song history in Rust.** Start headless with a named checkpoint, one accepted arrangement and an appended restore. Give the project and each immutable change an identity, record parent links, exact base and candidate, actor, recipe, seed and human decision. Keep rejected proposals separate from the playing head. Import existing projects without rewriting history or inventing past approvals. Prove that reopen and restore reproduce the original musical events, MIDI and WAV, that a divergent revision 67 cannot be substituted, and that retries and competing writes cannot apply twice.
2. **3.18 · One review and history view in Effect Knobs.** Let both interfaces present the same pending, accepted, rejected and stale proposals. Show affected bars, section order, lane changes and linked takes. Keep immutable references to audition renders and their settings. Require an explicit human action against the exact project head. Test both command paths, offline handoff, restart and conflict recovery.
3. **3.19 · Agent work inside long songs.** Budget the audition window separately from the project length. Test pattern 13 on the full AP-001 score, including every affected occurrence and a change to an unrelated section while review is pending. Then extend proposal types to individual note edits, new patterns and all five automation lanes. Retain the audition budget and human approval.

Leave device configuration, automatic merging and unrestricted transport outside the agent's authority. Any later live proposal should be human-armed, validated and scheduled on a musical boundary. History, storage and inference stay off the audio callback.

## Review checks

At the baseline above, 44 targeted Rust tests and 10 targeted Node tests passed. The two experiments above used a scratch MCP project and an isolated editor. No musical approval, hardware pass or Mac validation was performed. Timing counts above come from the earlier published runs.

To repeat the targeted suites, use the [parity build setup](phase-3-parity.md#reproduce-the-checks) and keep the same output directory for the Node tests.

```sh
cargo test --release --locked --all-features --test mcp --test branches --test branch_cli --test transform --test audition --test sections --test arrangement
cd player
node --test-name-pattern='approval|projects|revision|locked|round-trip|reproducible' chain-test.mjs
node --test-name-pattern='approval|revision|confirmation|selection' parity-test.mjs
```
