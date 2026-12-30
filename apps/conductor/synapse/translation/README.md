# Synapse Translation

Use Node 24 and Chromium. From the extracted kit root run `node synapse/translation/server.mjs`. In a source checkout first run `npm run synapse:build` in `apps/conductor`. Open the private URL printed in the terminal. Keep the token private. The server listens on loopback port 8777 by default. Stop it with Ctrl+C.

## Listen to a finding

1. Open **Compare mix & reference**. Drop your mix on A and the reference on B. Choose **Approve & compare**. Each comparison uses one Laboratory run. The supplied score allows 600 seconds and 128 MB per file. The browser must support the audio codec.
2. Select a connected phrase on either timeline or click a finding in the network. Check the two timestamps and the monitor readout. Beat lock uses the mix clock. The multiplier shows average reference speed across the cue. For example, a 100 BPM reference plays at 1.2× against a 120 BPM mix.
3. Switch between **Mix** and **Reference** during the loop. Both run continuously on the same audio clock. Level match attenuates the louder excerpt using its measured loudness. Turn it off to hear the original level difference.
4. Try **Low** below 160 Hz, **Mid** from 160 Hz to 3 kHz and **High** above 3 kHz. The filters have gradual slopes. Use **Mono** to check what disappears when the channels are averaged. These controls crossfade live. Choose **Full** and turn off Mono to return to stereo.
5. Toggle **Beat lock** to re-cue at original speed or on the mix clock. At original speed the shorter common span loops and the rhythms can diverge. Choose **Stop** to silence the loop or **Unload both** to release both recordings.

## Score defaults

Edit this block inside the supplied Translation.mleko score and rerun the comparison.

```mleko
  translation {
    clock locked
    band full
    monitor stereo
  }
```

The Blood compiler accepts `locked` or `original`, `full`, `low`, `mid` or `high`, and `stereo` or `mono`. Live controls apply to the current comparison. Measurements and reports always use the original recordings.

## Timing and limits

The default score pairs eight-beat phrases and permits reordering. On selection, Carbon prepares only the reference excerpt at 48 kHz. Its pitch-preserving overlap-add renderer follows the beat map between successive anchors. Both decks use 5 ms edge fades. An incomplete or unavailable beat map or a local speed outside 0.25× to 2.25× triggers a labelled original-speed fallback. Beat tracking can be wrong, especially for free timing or half-time rhythms. Stretching can soften transients. Check critical findings at original speed.

## Privacy and checks

No model is required for comparison. Samples and filenames stay in the tab. The local server receives byte counts for approval. Saved reports use plaintext SQLite under `~/.mleko/synapse-translation` or `SYNAPSE_TRANSLATION_DIR`. Sharing the report with agents requires approved access. The default team uses local Ollama. A provider configuration can be supplied with `node synapse/translation/server.mjs agents.json`.

See [Alignment](../alignment/README.md) for phrase pairing and [Reference](../reference/README.md) for metrics and agent citations. From the source checkout run `npm run synapse:translation:test` for signal tests and a Playwright rehearsal.
