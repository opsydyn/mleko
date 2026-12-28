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

Optional typed routes `on agent.wait : Pulse` and `on agent.handoff : Pulse` customise the visuals and sound. Older seven-route scores inherit the context and result pulses respectively. The single-turn Codex adapter does not invent dependencies. Synapse visualises reported relationships and never starts, cancels or redirects jobs.
