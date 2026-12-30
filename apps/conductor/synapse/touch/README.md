# Synapse Touch

Use Chromium and Node 24. From the extracted kit run

```sh
node synapse/touch/server.mjs synapse/correction/rules.mjs
```

In a source checkout run `npm run synapse:build` first from `apps/conductor`. Open the private loopback URL printed in the terminal. Keep the token private. The default port is 8783. Stop with Ctrl+C. Only load trusted local configuration modules.

## Record a pass

1. Open Touch, choose the mix and reference files and approve local comparison. Select a phrase under Local phrase analysis and choose **New stage**. You can also start from a local or team suggestion.
2. Check the three wet curves. At zero wet the corresponding effect is bypassed. Set a nonzero gain to hear EQ frequency moves or a ratio above 1 to hear threshold changes.
3. Press **Record pass**. Wait for REC and move the five Effect Knobs. Each parameter follows its existing automation until touched, then holds your last value. The monitor plays one mix phrase in stereo at reduced gain. It uses the same EQ, linked compressor and width processing as the render path. A/B level matching, band filtering and mono monitoring belong to review.
4. **Finish pass** stops early and holds the last touched values for the remaining phrase. The end of the phrase finishes automatically. A pass with no moves leaves the score unchanged. Closing the dialog or hiding the tab cancels an unfinished pass.
5. Select a take and **Play raw** to hear its timestamped movements. **Restore** loads its original fitted phrase into the editor. **Save raw** downloads JSON with the source phrase, starting targets, fade, event frames, sample rate and fitted .mleko text. Audio is omitted. Takes live in the current tab for the loaded pair. Save before releasing it or reloading. To recover the editable curve from the download, copy the decoded original string into the corresponding phrase editor. Raw JSON reimport is not implemented.
6. Use **Write point** or **Edit phrase.mleko** to adjust the working version. **Ask agents** evaluates it locally. Motion softens interior points toward their neighbours. Balance nudges touched parameters toward measured local correction targets, falling back to the starting targets. Only distinct changes appear. These are deterministic rules. They send no events or audio to a provider.
7. **Try** loads a candidate through the Blood/WASM compiler. **Undo idea** restores the pre-proposal text. **Restore** returns to the selected take. Compare Dry mix, Corrected and Reference for at least 350 ms each per included phrase. Approval locks the edit and enables phrase export. Preview the master before exporting a 24-bit WAV.

## Timing and precision

The recorder timestamps knob callbacks on the browser audio clock. Live control messages reach the worklet on render blocks. Raw replay schedules the saved frames inside each block. Device buffering and UI scheduling can affect the timing you hear. The score samples the held gesture at integer percentages, retaining endpoints and repeatedly adding the point of greatest remaining interpolation error. The supplied policy allows 12 points per lane. Values use up to two decimal places. Fast movements within one percent of a phrase may only be audible in raw replay. The approved render follows the fitted curves.

Each pass snapshots all five physical targets so later changes to the stage cannot alter the restored phrase. Clear a parameter lane to follow its shared stage target again. See [Studio](../studio/README.md) for phrase syntax, signal ranges and the review workflow.
