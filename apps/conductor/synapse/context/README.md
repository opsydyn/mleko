# Synapse Context

Context lets you teach the local Synapse agents different preferences for different music. A wider stereo image in a trance breakdown and a narrower one in a techno drop can coexist. The desk shows the evidence for the selected genre and section. Only an exact match can guide a suggestion.

## Start the standalone desk

Use Node 24 and Chromium. From the extracted kit run

```sh
node synapse/context/server.mjs synapse/correction/rules.mjs
```

Open the private loopback link printed in the terminal and choose **Open Context**. Keep that link private. The default port is 8790. The included rules work locally without a model account. Only load trusted agent modules. Stop the server with Ctrl+C.

In a checkout, work in `apps/conductor`. Run `npm run setup` if needed, then `npm run synapse:build` and `npm run synapse:context`. The kit includes the compiled engine. To rebuild it in the checkout, put Blood 0.0.19 and LLVM 19 on PATH and run `npm run synapse:engine` before building.

## Try a listening session

1. Start at low volume. Choose `examples/Context-Mix.wav` and `Context-Reference.wav`, then **Approve & compare**. These short diagnostic pulses exercise the controls. They have no ground-truth genre.
2. Select a numbered passage in **Listening profile**. Its miniature envelope shows relative energy across that passage. Review **Genre** and **Musical section**. A question mark flags an uncertain assignment. Choose labels to correct it, or listen without saving. **Use genre across mix** copies an explicitly selected genre to every passage. **Reset passage** removes the current overrides.
3. In **Session / Full track** import `Context-A.mleko` and **Save copy**. Repeat for B and C. Select those three takes, then **Suggest lanes** and **Render & judge**. For a master, play take C, stop, **Approve for master** and **Render master**. With your own mix, use takes recorded for that mix.
4. In **Blindfold**, choose two versions and a shared passage. The test context is shown by the passage selector. Listen with A, B and X. Mark an optional preference before identifying X on each trial. The labels change every trial. Choose **Save this test locally** only after checking the revealed genre, section and measured change. **Skip** or closing without saving discards the evidence.
5. Repeat on distinct passages in the same context. Review the votes with **Review evidence**. The default score needs three qualifying passages per attribute in that exact pair. A passage can count only once, even with a different label or candidate. Never repeat tests just to reach significance.
6. Select the context and choose **Use with local agents**. The illuminated passage markers show where that context applies. **Review pick** selects a Judgement proposal and a matching cue when available. Revoke an approved stage before editing. **Ask agents** can offer a reversible **Try Context** take. **Undo** restores the earlier performance. Review and explicitly approve any edit before mastering.
7. **Stop using Context** revokes access and removes pending advice. Changing the selected passage, its labels or the evidence also withdraws permission. Re-enable only where you want recommendations. Changes you have already chosen remain editable.

The three example passages can demonstrate either one profile or competing contexts. To reproduce the scripted check with two matching passages, set `minimum 2 tests` under Taste. Assign passages one and three to Trance / Breakdown and passage two to Techno / Drop. Choose your own answers. A result may legitimately remain inconclusive.

## Score policy

The [Context score](Context.mleko) extends [Taste](../taste/README.md) after its policy block. Edit it in the score editor and apply changes before comparing. Recompare after switching to audio analysis if the earlier comparison skipped it.

```mleko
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
```

- **Genre and section** each accept `audio`, `manual` or a fixed label. Audio suggests a label for each passage and permits corrections. Manual waits for your selection. A fixed label applies to the entire mix and locks that selector. Only use a fixed section when it describes all the material. Manual overrides last for this comparison. Saving evidence preserves its original labels.
- **Genre labels** are `trance`, `techno`, `metal`, `house`, `ambient`, `acoustic`, `jazz`, `rock`, `pop`, `classical`, `hiphop`, `drumandbass`, `electronic` and `other`. Prism automatically estimates the first three from the mix signal. Other genres require a listener or score label.
- **Section labels** are `intro`, `buildup`, `drop`, `breakdown`, `verse`, `chorus`, `bridge`, `outro` and `cue`. Automatic roles use the first six. Quiet or unpaired passages can remain unlabelled.
- **Certainty** is a whole number from 50 to 100. Both the original saved labels and the current labels must meet it. A listener or fixed label carries 100 to indicate an explicit assignment. Automatic estimates stop at 99. Use 100 to exclude all inferred labels. Context requires `scope exact` and `metadata off`. It has no global, genre-only or section-only fallback.
- **Consent** defaults to explicit per-test saving followed by separate agent permission in the current tab. `consent off` skips learning, storage reads and advice. Erasure remains available through **Manage data**. `influence 0` permits deliberate evidence collection with suggestions disabled.

## Interpreting the numbers

Prism in Blood/WASM uses acoustic features including rhythmic regularity, band energy, sustain and stereo spread. The genre score includes the neutral share. Section strength uses dry-mix structure markers or conservative role estimates, bounded by beat-grid quality. The reference helps find aligned windows. It supplies no genre labels. These heuristic scores are not calibrated probabilities.

Taste's confidence is a separate statistical gate. Blood checks the exact one-sided chance probability for identifying X and the two-sided probability for the expressed preference. Neutral votes are excluded from the latter. With the default 12 trials and 95% threshold, at least ten identifications and, if all trials have a preference, ten votes for one source are required. Repeated listening can weaken the independence assumption. The result cannot establish which of several simultaneous sonic changes caused a preference.

Blood gates each saved observation by both labels before it contributes a vote. A single qualifying passage can supply one direction each for tone, crest factor and stereo width. The minimum, agreement and influence settings apply independently to each attribute. With three wider votes and one narrower vote, the default 75% agreement gate passes and the 10-point cap yields a five-point weight.

The render advisor uses only matching frames of the actual candidate audio for its adjustment. The underlying whole-track reference fit, ranking and report stay unchanged. The Session agent respects the correction limits, nudges active controls and restores held values at the first excluded sample. Filter and compressor tails can cross a boundary. The final mastering trim remains a whole-program operation.

## Local data and verification

Context stores genre, section, two label scores, a fingerprint of the exact dry passage, timestamps, trial and preference totals and the three directions. It does not store audio, filenames, metadata or individual ballots. Context has its own IndexedDB database, separate from the general Taste profile. It never imports unlabelled Taste history. The learning data stays in the browser. The local server still receives the applied score and authorises Blindfold runs.

Use the same browser profile and port to return to saved evidence. Tabs on the same origin share evidence. **Forget** removes one test. **Forget all** asks for confirmation and clears all Context entries. Entries expire on use or the next visit, and tightening retention never extends an existing deadline. The 256-entry cap rejects further additions until space is available. Session recordings remain separate. Set `SYNAPSE_CONTEXT_DIR` to isolate the take archive from the default `~/.mleko/synapse-session`.

In the checkout run `npm run synapse:context:test` after building. In the kit run `node --test --test-isolation=none tests/*.test.mjs` and optionally `python3 -B tests/synapse-context.py` with Playwright and Chromium on PATH. The browser check uses muted playback, six trials per test, two passages per attribute and scripted responses. Screenshots from it show simulated preferences.
