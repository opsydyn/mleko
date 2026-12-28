# Synapse Reasoning

Use Node 24 and Chromium. From the extracted kit root, run `node synapse/reasoning/server.mjs`. From the source checkout, first run `npm run synapse:build` in `apps/conductor`. Open the private URL printed in the terminal. The loopback server defaults to port 8772. The URL grants operator access, so keep it private. Stop with Ctrl+C.

## Explore without a model

1. Open Discoveries and save a conclusion such as “Keep the low end in mono.”
2. Select that conclusion, choose New note and switch the record type to Question. Ask “Does the room exaggerate cancellation?” Check the selected conclusion before saving.
3. Add a Challenge describing an observation that disputes the conclusion. The default score marks the conclusion Contested and holds it back from provider recall.
4. Add an Experiment describing a test. Saving a plan never runs it. Record observations as Support or Challenge after you perform the test.
5. Click a point in the evidence history to read the record and its origin. Select the conclusion again to inspect the current balance. The map shows the selected record and up to five neighbours. The history includes all retained links.

## Score and evidence

The [complete score](Reasoning.mleko) extends Cognition with a required block.

```mleko
reasoning {
  questions on
  challenges on
  experiments propose
  evidence 2
  contested hold
}
```

Blood/WASM validates the policy. The local JavaScript server enforces it. Questions and challenges accept `on` or `off`. Experiments accept `propose` or `off`. These switches govern new records. Existing records remain in the history.

Every saved support adds one and every challenge subtracts one. Questions and plans add zero. A negative balance is Contested. At the evidence threshold (1–20) or above the status becomes Supported. Other balances are Open. This measures the balance of retained entries. Repeated observations can count more than once, so review independence yourself. The history uses the current threshold and preserves the original conclusion text.

With `contested hold`, the server rechecks the balance before each provider call. With `contested allow`, Cognition's separate confidence floor, conflict policy and sharing rules still apply. See the [Cognition guide](../cognition/README.md) for the search and confidence heuristics.

## Run agents

The default five slots use Ollama with llama3.2 installed locally. For other providers, run `node synapse/reasoning/server.mjs agents.json` using the [Relay configuration](../relay/README.md) with Plan, Draft, Draft, Review and Final slots. Provider costs may apply.

The default score uses local access. Agents can propose standalone conclusions, questions and plans. To request a challenge or supporting observation on an existing conclusion, edit the memory block to use `access approved`. Mark the conclusion eligible when saving, attach it and confirm the run. Only attached conclusion titles and bodies are sent from the library. Linked evidence stays local. Each attachment goes to every participating provider.

Eligible agents may append one optional line to a deliverable.

```text
Compare both configurations blind at matched volume.
DISCOVERY {"kind":"experiment","target":1,"title":"Listening test","body":"Compare both configurations blind at matched volume.","quote":"Compare both configurations blind at matched volume."}
```

Target 1 means the first selected reference in that task's prompt. A conclusion requires 0. Questions and experiments allow 0 for standalone records. Support and challenge require a positive attached reference. Review each proposed record after the run. A verbatim excerpt proves only that the agent included the passage. Check its relevance and accuracy. The server saves only approved proposals. Clearing a run or restarting discards pending proposals.

## Storage and verification

The private library uses plaintext SQLite at `~/.mleko/synapse-reasoning/discoveries.sqlite`. Set SYNAPSE_REASONING_DIR to a dedicated directory to override it. There is no automatic import from Cognition. Forgetting or expiring a conclusion also removes its linked records. Deletion cannot retract data already sent to providers.

In the source checkout, `npm run synapse:reasoning:test` runs the Node tests and a local fixture rehearsal using Python Playwright and Chromium.
