# Synapse Cognition

## Run locally

Use Node 24. From the extracted kit root, run `node synapse/cognition/server.mjs`. In a source checkout, first run `npm run synapse:build` in `apps/conductor`. Open the private URL printed by the server in Chromium. Keep the full URL private as its token grants operator access. The server listens on loopback port 8771 unless you set PORT. Stop with Ctrl+C.

You can create, search and compare notes without a model. Running the team requires a provider. The default [five slots](../autonomy/local.json) use Ollama with llama3.2 installed locally. To configure your own, run `node synapse/cognition/server.mjs agents.json` with [Relay provider settings](../relay/README.md) in the order Plan, Draft, Draft, Review, Final. Provider requests can incur charges. Score credits are scheduling units.

## Try a comparison

1. In Discoveries, save “Keep the low end in mono.” Search for “bass” and inspect the match.
2. Start a new note with “Keep bass in stereo.” Check the opposing guidance before saving.
3. Enter a team objective and confirm the run. When the run finishes, open Review discoveries if any agent proposed a note. Compare its excerpt and any conflicts, then reject or approve it. A proposal never attaches itself to another prompt. Clearing the run or restarting discards pending proposals.
4. To allow reuse by a provider, change the memory policy to `access approved`, explicitly mark the record eligible when saving, attach it to a subsequent run and confirm. The server checks eligibility, retention, conflicts and confidence before each dispatch. Deleting a record cannot retract previous transmissions.

## Score

Edit the [complete score](Cognition.mleko) in Edit score. Blood/WASM validates the policy. Local JavaScript computes the search and comparisons. The server enforces saving, recall and review.

```mleko
cognition {
  retrieval semantic
  similarity 25
  conflicts warn
  confidence 60
  proposals team
  approval human
}
```

- `retrieval semantic` combines English concept groups and local word co-occurrence. `literal` uses normalized terms alone. Similarity (1–100) sets the minimum rounded cosine score for matches and graph links. Neither mode sends search text to a model.
- `conflicts warn` requires explicit acknowledgement of conflicting saved records for proposal approval. `block` prevents conflicting saves and recall. Checks compare up to 20 sentences per body for overlapping topics with opposing instructions, negation or different numeric targets in comparable units. These rules can miss contradictions or flag legitimate differences in context.
- `confidence` (0–100) sets a recall floor. A proposal starts at 45 and gains 15 for a verbatim excerpt. Saved notes start at 70 when rescored. Each distinct similar origin adds 5 up to 15. Each conflicting record subtracts 25 up to 45. Scores change with the library. Similar origins can repeat the same error. The score does not measure factual accuracy.
- `proposals team` allows Draft, Review and Final. Select `final` or `off` to narrow this. Only `approval human` is valid. The team can still discuss its ordinary outputs under the Autonomy sharing policy.

Agents may append one final line to a deliverable, without an extra model call.

```text
Keep bass in mono for this mix.
DISCOVERY {"title":"Bass placement","body":"Keep bass in mono for this mix.","quote":"Keep bass in mono for this mix."}
```

The title allows 1–64 characters, body 1–2000 and quote 8–500. The quote must appear in that same output. This checks attribution only. Review whether it actually supports the claim.

## Storage and testing

Cognition uses its own plaintext SQLite library at `~/.mleko/synapse-cognition/discoveries.sqlite`. Set SYNAPSE_COGNITION_DIR to choose a private directory. There is no automatic import from Memory. Approved records contain the title, body, origin, sharing choice and timestamps. The review excerpt stays transient unless included in the body. The default score keeps up to 100 records for 30 days, local only, with at most three references per run when sharing is enabled.

In the source checkout, `npm run synapse:cognition:test` runs the Node suite and a Chromium rehearsal using Python Playwright and a local fixture provider.
