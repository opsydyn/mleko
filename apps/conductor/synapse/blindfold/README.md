# Synapse Blindfold

Can you hear the change, and which version do you prefer? Blindfold asks these separately. It plays two real renders of the same passage at matched loudness. A and B are the two versions. X is an exact repeat of one of them. Every trial uses fresh labels.

## Open the standalone desk

Use Node 24 and Chromium. From the extracted kit directory run

```sh
node synapse/blindfold/server.mjs synapse/correction/rules.mjs
```

Visit the private loopback link printed in the terminal and choose **Open Blindfold**. The default port is 8788. Keep the link private. The supplied agent rules run locally. Only load trusted agent modules. Stop the server with Ctrl+C.

The default take archive is shared with Synapse Session at `~/.mleko/synapse-session`. To use an empty archive, set `SYNAPSE_BLINDFOLD_DIR` to a fresh directory before starting the server. The kit needs no account or external model.

In a checkout, work in `apps/conductor`. Run `npm run setup` if needed, then `npm run synapse:build` and `npm run synapse:blindfold`. A compiled engine is included. To rebuild it, put Blood 0.0.19 and LLVM 19 on PATH and run `npm run synapse:engine` before building the desk.

## Try a comparison

Start at low volume. The two WAV files in the kit contain diagnostic pulses. Keep the same output device, volume and listening position throughout a test.

1. Open the comparison desk. Load `examples/Blindfold-Mix.wav` and `examples/Blindfold-Reference.wav`, then choose **Approve & compare**. The reference supports alignment and Judgement scoring. All blind sources come from the mix.
2. In **Session / Full track**, import `Blindfold-A.mleko` and choose **Save copy**. Repeat with B and C. Select the three example takes in order, then choose **Suggest lanes** and **Render & judge**. For your own mix use takes recorded against that mix.
3. Select **Original mix** and **Editor · Current lanes** in **Blindfold**. Choose a shared passage and **Start blind test**. You can also pick two different proposals.
4. Press the **A**, **B** and **X** pads or the corresponding keys. Switch as often as you like. Each bar fills only during listening. Pause or hide the tab to stop playback. The next pad restarts the passage.
5. Optionally mark which of A and B you prefer. Choose **X is A** or **X is B** to submit the trial. Preference resets each time. **End test** or Escape discards the whole test without revealing answers.
6. After all trials, inspect the identities, level trims, preferences and results. Expand **Reveal each trial** for individual assignments. Use **Listening report** to save the local JSON before closing. The report numbers the sources 1 and 2 on screen and uses indices 0 and 1 in JSON.

To include a master, play the session for review, stop, then choose **Approve for master** and **Render master**. Compare **Rendered master** against the mix or a proposal. For two masters choose **Pin master**, revoke the stage, edit or load a different take, review and render it, then compare **Pinned master** with **Rendered master**. One pin holds only the chosen passage in this tab. Release it when done. Changing the input or relevant score settings clears the pin.

## Set the listening rules

Edit the [Blindfold score](Blindfold.mleko) in the score editor and apply it before starting. This required block follows `judgement` in the Blindfold dialect. Existing Judgement scores run in their own desk unchanged.

```mleko
blindfold {
  trials 12
  listen 500 ms
  fade 12 ms
  confidence 95
  match loudness
  reveal complete
  approval human
}
```

| Setting | Accepted values | Meaning |
| --- | --- | --- |
| trials | 4–32 | Fixed number of answers before reveal |
| listen | 250–5000 ms | Minimum cumulative playback for each label in each trial |
| fade | 5–50 ms | Time down and back up on every switch |
| confidence | 90–99 | Percent used to set the one-sided test threshold |

Blood requires whole numbers, the indicated time units, loudness matching, complete reveal and human approval. It rejects invalid scores. The team must be idle and the score must permit comparison, Taffeta and experiments. Starting a validated test spends one shared Laboratory run even if you later cancel. Comparison and Judgement each use one run too. The default allowance is eight.

## How the test works

- The desk takes the same sample frames from both inputs, between 400 ms and eight seconds. Proposal choices use the actual audio from [Judgement](../judgement/README.md). No model estimates or ranking enter the trial.
- Carbon measures gated, K-weighted integrated loudness and estimated true peak on copies with 3 ms loop tapers. Blood/WASM sets a shared target no louder than the quieter source or −18 LUFS and reserves at least 3 dB of peak headroom. It attenuates the copies in bounded blocks, using the same gain on both channels. The desk measures them again and requires agreement within 0.10 LU. It declines silent, very quiet, invalid, gain-only or indistinguishable copies. Try another passage if matching fails.
- Web Crypto supplies a new random word for each trial. Blood independently assigns A/B order and X. Repeated labels can occur. Web Audio advances both loops together and applies the same dip, 3 ms mute and recovery on every switch, including when the same source plays again. Pause and switching time do not fill the bars.
- Blood computes the exact one-sided binomial probability of at least this many correct guesses at 50% chance. With the defaults, 10 correct out of 12 clears the 5% threshold, with p approximately 0.0193. Nine does not. A short test may have too few trials to reach its threshold even with perfect responses. The desk warns before starting.
- This is one planned test of a single passage. Repeating tests until a result clears the threshold increases the risk of a false positive. An inconclusive result does not establish equivalence. Identification alone says nothing about which source sounds better.
- The listening test sends the local server the score, revision, confirmation and trial count. Audio, label assignments and responses stay in the browser. Closing clears the results. The test never changes, approves or exports a master. The blind is for normal listening and can be bypassed by inspecting browser internals.

## Verify

In a checkout, run `npm run synapse:blindfold:test` after the build. In the kit use `node --test --test-isolation=none tests/*.test.mjs` and optionally `python3 -B tests/synapse-blindfold.py`. The browser test needs Playwright and Chromium on PATH. It exercises the controls with scripted answers and muted output. It cannot establish audibility or preference on a physical listening system.
