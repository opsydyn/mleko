# Synapse Autonomy

A planner selects a team from permitted slots and proposes a graph of text assignments. After each batch finishes, the next planner can use the results to request revisions, delegate a different task or finish early. The scheduler reserves an independent review and a final response. The starter score allows two planning rounds, eight calls and 24 fixed credits.

## Start

Use Node 24+ from the extracted kit root or apps/conductor. From a source checkout run `npm run setup` once and `npm run synapse:build`. The kit already includes the compiled Blood/WASM module and browser bundles.

```sh
node synapse/autonomy/server.mjs
```

Open the private link printed by the server. Keep it secret. It grants access to the run, provider spending and outputs. The browser removes the token from the address bar. Reopen the original link to reconnect. The server listens on 127.0.0.1, port 8769 unless PORT is set. Stop with Ctrl+C. No provider request happens until run confirmation.

The default uses five independent slots with the same locally hosted Ollama llama3.2 model. Supply your own running model. For other providers run `node synapse/autonomy/server.mjs agents.json`. See [Relay provider configuration](../relay/README.md). Use a planner model that reliably returns plain JSON. The default role bindings depend on the array order. Different slots can use the same underlying provider. Choose different models if you need model diversity.

## Operate

1. Inspect the permitted slots and edit [Autonomy.mleko](Autonomy.mleko) in **Edit score**. The browser and server compile the policy separately. Saving exports the editor text. Paste saved text into the editor to reuse it.
2. Enter the shared objective. Review the permitted providers, sharing rules, call limit and costs before confirming. One confirmation authorises every permitted step for this run. Agents cannot broaden permissions.
3. Select a node to inspect its assignment, inputs, cost and public output. The first planner stays at the centre. Lines show delegation or data dependencies. Gold dashed connections show outstanding inputs. Pause stops new calls while allowing in-flight calls to finish. Cancel ignores any late answers. Providers may still charge for aborted work.
4. Save the final answer and any intermediate outputs you want to keep. **Save ledger** exports slots, charges, limits, delegation and dependency IDs. **Save activity** exports status events for visual replay in dist/Synapse.html. These exports contain agent names but omit objective, instruction text and model replies. The activity format shows one current wait per task. Use the ledger for the complete graph.
5. The local process keeps one run in memory. Closing the tab leaves it running. Clear or stop the server to discard results.

## Policy and accounting

- The Blood score requires budget (1–1,000,000 credits), calls (4–9 total), iterations (1–3 planning rounds), timeout (1–300 whole seconds per call) and sharing (team or isolated). Each allowed slot 1–6 has one role and a fixed positive integer cost. Unlisted slots cannot run.
- Include at least one Plan and Draft plus exactly one Review and Final. Multiple planners rotate in slot order. Review and Final have separate slots. Draft slots run independent work in parallel, one request per slot at a time.
- The scheduler charges fixed credits before dispatch, including failed attempts. It reserves both calls and credits for review and delivery. A new round needs room for a planner and at least one draft. Credits are scheduling units, not a currency or measured token fees. Configure provider-side spending caps separately.
- Team mode gives planners earlier draft outputs and lets them route specific earlier drafts to workers. Isolated mode gives subsequent planners only previous task IDs and slots and prohibits worker input edges. Both modes send the shared objective to each selected slot and all drafts to Review and Final. Final also receives the review. The review is advisory.
- Only a planner's response can propose new work. Unsupported fields, invalid slots, cycles, duplicate or forward references and excessive charges reject the whole proposed batch before any part runs. Errors stop the session without automatic retries. Provider output is untrusted text. Relay does not execute it as code. Permissions govern dispatch and data routing, not side effects inside external providers or trusted custom adapters. Use only text-only agents you trust.

## Planner contract

A Plan call returns one JSON object. No Markdown fences. In the first round, Plan has ID 1, so a valid proposal can assign task 2 to slot 2 and task 3 to slot 3 using task 2 as input.

```json
{"tasks":[{"slot":2,"instruction":"Identify the constraints.","after":[]},{"slot":3,"instruction":"Develop a design addressing those constraints.","after":[2]}]}
```

Each instruction must contain 1–500 characters. Each after list accepts distinct earlier Draft IDs, including earlier assignments in the batch. Use empty lists for parallel drafts. The planner receives eligible slots, costs, remaining capacity and the next task ID. After the first round it can return `{"finish":true}`. The server appends review and delivery automatically.

For a custom agent endpoint, the phase is Plan, Draft, Review or Final. The prompt contains the objective and allowed inputs. Outputs is empty. Return a result text record per the Relay protocol. For Plan the text contains the JSON proposal. A trusted Node adapter receives the same fields plus the progress callback and AbortSignal.

## Verification

Run `npm run synapse:autonomy:test` from source after building with Python Playwright and Chromium installed. Tests use controlled loopback providers without external inference or charges.
