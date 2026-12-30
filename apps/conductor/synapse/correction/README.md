# Synapse Correction

## Try it locally

Use Node 24 and Chromium. From the extracted kit root run the following command. From a checkout first run `npm run synapse:build` in `apps/conductor`.

```sh
node synapse/correction/server.mjs synapse/correction/rules.mjs
```

Open the private loopback URL printed in the terminal. Keep the token private. The default port is 8778. Stop with Ctrl+C. This optional team uses deterministic rules for spectral balance, excess crest factor and side energy. It needs no model and may suggest nothing. For local Ollama with llama3.2 omit the last argument. To use your own providers replace the last argument with your trusted agents.json. Only load trusted modules as .mjs configurations execute locally.

1. In **Edit score**, change `access local` to `access approved` and apply. This enables report sharing. The supplied score keeps it disabled initially.
2. Open **Compare mix & reference**. Choose the mix and reference, then **Approve & compare**. Review the timestamped report. Select **Include report in next team run** and return to the team.
3. Request a mix review and start the run. Read the confirmation before sharing. Each participating provider receives the approved text report. The audio and filenames stay in the tab.
4. Select a completed task in the network. Open **Audition correction** for a supported proposal. Ordinary citations still open the original finding. A provider may omit suggestions or return invalid ones.
5. Switch between **Dry mix**, **Corrected** and **Reference**. All three cues share one playback clock. Try Level match, Mono and band isolation. Disable Beat lock to check against the original-speed reference. Monitor settings leave the recipe unchanged.
6. **Approve** becomes available after playing each source for at least 350 ms. This is a playback check only. Listen through the full loop before deciding. Discard stops the preview. Approval puts the recipe in the current pair's recall bank. Revoke removes it. Export JSON saves the settings and cue timestamps for manual reuse in a DAW.

## What changes

The corrected cue uses a private mix copy, a Q 1 bell, linked peak compression with 10 ms attack and 120 ms release, then mid/side width. The player measures the processed signal for level matching and peak headroom. As with Translation, matched loudness uses an ungated K-weighted estimate. These are isolated cue previews. Compressor history starts fresh at the cue boundary. Processing never rewrites either recording, renders a master or changes the analysis report.

The bank is in memory. Export before unloading, replacing files, rerunning analysis, changing policy or closing the page. Exported JSON is a settings record. Revocation cannot remove downloaded copies or the agent's original text from a task transcript. Saved reports use SQLite under `~/.mleko/synapse-correction` or `SYNAPSE_CORRECTION_DIR`.

## Score and agent protocol

```mleko
correction {
  eq 4
  ratio 3
  width 25
  approval human
}
```

Blood/WASM enforces integer ceilings for absolute EQ gain (0–6 dB), ratio (1–4) and deviation from 100% side gain (0–50 points). To disable an individual stage use 0, 1 or 0 respectively. Browser DSP runs on the selected excerpt. Carbon handles pitch-preserving reference timing.

Use one exact line per finding, with its current report ID. For example

```text
PATCH [abcd1234-F4] eq 800 -2 comp -18 2 width 110
```

The values specify Hz, dB, threshold in dBFS, ratio and width percent. Frequency must be 40–16000 Hz and active EQ must stay below the mix Nyquist frequency. Threshold is −48 to −6. Settings outside the score, stale IDs, duplicate valid lines and neutral proposals have no audition action. Agents cannot approve.

See [Translation](../translation/README.md) for cue timing, limits and fallbacks. In the source checkout run `npm run synapse:correction:test` for the signal and browser checks. Set `CORRECTION_RULES=1` to run with the offline team.
