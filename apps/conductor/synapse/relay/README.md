# Synapse Relay

Relay is a standalone local console for one to six model-backed agents. It reuses the Synapse Blood/WASM score and network. A separate Node process owns the provider connections and commands. The main Mleko app, read-only event bridge and local Command pool are independent.

## Start

Use Node 24 or later. Run the following from the extracted kit root or from apps/conductor in the repository. In a source checkout, first run `npm run setup` and `npm run synapse:build`. The kit already includes both browser bundles.

```sh
node synapse/relay/server.mjs
```

Open the **private URL** printed in your terminal. Keep it secret. It grants control of every registered agent, including spending access and reading final results. The browser removes the token from the address bar. Use the original private link to reconnect or reload. Stop with Ctrl+C. Restarting rotates the token and clears the in-memory session. The default port is 8767. Set PORT to override.

The default configuration expects a running local Ollama server with llama3.2 installed. Scout and Scribe are independent slots using that same model. No model is included or automatically installed. Registered means configured, not health-checked. No provider request happens until assignment.

## Configure providers

Pass the path of your own JSON file when starting the server.

```sh
node synapse/relay/server.mjs agents.json
```

Example agents.json (replace model IDs with ones supported by your provider)

```json
[
  {"name":"Scout","kind":"openai","model":"YOUR_CHAT_MODEL","keyEnv":"OPENAI_API_KEY"},
  {"name":"Scribe","kind":"anthropic","model":"YOUR_MESSAGES_MODEL","keyEnv":"ANTHROPIC_API_KEY"},
  {"name":"Studio","kind":"ollama","model":"llama3.2"},
  {"name":"Reviewer","kind":"agent","model":"review-v1","url":"http://127.0.0.1:9001/step"}
]
```

Use unique agent names of up to 16 ASCII letters, digits, hyphens or underscores. Set keyEnv to the **name** of a server-side environment variable. Never put secrets in names, models, URLs or labels. Configure only trusted endpoints. Use HTTPS or loopback HTTP. Redirects and URL credentials, queries and fragments are rejected. Set url to the full endpoint to override the defaults.

| Kind | Endpoint and response |
|---|---|
| openai | Chat Completions, /v1/chat/completions, plain message content and stop |
| anthropic | Messages, /v1/messages, text content and end_turn |
| ollama | /api/chat, non-streaming message content |
| agent | Your own HTTP endpoint implementing the protocol below |

## Operate

1. Select an agent on the network or in the sidebar. Enter a brief and confirm the provider. A task normally makes **three model calls** for a public outline, draft and final result. Each call receives the brief and previously completed steps. Provider charges and data retention rules apply.
2. Pause after the current step. Resume sends the next step. The final step runs to completion unless cancelled or redirected. The ring shows completed steps plus any progress reported within the current step.
3. For a redirect, click an idle destination and review the confirmation. The new provider receives the original brief and completed steps. An unfinished step restarts from the last checkpoint. The old call is aborted locally. It may still complete or incur charges upstream. Late responses cannot update the transferred task.
4. Cancel discards checkpoints. Retry repeats the failed step and can incur another charge. A failure can indicate an unavailable server, missing model, invalid credentials, truncation or timeout. Check your provider separately. Raw error bodies are kept out of the browser.
5. Save result before clearing the slot. Save activity exports status-only JSONL for replay in dist/Synapse.html. It includes agent names and task numbers. It excludes prompts, model output, credentials and endpoint labels. The centre node anchors the layout. Other agents do not receive its work unless explicitly selected.
6. Closing the tab leaves the server running. Anyone with the link can see all results. Use on a trusted machine. Do not expose the port through a proxy. All workers and outputs live in memory. Restart before 19,500 activity records. The browser polls for changes while open.

The supplied adapters handle text tasks. They do not execute model output, give models a shell, or attach to existing Codex sessions. Raw model outputs are untrusted text. Task briefs are limited to 8,000 characters, each step to 120 seconds and 64,000 output characters, and an HTTP response to 1 MiB. Progress follows provider checkpoints, with finer updates available below.

## Connect a custom agent

The agent transport works with any language. Accept POST with a JSON body. When configured, keyEnv supplies the bearer token. Example draft request

```json
{"id":7,"phase":"Draft","model":"review-v1","prompt":"Review this plan","outputs":["Public outline"]}
```

The phase is Outline, Draft or Final. Outputs are ordered completed steps. A task ID is local to this Relay process and can be retried. Return UTF-8 newline-delimited JSON, flush progress as work proceeds and close the response after one result.

```jsonl
{"type":"progress","value":0.4}
{"type":"progress","value":0.9}
{"type":"result","text":"Draft ready for review"}
```

Use fractions from 0 to 1. Treat a closed connection as cancellation where supported. Implement any authorisation, idempotency and safeguards for downstream side effects in your own agent. No exactly-once execution is guaranteed.

For SDKs requiring a custom client, pass a trusted .mjs path instead of JSON. It runs with full Node privileges. Export a default array of objects with name, label and async step({id, phase, prompt, outputs, signal, progress}). Return the public output string. Honour the AbortSignal and optionally call progress(fraction). Use only your own reviewed modules. Never load a model-generated file as configuration.

## Verify from source

Run `npm run synapse:relay:test` after building, with Python Playwright and Chromium installed. Tests use loopback protocol fixtures without external AI calls.
