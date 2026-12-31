# Synapse Discern

Discern asks a narrower question than a comparison of two finished masters. On this passage, do you prefer the original or the same audio with one adjustment? EQ, compression and stereo width each have their own randomised A/B/X test. If a treble boost also changes the measured crest factor or stereo image, it can still teach only an EQ preference.

## Start the standalone desk

Use Node 24 and desktop Chromium. From the extracted kit run

```sh
node synapse/discern/server.mjs synapse/correction/rules.mjs
```

Open the private loopback link printed in the terminal and choose **Open Discern**. The link grants access to the local desk, so keep it private. The supplied agents work locally without a provider account. The default port is 8791. Stop the server with Ctrl+C.

In a checkout, start in `apps/conductor`. Use `npm run setup` once, then `npm run synapse:build` and `npm run synapse:discern`. To rebuild the supplied WASM, put Blood 0.0.19 and LLVM 19 on PATH and run `npm run synapse:engine` before the UI build. Conductor remains a separate project in the Mleko worktree.

## Run a listening session

1. Start with the monitor volume low. Load your mix and a reference, then choose **Approve & compare**. The reference helps align passages. Both sides of each isolated test come from the original mix. You can start without creating a take, master or agent proposal.
2. Choose a passage in **Listening profile**. Review its genre and musical section before testing. Use the selectors to correct a label. A question mark means the automatic assignment needs review. Without a reliable pair you can listen, but the result cannot enter your profile.
3. Press **EQ**, **Dynamics** or **Stereo width** and **Start blind test**. Choose a passage with bass and treble for EQ, peaks for dynamics and a stereo image for width. If a change is too small to test after matching, choose a different passage. Valid tests spend one Laboratory run, even if stopped early.
4. Press A, B and X on the keyboard or use the pads. You can switch as often as you like. Choose a preference, or leave **No preference** selected. Identify which version matches X to submit the trial. A and B are reassigned independently of X on every trial. Only the final screen reveals identities, listening levels and votes.
5. Review the result and select **Save this test locally** only if you want it to teach Discern. **Skip**, closing the result, or ending a test early discards the unsaved answers. The separate **Listening report** download contains individual answers. Keep it private.
6. Test a different processor on the same passage or move on to another passage. One exact dry excerpt can contribute at most one saved vote per processor. Relabelling it, renaming the file or changing the test amount cannot manufacture another vote. Never keep retesting until a result passes.
7. After enough distinct passages agree in one genre and section, select **Use with local agents**. In **Session**, open a take and choose **Ask agents**. **Try Discern** appears when there is a relevant edit. Preview it and use **Undo** to go back. A rendered batch can also receive an advisory pick. The whole-track reference fit and all approval decisions remain independent.
8. **Stop using Discern** revokes access. Changing context, evidence or relevant score settings withdraws permission as well. Choose **Review evidence** to forget one test or erase all Discern evidence. Already accepted edits remain editable.

The kit's `examples` folder contains a diagnostic mix, reference and Session score. The pulsed signals test timing and spectral contrast and have no ground-truth genre. To reproduce the layout in the verification screenshots, label all three passages Trance / Breakdown and import `Discern-Take.mleko` into Session. The example take has all three controls active. For real preferences, use your own material and listening choices.

## Score settings

The complete [Discern.mleko](Discern.mleko) extends [Context](../context/README.md). In **Edit score**, change the settings and apply the score before the next test. The following excerpts occur in this order.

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

taste {
  consent explicit
  storage local
  retain 30 days
  minimum 3 tests
  confidence 95
  agreement 75
  influence 10
  approval human
}

context {
  genre audio
  section audio
  certainty 65
  scope exact
  metadata off
}

discern {
  eq 3
  ratio 3
  width 20
  attribution isolated
}
```

The Discern settings are whole numbers. The earlier `correction` block also caps each value. Blood checks both limits in the editor and on the local server. The starting Laboratory allowance is 16 runs, enough for comparison and three tests on each of three passages. Comparison and Judgement share that allowance.

| Processor | Native range | Shipped setting | What Blood changes before level matching |
| --- | --- | --- | --- |
| EQ | 1–6 dB | +3 dB | First-order high shelf at 1 kHz with separate channel state |
| Dynamics | 2–4 to 1 | 3 to 1 | Linked downward compression, with a shared gain envelope and a threshold derived from the passage |
| Stereo width | 1–50% | +20% | Side gain while preserving the mid signal |

## What qualifies

- Each passage uses 400 ms to 8 seconds on the mix sample clock. Splits stay within the analysed passage. The original buffers never change. Blindfold applies 3 ms edge tapers, attenuation-only matching to within 0.10 LU and peak headroom checks before the test starts.
- The host measures the two final monitor copies. Blood accepts an EQ test only if the high-to-low energy ratio increases by at least 0.25 dB. Compression must reduce crest factor by at least 0.2 dB. The angle of side versus mid energy amplitudes must increase by at least 0.012 radians for width. These are quality checks on the stimulus. They do not determine what a human can hear.
- Blood checks identification above chance and consistency of preference separately. With the shipped policy, a listener needs at least 10 correct identifications out of 12 and, if all 12 trials have a preference, at least 10 votes for one version. Neutral choices are excluded from the two-sided preference test. Confidence applies to each individual test. Repetition and many simultaneous comparisons can inflate the chance of a spurious finding.
- Each control needs three qualifying passages and 75% agreement by default. The 10% influence cap applies independently and disagreement reduces it. Exact genre, section, processor amount, trial count and fade must match. A stricter listening minimum or confidence rule can hold back earlier tests. Restoring settings can restore eligibility, but agent permission must be granted again.
- Only an isolated comparison made by this desk can be saved. Render comparisons stay available for listening. Discern never imports the earlier Taste and Context profiles. The original, a proposal and a master can differ in many ways.

## Boundaries and local data

A test identifies a preference between two versions at one setting. It cannot tell you the best frequency, ratio, threshold or width. A single processor can alter several perceptual qualities. A preference for the original over a boost gives no evidence for a cut.

Local proposals can adjust existing positive high-band EQ moves at 2 kHz and above, compression ratios and widening within the tested ranges. They respect the chosen sections and leave flat controls, opposite settings and unqualified controls alone. Session EQ is a bell, so audition its effect against the shelf you tested. Control values are restored at section boundaries, while filters and compressor tails may carry over. Render picks use the measured changes of matching samples, with no reward for an untested opposite. Human review is always required.

The automatic genre suggestions cover trance, techno and metal. Context also supports 14 selectable genres and nine musical sections. The inference scores are heuristics. Metadata stays off. You can choose manual labels or lock a label in the score.

Evidence stays in a separate browser database on this origin. It contains a processor-scoped fingerprint of the dry samples, the processor and amount, timing, labels and scores, totals, direction and expiry. Audio, filenames and individual ballots are excluded. The default retention is 30 days, enforced on access, with a capacity of 256 saved tests. Use the same browser profile and port to return. Set `consent off` for private listening without reading or adding evidence. **Manage data** still allows erasure. The server receives the score and run authorisation. The local archive for takes and knowledge defaults to `~/.mleko/synapse-discern` and can be changed with `SYNAPSE_DISCERN_DIR`.

## Verification

Run `npm run synapse:discern:test` after building in the checkout. In the kit run `node --test --test-isolation=none tests/*.test.mjs`. The optional `python3 -B tests/synapse-discern.py` check uses Playwright and Chromium on PATH. It creates a temporary profile, exercises the shipped 12-trial policy using real Web Audio timing, and captures desktop and mobile views. Its scripted choices use the programme's random draw solely in the test harness. Playback is muted. The screenshots illustrate simulated preferences and do not measure listening quality.
