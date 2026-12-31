# Synapse Adaptive Mastering

## Start locally

Use Node 24 and Chromium. In a checkout first run `npm run synapse:build` from `apps/conductor`. From the extracted kit root run

```sh
node synapse/adaptive/server.mjs synapse/correction/rules.mjs
```

Open the private link printed by the server. Keep the token private. The default loopback port is 8780. Stop with Ctrl+C. The optional offline team uses deterministic rules. Omit the second path for local Ollama with llama3.2 or replace it with a trusted agents.json. A JavaScript provider module runs locally with Node permissions.

## Review a section

1. Choose **Edit score**, change `access local` to `access approved` and apply. This enables sharing the text report. The default score keeps access local.
2. Open **Compare mix & reference** and choose both recordings. Approve the comparison. Inspect the timestamped report, select **Include report in next team run** and return to the team. Request a mix review and confirm who receives the report. Audio and filenames remain in the tab.
3. Select a completed task in the network. Choose **Audition correction** for a proposed change. The offline team can suggest EQ for band differences, compression for higher crest factor and width for side-energy differences. Small differences can yield no proposal.
4. The timeline shows matched phrases at their mix times. Amber outlines mark the selected phrase. Each slider controls how much of the proposed processing to blend into **every matched occurrence** of one estimated role. At 0% the stage is dry. At 100% the full proposed correction is heard. Gaps stay dry for this stage. Scroll the timeline on long tracks and select an enabled phrase to audition it.
5. Use **Edit automation.mleko** to edit the same envelope as text. Apply it to update the sliders. Undo text edit restores the most recent valid envelope. Changing a control resets the playback check. Compare Dry mix, Corrected and Reference again. Listen to multiple affected passages before approving. Approval requires all three sources to have played for at least 350 ms each on the selected cue.
6. Approval locks the envelope. Export the .mleko block from its editor for reuse by pasting into a compatible proposal. Export JSON for the underlying correction and time spans. To replace an approved stage, recall it, revoke it and reopen the task proposal. The approved bank is in memory for this comparison.
7. Reorder or bypass stages on the master bus. Render, compare loudness and true peaks, then audition the master at other findings and phrases. Export **24-bit WAV** for the full mix. The reference, beat lock, level match and monitor effects stay out of the WAV. Source recordings remain unchanged.

## Score and processing

The top-level automation block in Adaptive.mleko sets the default transition time and per-role ceilings. Blood/WASM also compiles each proposal's automation block. In a proposal, the percentages are the actual wet levels. For example, on a track with a matched buildup and drop

```mleko
automation {
  fade 250 ms
  intro 0
  buildup 40
  drop 85
  breakdown 0
  verse 0
  chorus 0
  cue 0
}
```

Use whole percentages from 0 to 100 and 10–2000 ms. Keep the cited role active. Unavailable roles must be zero. The agent protocol extends a Correction line with the reported mix role and amount, for example

```text
PATCH [abcd1234-F4] eq 100 -1 comp -18 1 width 100 section drop amount 85
```

The ID must belong to the current report and the role must match the finding. Role detection is an estimate from the existing phrase matcher. With insufficient alignment, only the cited window can be processed using the cue role. Unmatched phrases receive no stage effect. The desk cannot independently edit two repetitions of the same role.

The stage processes EQ, linked compression and width continuously, then interpolates dry and processed stereo using a smooth cubic curve at each sample. Fades are centred between adjacent active phrases. Fades to dry stay inside enabled spans and shorten for short phrases. Isolated previews restart filter history at the cue edge. The whole-track render retains history. The final true-peak trim can reduce level everywhere.

See [Mastering](../mastering/README.md) for meter and file limits. Local reports use SQLite under `~/.mleko/synapse-adaptive` or `SYNAPSE_ADAPTIVE_DIR`. From the source checkout run `npm run synapse:adaptive:test`. Set `CORRECTION_RULES=1` to exercise the offline team.
