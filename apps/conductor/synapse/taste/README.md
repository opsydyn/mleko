# Synapse Taste

Taste learns which sonic changes you tend to prefer across completed, loudness-matched [Blindfold](../blindfold/README.md) tests. You decide what to keep. A second choice lets two local agents consult the profile for the current tab. One recommends a rendered proposal. The other can suggest a reversible edit to a recorded performance.

## Open the standalone desk

Use Node 24 and Chromium. From the extracted kit folder run

```sh
node synapse/taste/server.mjs synapse/correction/rules.mjs
```

Follow the private loopback link printed in the terminal and choose **Open Taste**. The default port is 8789. Keep the link private. The included rules work locally with no model account. Only load trusted agent modules. Press Ctrl+C to stop the server.

In a repository checkout work in `apps/conductor`. Run `npm run setup` if needed, then `npm run synapse:build` and `npm run synapse:taste`. To rebuild the checked-in WASM, put Blood 0.0.19 and LLVM 19 on PATH and run `npm run synapse:engine` before building.

## Listen and teach

1. Start at low volume. Choose the mix and reference and select **Approve & compare**. The kit includes `examples/Taste-Mix.wav` and `Taste-Reference.wav` with short diagnostic pulses.
2. In **Session / Full track**, import `Taste-A.mleko`, choose **Save copy**, and repeat for B and C. Select those three takes in order, then **Suggest lanes** and **Render & judge**. Use recordings from the corresponding mix for your own audio.
3. For a master comparison, play the C performance, stop, choose **Approve for master** and **Render master**. C changes stereo width throughout. You can also use two proposals, the original mix or a pinned master.
4. In Blindfold choose two versions, a shared passage and **Start blind test**. Listen on the A, B and X pads. Mark your preferred A or B before answering which one matches X. You may leave the preference neutral. Labels change every trial.
5. After the full test, check the Taste section. If there is enough evidence, choose **Save this test locally** or **Skip**. Closing without saving discards the result. No imported reports, unfinished tests or agent rankings can train the profile.
6. Listen on different passages. The default needs three distinct saved passages with consistent changes in the same attribute. It is fine to have no strong preference. Avoid repeating tests just to clear the thresholds.
7. Open **Review evidence** to see saved totals and expiry dates. **Forget** removes one test. **Forget all** asks for confirmation before clearing all evidence for this origin.
8. When the profile has enough evidence choose **Use with local agents**. **Review pick** highlights a suggested proposal in Judgement. Use the existing render controls to audition it. Revoke any approved stage before editing. In Session, **Ask agents** can add a **Try Taste** option to audition and edit. **Undo** restores the earlier take. A fresh audition and human approval are required before mastering an edit.

**Stop using Taste** withdraws access immediately and removes the outstanding suggestion and recommendation. An edit you already chose remains yours. New tabs start with access off. Changing the evidence or relevant score limits switches access off again.

## Set the limits

Edit the [Taste score](Taste.mleko) and apply it. The Taste dialect extends Blindfold with this block immediately after `blindfold`.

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
```

| Setting | Range | Effect |
| --- | --- | --- |
| retain | 1–90 days | Expiry from the save time. An earlier expiry is never extended. |
| minimum | 2–20 tests | Required qualifying passages for each attribute |
| confidence | 90–99 | Per-test confidence threshold in percent for both identification and preference |
| agreement | 60–100 | Minimum percentage of passages pointing the same way |
| influence | 0–20 | Maximum points added to or subtracted from reference fit for the separate recommendation, and maximum percentage used in Session edits. Zero disables both. |

For private listening, change `consent explicit` to `consent off`. Taste then skips profile reads, saving and advice. **Manage data** still lets you erase an existing profile. Returning to explicit consent never grants access by itself.

Blood requires integer values, local storage and human approval. The score cannot grant consent. Blindfold controls the number of trials and listening time. Its Laboratory budget applies to each test, including a test you skip or cancel. Saving a result and consulting local evidence use no additional runs.

## How the profile works

- Blood/WASM checks the exact one-sided binomial probability of identifying X by chance. It must clear both confidence settings. Blood separately checks an exact two-sided binomial probability for preference among non-neutral votes. All trials count for identification. The preference check includes votes even on incorrect identifications.
- With twelve trials at 95%, at least ten correct identifications are required. With twelve non-neutral votes, at least ten must prefer the same source. Six unanimous votes and six neutral responses also clear the preference threshold. Very short tests may never qualify.
- The browser compares the actual level-matched samples. It measures high-to-low energy around 1 kHz, stereo crest factor and side-to-mid balance. Small differences below 0.25 dB, 0.2 dB and 0.012 radians respectively contribute no vote. A preference for the first source reverses the measured direction. The names of agents have no weight.
- Each eligible passage casts one directional vote per changed attribute. Blood applies the minimum and majority agreement gates, then multiplies the influence cap by the signed vote difference divided by the vote count. Three wider votes and one narrower vote give +5 at a cap of 10. Uncertain dimensions have zero influence.
- The local render advisor compares actual Judgement excerpts against the same dry frames. It averages signed adjustments over active attributes and audible duration, counting overlapping samples once. The advisory score may exceed 100. The original reference ranking and report are untouched. Equally affected proposals receive no personal pick.
- The local Session agent nudges existing low or high EQ gain moves, compression ratios and width moves towards the indicated direction. The weight applies to the distance to neutral or the permitted control limit. Timing, flat moves and starting values stay intact. No applicable move means no Taste suggestion.

The probabilities describe one planned test. They assume independent responses, which repeated listening can weaken. They do not measure certainty about your future tastes. Changes can occur together, so a vote cannot establish which one caused a preference. This is a personal listening aid.

## Privacy and storage

Saved evidence is held in this browser's IndexedDB for the current loopback origin. Use the same browser profile and port to return to it. The profile is shared across tabs on that origin. Use separate browser profiles for different listeners. The browser stores the SHA-256 fingerprint of the original passage, timestamps, trial counts, confidence setting, identification and preference totals and three direction signs. One exact dry passage can be saved once. Different boundaries or encodings can yield different fingerprints. There is a limit of 256 records.

No audio, source names, paths or individual answers enter the profile. The learning path sends no evidence or profile to the server or remote agents. Browser storage is local and readable by someone with access to that browser profile. Expired evidence is excluded on use and removed while the desk is open or next accesses storage. A stricter confidence policy can temporarily withhold older tests.

The Session take archive is separate. It defaults to `~/.mleko/synapse-session` and can be isolated by setting `SYNAPSE_TASTE_DIR`. Forgetting Taste does not delete your takes or previously downloaded files.

## Verify

In the checkout run `npm run synapse:taste:test` after building. In the extracted kit run `node --test --test-isolation=none tests/*.test.mjs` and optionally `python3 -B tests/synapse-taste.py` with Playwright and Chromium on PATH. The integration test uses an isolated browser profile, muted playback, six trials per test and scripted responses. It verifies the feedback path without measuring a human listener.
