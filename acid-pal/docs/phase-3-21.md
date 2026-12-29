# Phase 3.21 · Compare passages

Open the standalone Chain HTML in a desktop browser at a low monitoring level.

1. Choose **Open** and load **Mirage.history.json** from the release. Under **Versions**, select **Original** and press **Set A**. Select **Accent** as B.
2. Press **First Change** and **Listen**. Switch between **A** and **B** while the loop plays. On step 10 of bar 81 the A♯2 changes to an accented D3. Stop and press **Next Change** to check bar 82. Pattern 13 recurs ten times through bar 99.
3. **Close** returns to the selection. Pin **Accent** as A and select **Lift** as B. The first changed dial values are at bar 82. The sweep reaches 580 Hz cutoff and 84% resonance at bar 84, with changes to env mod, decay and accent.
4. For a longer loop select the **81 Mirage** section and press **A/B 81–96**. You can also mark individual bars with **In** and **Out** before opening a comparison.

Without the demo file, choose **Jam 01**, select a plan, press **Set A**, select another plan and press **First Change**. To compare against the current song, leave the default A in place. Switch between Versions and Plans to compare a named checkpoint with an agent’s proposal.

## Listening limits

Only bars present in both scores can play. The limit is two minutes including warmup. B follows A’s tempo. Each side retains its own swing and dynamics. No loudness normalization is applied. These are synthesized scores. Clear active takes before comparing. History retains linked recordings. Passage playback cannot approve a proposal. Use **A/B Review** for the separate approval workflow.

## Verification

Run the release Rust suite with all features. In player, run npm run check:parity, npm run test:history and npm run test:history:browser. Browser tests use disposable copies. Mac integration and physical audio-device validation remain deferred.
