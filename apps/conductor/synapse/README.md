# Mleko Synapse

Synapse turns public agent activity into an animated network. The centre is the first agent. Each child connects to the parent that spawned it. Light travels out for calls and back for results. The latest event on each agent controls its colour and pulse. Reported context use thickens the mesh and fills the selected agent’s ring. A dash means no measurement was reported.

## Play

Open `dist/Synapse.html` in current Chromium, or run `node synapse/bridge.mjs` from the kit root (in the repository, use `apps/conductor`) and visit **http://127.0.0.1:8766/**. The bundled six-agent rehearsal is synthetic and loops. No network connection is needed for file playback.

- Click an agent or choose one in Activity. Click an event to seek and inspect it. The feed shows the latest 80 matching events at the playhead.
- Use the hardware buttons to restart, play or pause and step to the next timestamp. Drag the timeline to scrub. Space toggles playback outside controls. F expands the visual, Escape restores the panel.
- Still stops continuous animation. The system reduced-motion preference sets its initial state. Sound starts off. Enabling it plays short cues for new events, at most one per rendered frame.
- Drop a JSONL recording to play it once. Drop a Synapse score or use Edit score to change the mapping. Apply compiles in Blood/WASM. A rejected score leaves playback unchanged. Save score downloads the editor text. The Activity download saves the entire trace separately. Keep both files to reproduce the mapping.

## Connect a local producer

Pipe one JSON object per line to `node synapse/bridge.mjs`. For an example with preloaded history run the following command.

```sh
node synapse/bridge.mjs < synapse/demo.jsonl
```

Open the printed address and choose **Live input → Connect**. The bridge sends its history immediately and follows new events. Pause to inspect while recording continues. Play catches up. Disconnect, then restart to replay from zero. The bridge keeps its history in memory until Ctrl+C, including after stdin closes. Restart it for a new session. Set PORT to change the listening port.

```jsonl
{"at":0,"agent":"Studio","type":"spawn"}
{"at":500,"agent":"Scout","parent":"Studio","type":"spawn"}
{"at":900,"agent":"Scout","type":"tool","summary":"Checking build"}
{"at":1500,"agent":"Scout","type":"context","load":0.42}
{"at":2500,"agent":"Scout","type":"result","summary":"Build passed"}
{"at":3000,"agent":"Scout","type":"complete"}
{"at":3800,"agent":"Studio","type":"complete"}
```

Use nondecreasing integer milliseconds from session start, up to 24 hours. Spawn one root, then give each new agent a unique name and active parent. Only spawn takes a parent. Completion closes that agent. Errors can recover. Context requires a load fraction from 0 to 1. Other events may also report load. Limits are 32 agents, 20,000 events, 8 MiB, 40 characters per name and 160 per optional summary. The bridge accepts lines up to 4096 bytes and skips malformed events. File import rejects invalid traces with a line number.

Only send public labels and summaries. Anyone with access to the local loopback service can read the stream. The service has no authentication or persistence. It rejects foreign browser origins. Unknown event fields are discarded, but names and summaries are exported verbatim.

## Codex CLI

For a saved `codex exec --json` stream, convert the first turn and drop the resulting file into Synapse.

```sh
node synapse/codex.mjs --replay < events.jsonl > session.jsonl
```

For live timing, append `| node synapse/codex.mjs | node synapse/bridge.mjs` to an existing JSON-producing invocation. The adapter starts no jobs. It timestamps events on arrival. The offline --replay option substitutes 800 ms intervals. It emits one Codex node for the first turn, mapping public turn and supported tool lifecycle events to fixed labels. Think means working. The adapter excludes reasoning, prompts, commands, results text and paths. It does not infer a subagent tree or context usage. Use the native event format for those.

## Author a score

Start from [Synapse.mleko](Synapse.mleko). This standalone dialect accepts one named AgentStream source and exactly one Pulse for each of spawn, think, tool, result, context, error and complete. Pick any of split, breathe, send, return, swell, fracture or converge for each event. Parameters in order are ink (ice, rose, mint, violet, ember or gold), strength (0–1), integer duration (100–20000ms) and integer cue frequency (0–2000Hz, zero mutes). The score limit is 16 KiB.

## Develop in the repository

From apps/conductor with Node 24+, run `npm run setup` once and `npm run synapse:build` to type-check the Effect Knobs controls and bundle the HTML. The checked WASM includes the Conductor lexer and Synapse compiler and motion exports. To rebuild it first, run `npm run synapse:engine` with Blood 0.0.19 on PATH. The browser host draws the projected curves with Canvas 2D. Run `npm run synapse:test` after building with Python Playwright and Chromium installed. The kit includes a ready-to-play bundle and stream scripts. The repository contains the full build inputs.

## Follow collaboration

Each agent represents a single workstream. In Activity, the coloured lanes share a time axis from zero to the latest displayed update. Thin segments show waiting. Click any lane to inspect the agent. Active counts open agents without a reported wait, including agents recovering from an error. It does not measure CPU use.

Send explicit dependencies through the native JSONL stream. In this example both agents must already be spawned.

```jsonl
{"at":8450,"agent":"Verifier","type":"wait","target":"Builder","summary":"Await bundle"}
{"at":15800,"agent":"Builder","type":"handoff","target":"Verifier","summary":"Deliver bundle"}
```

- A dashed arrow points from the waiting agent to its prerequisite. Each agent can wait for one active agent at a time. A new wait replaces the old one. Self-links, cycles and missing or completed targets are rejected.
- A solid arrow shows a handoff from sender to recipient. It releases the recipient if it was waiting on that sender. Completing a prerequisite releases all its direct waiters. An agent's own next non-context event also ends its wait. Context updates preserve the wait.
- Blood/WASM ranks agents by how many other agents depend on them directly or indirectly at the playhead. The largest count wins, with ties going to the earliest spawn. The ring marks a root blocker. Click the bottleneck to inspect it, or select a waiting agent and follow its dependency one hop at a time.
- In the demo at 10.6 seconds, Scribe needs Verifier and Verifier needs Builder. The first handoff at 15.8 seconds releases Verifier. Rewind to restore both waits.

Optional typed routes `on agent.wait : Pulse` and `on agent.handoff : Pulse` customise the visuals and sound. Older seven-route scores inherit the context and result pulses respectively. The single-turn Codex adapter does not invent dependencies. Trace mode visualises reported relationships. Command mode controls a separate local pool.

## Synapse Command

Choose **Command** in the header or open the player with `#command`. This creates six cooperative local workers in the browser. They process the full current trace, including events beyond the playhead. Disconnect a live stream first to capture it. Recorded events never issue commands. The source stays unchanged.

1. The session opens with Builder paused during a dependency audit. Verifier needs Builder's report and Scribe needs Verifier's review. **Resume & prioritise Builder** increases the work processed per scheduling interval. Each review starts only after its input is delivered.
2. Select an idle node on the canvas or use its named button. Choose a job and press **Assign**. To add a dependency, choose **Review a report** and select a worker with unfinished work.
3. **Pause agent** stops that worker between processing batches. Resume continues from the same cursor. Other agents keep working.
4. Choose **Redirect task**, then click an idle, unpaused destination. The cursor, partial results, priority and dependent reviews follow the task. The source agent retains its own pause state. Escape cancels destination selection.
5. **Export JSON** saves finished reports. **Save log** saves a JSONL activity trace for visual replay. The log may contain source agent names in report summaries. Replaying a log does not restore workers.
6. **Back to trace** freezes the local pool. Open Command again to resume. Export before loading another trace or closing the page, which discards the session.

The workload profile counts events per source agent. Error review counts reported errors. Dependency audit uses the Blood/WASM dependency graph at each event timestamp, weighting elapsed milliseconds by the number of direct and indirect dependents. Scores overlap along chains and should not be summed as wall time. A review consumes a finished report and computes its total and leading contributor.

The scheduler runs on the browser thread in cooperative batches, so background tab throttling can slow it down. It accepts only the built-in report operations. There is no shell, external model invocation or control channel to Codex or a remote agent. The existing bridge stays read-only.

## Synapse Relay

[Relay setup and agent protocol](relay/README.md) covers the separate, opt-in provider console. Run `npm run synapse:relay` after building and use its private local URL.

## Synapse Ensemble

[Ensemble](ensemble/README.md) delegates a shared objective through a typed task graph with independent review and explicit fallback agents. Build Synapse first, then run `npm run synapse:ensemble`.

## Synapse Autonomy

[Autonomy](autonomy/README.md) lets planner agents propose and revise a task graph inside a typed policy. Build Synapse first, then run `npm run synapse:autonomy`.

## Synapse Memory

[Memory](memory/README.md) adds an opt-in local discovery library to Autonomy. Build Synapse first, then run `npm run synapse:memory`.

## Synapse Cognition

[Run the separate Cognition console](cognition/README.md) to search local discoveries, compare conflicting guidance and review agent proposals under a typed score.

## Synapse Reasoning

[Run the standalone Reasoning console](reasoning/README.md) to explore questions, challenges and proposed tests and follow the evidence behind a conclusion.

## Synapse Laboratory

[Run a synthetic stereo test](laboratory/README.md) with a human-approved plan, bounded execution and reviewed evidence.

## Synapse Instruments

[Scan local audio with Taffeta](instruments/README.md), review measurements in the graph and explicitly attach a summary to a future team objective.

## Synapse Reference

[Compare a mix and reference](reference/README.md), audition aligned excerpts and review timestamped findings with agents.

## Synapse Alignment

[Find and audition corresponding musical phrases](alignment/README.md) across tempo changes, missing passages and reordered recordings.

[Synapse Translation](translation/README.md) adds beat-locked A/B loops, band isolation and mono monitoring to phrase comparison.

[Synapse Correction](correction/README.md) adds human-reviewed EQ, compression and stereo proposals with three-way audition and recipe export.

[Synapse Mastering](mastering/README.md) chains approved corrections, compares integrated loudness and true peak, and exports full-track 24-bit stereo WAV.

[Synapse Adaptive Mastering](adaptive/README.md) applies approved corrections to estimated musical sections with editable wet levels and transition times.

[Synapse Precision](precision/README.md) adds independently editable EQ, dynamics and width curves for each matched mix phrase.

[Synapse Studio](studio/README.md) combines the agent network, linked waveforms, spectral comparison and Effect Knobs with phrase parameter automation.

[Synapse Touch](touch/README.md) adds live phrase recording, raw event replay and reversible local agent edits.

[Synapse Session](session/README.md) records full-track gestures, recovers interrupted takes and lets you audition local agent edits before adding a master stage.

[Synapse Comp](comp/README.md) compares archived performances, previews editable passage joins and saves a new Session master with its source map.

[Synapse Countertake](countertake/README.md) combines five independently sourced control lanes per passage, with paired scoring, processor auditions and a recoverable master.

[Synapse Judgement](judgement/README.md) renders competing performances, scores their measured stereo output against the reference and lets you audition each result before approving a master.

[Synapse Blindfold](blindfold/README.md) runs randomised, loudness-matched A/B/X tests between the original mix, agent proposals and rendered masters. It reports identification and preference separately.

[Synapse Taste](taste/README.md) learns from explicitly saved blind tests and offers local, confidence-limited render recommendations and editable Session suggestions.

[Synapse Context](context/README.md) learns preferences for exact genre and section pairs, with local consent, confidence thresholds and reversible edits confined to matching passages.

[Synapse Discern](discern/README.md) tests EQ, linked compression and stereo width one at a time on copies of a mix passage. Blood limits the probes and evaluates the measured change. Only explicitly saved, qualified tests can guide local agents.

## Spectrum

[Audio recognition and score policy](spectrum/README.md) · [Mac testing guide](../MAC-HANDOFF.md)
