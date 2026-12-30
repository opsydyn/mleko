# Synapse Reference

Use Node 24 and Chromium. From the extracted kit root, run `node synapse/reference/server.mjs`. From the source checkout first run `npm run synapse:build` in `apps/conductor`. Open the private URL printed in the terminal. Keep the token private. It grants operator access to the loopback server on port 8775. Stop the server with Ctrl+C.

## Listen without a provider

1. Open **Compare mix & reference**. Drop your mix on A and the reference on B, or choose files. Click **Approve & compare**. One comparison uses one Laboratory run. Decoding is silent.
2. Each graph node represents the largest measured gap for a category. Click a node or the corresponding button to loop the passage. The graph label shows mix time. The list shows both timestamps, and the selected readout includes milliseconds. Level differences are A minus B. A positive reading means more in the mix.
3. Choose **Mix** or **Reference** to crossfade between simultaneously scheduled sources. The excerpt loops for the shorter of the paired window durations at original speed. Level match attenuates the louder window without boosting the quieter one. It skips windows at or below −70 LUFS. Both modes use common headroom and 5 ms edge fades. Click **Stop**, close the panel or hide the tab to silence playback.
4. Open the report to inspect the figures. **Save locally** stores only report text in Discoveries. Keep the tab and pair loaded to audition citations. **Unload both**, replacing a file or reloading the page removes the active cues. Clearing a team run leaves the comparison available in this tab.

## Ask a team to interpret the comparison

In Edit score, change `access local` to `access approved` and apply. Open the comparison, review the report and check **Include report in next team run**. Return to the team. Enter an objective such as “Compare my mix with the reference. Cite each finding ID, explain what to listen for and suggest one reversible mix adjustment.” Review the provider list and exact report, then confirm.

The default five roles require Ollama with llama3.2. For other providers use `node synapse/reference/server.mjs agents.json` with the [Relay provider format](../relay/README.md) in Plan, Draft, Draft, Review, Final order. Provider charges may apply. The measurements can be used without a model.

Agents receive numbers and timestamps only when you attach the report. Each participating provider receives the same report. An exact bracketed finding ID in a task's public output adds an audition button when you select that task in the network. A model may omit or alter IDs. Only IDs from the current comparison activate cues. The deterministic finding graph is always available after analysis.

Agents can also request a comparison by proposing a [Reasoning experiment](../reasoning/README.md) with the exact body `reference compare`. Approve the proposal and open it in Discoveries to choose the two files yourself.

## Measurements and score

The [complete score](Reference.mleko) extends [Instruments](../instruments/README.md). Blood/WASM validates the score and computes Taffeta stereo, band and attack features. Local JavaScript pairs windows, applies Carbon's K-weighting equations and builds the report. Web Audio schedules the excerpts.

```mleko
reference {
  compare permit
  alignment relative
  window 5
  audition matched
}
```

- `compare off` disables new comparisons. Taffeta and experiment permissions must also be enabled. The Instruments duration and size limits apply to each file. Recordings need at least 250 ms and an 8 kHz or higher sample rate. Both decoded files are held in memory. Browser codec and playback rate support vary.
- `relative` compares matching fractions of each recording. `elapsed` compares equal timestamps until the shorter recording ends. The nominal window accepts 1–20 seconds. Equal windows divide the shorter duration evenly to avoid a very short tail. Rerun after changing settings. There is no beat, key or verse matching.
- `matched` enables level matching initially. `original` preserves the initial level difference. Change this while auditioning.
- Loudness is the ungated K-weighted stereo average per window in LUFS with a −120 floor. Differences use LU. Crest is sample peak relative to RMS. Stereo compares side-power share and reports mono fold-down changes. The spectrum finding picks the biggest low, mid or high energy-share gap in percentage points. Activity compares transient candidates per second. Energy shift compares the change in loudness across adjacent windows, with playback centred on the boundary. Undefined ratios and unavailable transitions are omitted. Differences describe these recordings and do not prescribe a target.

The local server receives file byte counts for run authorization. Samples and filenames stay in the tab. Saved reports use plaintext SQLite under `~/.mleko/synapse-reference` unless SYNAPSE_REFERENCE_DIR is set. Agent interpretation is based on the report alone.

Run `npm run synapse:reference:test` from the source checkout for numerical and Playwright browser checks using local provider fixtures.
