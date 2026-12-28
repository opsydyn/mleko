# Synapse Ensemble

Give a team one objective. The starter score delegates two parallel drafts, sends both to a separate reviewer and gives all three contributions to an editor for a final answer. Each task is one text request per attempt. The score determines who receives the objective, each input and any retry.

## Run locally

Use Node 24+ from the kit root or apps/conductor. In a source checkout, first run `npm run setup` and `npm run synapse:build`. The kit includes the compiled Blood/WASM module and browser bundles.

```sh
node synapse/ensemble/server.mjs
```

Open the private URL printed by the server. Keep it secret. It grants access to the run, provider spending and outputs. The browser removes its token from the address bar. Reopen the original URL after refreshing. The service listens on 127.0.0.1, port 8768 unless PORT is set. No provider call happens until you confirm the plan.

The default uses four independent agent slots on the same local Ollama model, llama3.2. Supply a running model yourself. Slots have separate requests and no implicit conversation history. A distinct reviewer slot does not guarantee a different model or a correct review.

To mix providers, use `node synapse/ensemble/server.mjs agents.json`. Use the [Relay configuration guide](../relay/README.md) for model IDs, key environment variables, endpoints and trusted custom modules. The starter score requires four slots in array order. To use fewer, edit the score before running. For custom agents the phase is Draft, Review or Final. The prompt contains the objective, assignment and only the declared inputs in a JSON array. Outputs is empty. A Node step also receives ensemble=true. Respect abort signals and handle repeat attempts safely. Only connect agents you trust with the data.

## Direct the session

1. Inspect the graph before starting. The large centre node represents the final deliverable. Click a node to inspect its agent, dependencies and optional fallback. Gold dashed connections indicate pending inputs. Mint connections indicate delivered inputs.
2. Enter the objective and choose **Review and run**. Check the recipients, fallback routes and maximum calls. The default makes four requests if successful and at most six with fallbacks. Calls can incur provider charges.
3. **Pause delegation** stops new requests. In-flight work may finish. **Resume** schedules ready work. **Cancel run** aborts outstanding calls locally and ignores late replies. A remote provider may still process or charge for an aborted call.
4. Select a finished task and **Save output**. Save activity exports status events for replay in dist/Synapse.html. It includes agent names and excludes the objective, score text and answers. The live graph shows all input edges. Legacy activity replay represents a single current wait per task.
5. Save anything you need before clearing. The server holds one run in memory. Closing the browser leaves the run active. Clearing the session or stopping the server discards it. Score edits are local to the tab. Use **Save score** to retain them and paste saved text in the editor to reuse it.

## Write an ensemble score

Start from [Ensemble.mleko](Ensemble.mleko). Use the score editor to preview changes. The server recompiles the submitted score before dispatch. Invalid edits leave the current plan intact. The browser embeds the starter score at build time.

- Set timeout to 1–300 whole seconds per attempt. Use up to eight numbered tasks in consecutive order starting at 1. Each instruction is a single quoted line of at most 78 UTF-8 bytes. The objective accepts 4,000 characters.
- Each task has a Draft, Review or Final role and a required one-based agent slot. Use `fallback N` to preauthorise one other slot. Each slot runs one task at a time. Agents are configured outside the score.
- Declare inputs with `after (1, 2)`. References must be distinct and earlier. Review must directly inspect at least one Draft and must use different primary and fallback slots from all its direct inputs. Final comes last and must include a Review. Every task must contribute to Final.
- When a slot is contested, tasks with more downstream dependents run first, then earlier task numbers. On failure, timeout, empty output or output beyond 16,000 characters, the scheduler tries the named fallback once. If no permitted route remains, the run stops. A fallback repeats the task from its declared inputs. It does not resume a partial answer.
- Review provides feedback to the final author. It is not a pass/fail gate. Check the output before using it. Model responses are displayed as text and never executed as workflow commands.

## Verify

From source, run `npm run synapse:ensemble:test` after building with Python Playwright and Chromium available. Tests use controlled local providers. No external model or provider account is required for verification.
