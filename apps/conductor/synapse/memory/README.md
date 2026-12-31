# Synapse Memory

Keep selected discoveries across Synapse Autonomy runs. The library uses local SQLite storage, explicit saving and per-run recall. It adds approved notes to model context without changing model weights. It never automatically stores a conversation or searches a provider's history.

## Run

Use Node 24+ from the extracted kit root or apps/conductor. In a source checkout run `npm run setup` once, then `npm run synapse:build`. The kit includes the browser bundles and compiled Blood/WASM.

```sh
node synapse/memory/server.mjs
```

Open the private URL printed in the terminal. You can explore, add and delete notes without a model. Reopen the original link to reload. The server uses loopback port 8770 by default. Set PORT to change it. Stop with Ctrl+C.

**Anyone with the private URL can read or delete every note and authorise provider calls.** Use a trusted machine and keep the link secret. The default storage directory is ~/.mleko/synapse-memory. Set SYNAPSE_MEMORY_DIR to a separate private directory for each project or user. The same directory shares the entire library across runs, regardless of the score. File permissions restrict the SQLite database to its owner on Unix. The database is plaintext. Avoid storing secrets. Backups, snapshots and already-open clients may retain copies.

The default team uses five local Ollama llama3.2 slots. No model or credentials are included. For other providers, run `node synapse/memory/server.mjs agents.json` using the [Relay configuration guide](../relay/README.md). See [Autonomy](../autonomy/README.md) for task permissions, costs and planner responses. Other Synapse servers do not open this library.

## Explore and reuse discoveries

1. Click **Discoveries** and choose **New note**, or open a completed Draft, Review or Final task and choose **Remember excerpt**. Review the title and text before saving. Up to 2,000 characters are copied into the editable excerpt. Saving records the excerpt, title, source label, creation and expiry times, and sharing permission.
2. Search or select a node to centre it on the map. The map shows up to six results. The buttons below it can reach every match. Lines connect notes with shared keywords. **Match objective** ranks matches in the browser by the number of distinct terms shared with your objective. No model call or automatic attachment occurs.
3. To share, edit the score before a run and change `access local` to `access approved`. Save a discovery with **Eligible for sharing** checked. Existing local records remain private. Select **Attach to next run** for each desired note. Editing the score, refreshing the page or starting a run resets the next-run selection.
4. **Review and run** lists permitted recipients and the full text of attached notes. Confirm only if the entire team may receive all selected text, including planners and reviewers. Memory permission is separate from worker-to-worker sharing. Provider outputs can quote notes. Review before distributing or saving outputs.
5. **Forget discovery** removes the local record after confirmation and stops direct inclusion in later calls from this server. It cannot retract earlier requests or material incorporated in previous outputs. Clearing a run leaves the library intact. The status trace and ledger omit note content.

## Typed policy

Start with [Memory.mleko](Memory.mleko). Its memory block appears between sharing and the allowed slots.

```mleko
memory {
  retain 30 days
  capacity 100
  access local
  recall 3
}
```

- **retain** accepts 1–365 days. Expiry is fixed at save time. A shorter active policy also restricts recall. A longer one cannot extend the saved expiry. Expired records are excluded at dispatch and cleared at startup, on listing or saving, and every minute while running.
- **capacity** accepts 1–200 notes. New saves stop at the limit. Lowering capacity never evicts existing notes.
- **access local** disables sharing. **access approved** allows explicitly eligible notes to be selected by the operator. The authenticated operator can always read the local library. Agents cannot call library commands through their output.
- **recall** accepts 0–5 notes per run. Zero disables recall. Missing, expired, duplicate or unapproved IDs are refused. If a selected record expires between calls the scheduler stops before charging the next attempt.

Score changes are local to this tab. Use **Save score** and paste the saved text into the editor to reuse changes. The browser starts in local mode each time. Run `npm run synapse:memory:test` after building from source with Python Playwright and Chromium for local verification.
