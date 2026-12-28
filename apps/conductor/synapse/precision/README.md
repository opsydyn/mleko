# Synapse Precision

Use Node 24 and Chromium. From the extracted kit root run the following command. In a checkout first run `npm run synapse:build` from `apps/conductor`.

```sh
node synapse/precision/server.mjs synapse/correction/rules.mjs
```

Open the private URL printed by the server. Keep the token private. The default loopback port is 8781. Stop with Ctrl+C. This team uses deterministic rules offline. Omit the last argument for Ollama with llama3.2. A trusted agents.json may also be supplied. Only load trusted .mjs configurations as they execute locally.

## Try a single phrase

1. Open **Compare mix & reference**, choose the mix and reference, approve the analysis and inspect the phrase matches.
2. In **Correction · Mix only**, select a numbered mix phrase. **Local suggestion** measures that pair's stereo, spectral and crest differences. When the differences are small the rules may suggest nothing. **New stage** starts neutral. Set at least one active stage target. Neither path needs a model or report sharing.
3. Each phrase has separate EQ, dynamics and width lanes. Select one, drag a point or double-click to add one. **+ Point** splits the widest gap. The arrows select a point. Edit **Time %** or **Wet %** numerically. Interior points can be removed. Dragging preserves point order. The endpoints stay at 0% and 100% of phrase duration.
4. **Stage targets** sets the bell frequency and gain, linked compressor threshold and ratio, and mid/side width for this stage. A curve controls the amount of its own effect. A 0% value bypasses that effect. A 100% value uses the full target. A neutral target has no audible effect at any setting.
5. Select a **+ P** button to include another occurrence. It starts with its own flat curves. Change them independently, even if both phrases are drops. Exclude an added phrase to leave it dry. The original phrase stays in the proposal. Use separate stages if two phrases need different EQ frequencies or compressor settings.
6. Compare **Dry mix**, **Corrected** and **Reference** for each included phrase. The playback check requires at least 350 ms per source. A curve edit resets that phrase's review. Changing a stage target resets all its reviews. Approval locks the curves. Recall and revoke to replace an approved stage.
7. Render the master, audition the result at multiple cues and export the full 24-bit stereo WAV. Before unloading, export JSON to keep the targets and all the stage's curves. The approved bank is in memory for this pair.

## Typed phrase curves

The main score's `precision { points 12 }` sets the per-lane limit from 2 to 16 points. The automation block sets wet ceilings by role and the edge fade. Use **Edit phrase.mleko** for a single phrase. For example, select P2 and apply

```mleko
phrase 2 {
  eq { at 0 wet 20 at 64 wet 93 at 100 wet 80 }
  dynamics { at 0 wet 80 at 50 wet 28 at 100 wet 80 }
  width { at 0 wet 80 at 50 wet 54 at 100 wet 80 }
}
```

Time and wet values are whole percentages. Blood/WASM checks endpoints, range and increasing times. The editor checks the phrase number and the score's limits. Edit the phrase number when transferring a block to a different phrase. Approved blocks download from the text editor and contain curves only.

## Agent review

To request team proposals set `access approved` in **Edit score**, attach the reviewed comparison and confirm sharing. Providers see the summary and cited mix phrase numbers. Audio and filenames stay local. The local suggestion control works for individual paired phrases outside the summary. A provider can return a PATCH and an optional single-line CURVE with the same current finding ID. Example

```text
PATCH [abcd1234-F2] eq 800 -2 comp -18 2 width 110 section drop amount 80
CURVE [abcd1234-F2] phrase 2 { eq { at 0 wet 20 at 100 wet 80 } dynamics { at 0 wet 40 at 100 wet 50 } width { at 0 wet 0 at 100 wet 80 } }
```

A missing curve starts flat on the proposed effects. Duplicate or invalid attached curves block the proposal. No agent can approve.

## Scope and verification

Processing uses cubic interpolation per sample, with a smooth return to dry inside each phrase boundary. The graph shows the programmed percentages before the boundary fade. An isolated audition starts with fresh filter history. The full master keeps history and applies the final true-peak trim across the track. Phrase labels are estimates. The editor lists matched mix phrases. Unmatched passages stay outside the stage. When alignment fails, comparison windows appear as numbered cues.

See [Mastering](../mastering/README.md) for metering and file limits. Local reports use SQLite under `~/.mleko/synapse-precision` or `SYNAPSE_PRECISION_DIR`. Run `npm run synapse:precision:test` in a source checkout for signal and browser tests. Set `CORRECTION_RULES=1` for the offline team.
