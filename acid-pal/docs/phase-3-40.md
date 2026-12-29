# ACID PAL 3.40 · Merge scenes in Effect Knobs

Open **Chain-3.40.html** in a desktop browser. Choose **Open**, select **Sources.history.json**, then choose **Merge Scenes** in History. The panel appears when the current song has at least two pending arrangements. The example contains Dusk, Flare and Ember. All three are undecided.

## Rebuild Nightfall

| Source row | Select these ranges |
| --- | --- |
| Dusk | 1–8, 9–16, 17–24, 25–32 |
| Flare | 33–40, 41–48, 49–56 |
| Ember | 57–64 |

Green marks selected scenes. Tap a selected range to remove it, or tap its counterpart in another row to replace it. Gaps retain the current score. Choose **41–48** in the amber **Review Focus** row.

1. Under **Hear Joins**, play **32 → 33**. B starts on the draft. A switches to the current score. Let B play through the downbeat. When **Stop ✓** appears, stop.
2. Repeat for **56 → 57** and **64 → 65**. The final join goes back to untouched music. Changing a selection clears the checks. Continuous runs from one source require no intermediate checks. Song wrap is validated in Rust but has no separate audition button.
3. Choose **Stage Merge**. This creates a pending plan. Use **Listen** to hear the full focus on A and B, then stop. **Accept** applies the whole selection in one revision. **Undo** restores the previous score. **Later** keeps the plan pending.
4. Use **Save History** to preserve the staged plan, decisions and sources. A draft is temporary. **Cancel** discards it without changing history.

The supplied Nightfall.wav is the 64-bar Phase 3.39 reference. The selection above reproduces its source score byte for byte. The browser test uses muted Chromium on a disposable history. It cannot establish physical output quality or device xrun performance.

## Build and verify

From Source/acid-pal build the Rust CLI with cargo build --release --locked --features arrangement. From player install the project dependencies, then run the following with Node 24, the Rust wasm32-unknown-unknown target and the project's Playwright setup.

```sh
npm run chain
node --test scene-merge-test.mjs history-test.mjs chain-test.mjs
ACID_PAL_DESK=../../../Sources.history.json python3 check_song_history.py
```
