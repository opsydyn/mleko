# ACID PAL 3.39 · Nightfall

## Hear the ending

Return-Matched.wav compares bars 55–64. Flare starts at 0:00.00. Nightfall starts at 0:16.90. Both lead in with two bars of Flare. Listen for Ember's different note pattern on bars 59 and 63, about 6.76 and 13.52 seconds into each pass. The takes measured −23.49 and −23.51 LUFS.

## Follow the arrangement

Nightfall.wav is a continuous 64-bar render from The Harmonica at 142 BPM. It measured −24.10 LUFS with a true peak of −1.54 dBTP. Both files are 48 kHz mono 24-bit PCM with constant gain per pass.

| Time | Bars | Source | What to listen for |
| --- | --- | --- | --- |
| 0:00.00 | 1–32 | Dusk | Sparse opening, first build and drop, then the breakdown at bar 25 |
| 0:54.08 | 33–56 | Flare | Hook returns, the filter opens to 2,450 Hz and the pickup slides into bar 49 |
| 1:34.65 | 57–64 | Ember | The closing phrase uses the motif from 85–88 with a softer filter setting |

All selected notes and written automation match the chosen sources. Bars 65–192 remain as written in the current song. The original studio project is untouched. The local scripted jam-demo client added Ember and Nightfall to a copy of the Dusk and Flare history. No Astra model was dispatched.

## Review and undo

Use the included **Chain-3.39.html**. Older builds cannot read merged histories. Choose Open, load Merge.history.json and inspect Nightfall. The journal shows each scene's source. Use Find Change and Next Change to navigate all eight scenes. All four proposals are pending.

A/B Review compares the active score with Nightfall around bars 41–48, including one neighbouring bar on each side. The ending comparison WAV above is separate. **Approval applies all eight scenes** and makes the other three proposals stale. Undo restores the original score. Keep a fresh copy of the download to reopen the original pending decisions.

## Prepare an Astra session

From the extracted folder on Linux x86-64, use a new session directory.

```sh
python3 Source/acid-pal/tools/astra-session.py JamLab Merge.history.json --pal Linux-x86_64/acid-pal
```

Read jam_history and select 2–8 whole scenes from at least two pending arrangements on the current version. Supply their exact proposal IDs and starting bars as an ordered splice list. Leave gaps for unmodified music. Use one complete selected scene for the review focus. See Analysis/Merge.json for the exact example request plan and rehearsal. Always use fresh head and tip values and a new operation ID for a new idea.

The rehearsal reports nine distinct boundaries for this example, including the song wrap and the exit into bar 65. Dial arrays describe written targets at the adjacent downbeats. Full-score validation checks legal ties, slides and build landings. Listen for the effect of the automation changes before approving.

## Reproduce

From Source/acid-pal build the release CLI with arrangement, then run npm run chain from player. With Python 3, Node 24 and FFmpeg available, use fresh folders from Source/acid-pal.

```sh
python3 tools/jam-demo.py demo --splice --history ../../LongArc.history.json
python3 tools/jam-reel.py demo/Merge.history.json full --merge
python3 tools/jam-reel.py demo/Merge.history.json short --return
```

The full render is called Merge-Matched.wav in the build output.
