# Synapse Mastering

## Run the standalone desk

Use Node 24 and Chromium. From the extracted kit root run the following command. In a source checkout first run `npm run synapse:build` from `apps/conductor`.

```sh
node synapse/mastering/server.mjs synapse/correction/rules.mjs
```

Open the private link printed by the terminal. Keep its token private. The default port is 8779 on loopback. Press Ctrl+C to stop the server. The included rules team works offline. Omit the final argument to use local Ollama with llama3.2, or supply your trusted provider JSON. A JavaScript provider module executes locally.

## From comparison to WAV

1. In Edit score change `access local` to `access approved` and apply. This enables the option to share the comparison report with the team.
2. Open **Compare mix & reference**. Load the mix on A and the reference on B. Choose **Approve & compare**, review the report and select **Include report in next team run**. Return to the team and request a mix review. Confirm the providers and text to share. Audio and filenames stay in the tab.
3. Select a completed task in the network. Choose **Audition correction** and listen to Dry mix, Corrected and Reference. Approve a proposal to add it to the master bus. Repeat for more stages. The offline team may find no supported gap. Only proposals for the current comparison that pass score validation can enter the chain.
4. **Each enabled stage applies to the entire mix.** The finding timestamp selects an audition cue. It does not limit processing to that section. Use the arrows to change order and the checkboxes to bypass stages. Recall and revoke a proposal to remove it. The approved bank lasts for the current pair in this tab.
5. Choose **Render master**. The desk measures the mix and reference independently and processes a copy of the mix. A new approval, bypass, reorder, revocation or pair change invalidates the render. Cancel stops an in-progress render or export.
6. Compare integrated loudness, true peaks and loudness differences. Select findings or phrases and switch between **Dry mix**, **Master** and **Reference** in the master bus. The Master button plays the cue from the complete render, including dynamics history. The correction rack previews individual proposals separately. Check multiple passages before exporting.
7. Choose **Export 24-bit WAV** to download Synapse-Master.wav. The file contains the full processed mix at its decoded sample rate and frame count. Beat lock, cue fades, monitor bands, mono, audition level matching and reference audio are excluded. Both source files remain unchanged.

## Mastering policy

```mleko
mastering {
  stages 6
  headroom 1
  wav permit
}
```

The Blood/WASM compiler bounds the enabled stage count to 1–8 and true-peak headroom to 1–6 whole dB. Set `wav off` for monitoring only. The browser uses the approved EQ, linked compression and mid/side recipes in sequence. The render applies a single downward trim if needed to leave the selected headroom, plus a 0.001 dB rounding margin. It does not boost quiet mixes to match the reference. PCM is rounded to 24 bits without dither and measured again before export.

Carbon's K-weighted stereo meter supplies 400 ms windows at 100 ms intervals. Integrated loudness uses the −70 LUFS absolute gate and a second gate 10 LU below the first mean. A dash indicates insufficient qualifying audio. True peak uses four interpolation phases and includes the final filter tail. These are estimates. Validate critical deliveries with your destination's meter.

The supplied score allows 600 seconds and 128 MB per input. Both decoded tracks and the render use browser memory. Long high-rate files may exceed browser capacity. Local reports use SQLite under `~/.mleko/synapse-mastering` or `SYNAPSE_MASTERING_DIR`. See [Correction](../correction/README.md) for the agent protocol and [Translation](../translation/README.md) for timing fallbacks.

Run `npm run synapse:mastering:test` from the source checkout for signal checks and Chromium verification. Set `CORRECTION_RULES=1` for the offline team.
