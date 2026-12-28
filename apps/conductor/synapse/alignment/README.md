# Synapse Alignment

Use Node 24 and Chromium. From the extracted kit root, run `node synapse/alignment/server.mjs`. In a source checkout first run `npm run synapse:build` in `apps/conductor`. Open the private URL printed in the terminal and keep its token private. The server listens on loopback port 8776 by default. Stop it with Ctrl+C.

## Audition a pair

1. Open **Compare mix & reference** and select the two recordings. Check the budget and approve the comparison. One comparison uses one Laboratory run. No model is needed.
2. The upper turquoise strip represents the mix. The lower pink strip represents the reference. Connections show the estimated correspondence. Crossing lines indicate changes of order. Grey slots indicate unmatched passages. Strip widths represent phrase order rather than elapsed seconds.
3. Select a paired slot in either strip or click its row for an A/B loop. The row shows both estimated roles and similarity. The selected readout gives both start times in milliseconds. Switch between Mix and Reference. They start together at their original speeds. The shorter loop duration is used for both, so rhythm can diverge within a cue at different tempos. Turn off Level match to compare original level differences.
4. Click a finding in the network to hear the largest measured gap for that metric among the matched pairs. Energy shift is available only when a pair and its successor are consecutive on both recordings. It plays a common lead-in and tail around the change.
5. Stop playback or close the panel. Reopen it to return to the same comparison. Unload both to discard the audio and active cue links. Saving locally keeps the report in Discoveries.

## Score

The [complete score](Alignment.mleko) adds this block to [Synapse Reference](../reference/README.md).

```mleko
phrases {
  beats 8
  similarity 68
  order flexible
}
```

- Beats sets the nominal phrase size from 4 to 32 beats. Try shorter phrases for quick edits and longer ones for more sustained changes.
- Similarity sets the minimum score from 50 to 100. Raising it leaves more uncertain passages unpaired. The percentage is a similarity score. It is not a calibrated probability.
- Flexible allows crossings and uses strongest available matches first. Strict maximizes total similarity while preserving order and allowing gaps. Neither mode reuses a passage.
- With insufficient rhythmic evidence, a short recording or no qualifying pairs, the display and report identify the timing fallback. Set `alignment relative` or `alignment elapsed` and the nominal fallback window in the reference block. Recompare after editing the score.

Taffeta measures onsets, filtered energy and stereo features. Carbon refines the grid and matches section markers. Refrain detects repeated material inside each recording. The cross-track comparison scores band proportions, within-phrase contour, relative energy, attack density, section role and recurrence. The reported BPM is the opening estimate. Roles such as verse and chorus are estimates from musical structure, not lyric or vocal recognition. Weak pulses, half-time rhythms, odd phrase lengths and unrelated arrangements can produce incorrect pairings. Check each suggested correspondence by ear.

## Agent review and privacy

The comparison is local by default. File sizes go to the loopback server for authorization. Audio samples and filenames stay in the browser. Storage uses a separate plaintext SQLite library in `~/.mleko/synapse-alignment`, configurable through SYNAPSE_ALIGNMENT_DIR.

For team review, explicitly set `access approved` in the memory block. Review the timestamped report, check **Include report in next team run** and confirm the exact text sent to participating providers. Ask the agents to cite the bracketed finding IDs. Matching citations in a selected task open its corresponding loop while the pair is loaded. The team receives summary findings including estimated roles, similarity and both timestamps. See [Reference](../reference/README.md) for provider setup and the full measurement definitions.

Run `npm run synapse:alignment:test` from the source checkout for numerical checks and a local provider rehearsal with Playwright and Chromium.
