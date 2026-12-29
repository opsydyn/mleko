# ACID PAL 3.36 · Following recorded gestures

## Listen

Start with **20.28 seconds** in each WAV. The last two passes use the same musical idea. The final pass adapts it to the recorded gesture. Each pass has a one-bar call, four answer bars and a one-bar exit.

| Start | Follow8 · opening filter | Follow12 · closing filter |
| --- | --- | --- |
| 0:00.00 | Original bars 8–13 | Original bars 12–17 |
| 0:10.14 | Score recommendation · Release | Score recommendation · Echo |
| 0:20.28 | Ordinary Echo | Ordinary Release |
| 0:30.42 | Longer Echo, final D up an octave | Sparser Release, one fewer attack per answer bar |

In bars 7–8 cutoff rose from 462 to 1,797 Hz. Resonance and accent rose with it. With eight attacks already in the call, Echo leaves gaps and lifts the landing in bar 12. In bars 11–12 cutoff dropped from 679 to 125 Hz while resonance rose and accent fell. Release reduces the next four bars from 6, 6, 6, 9 attacks in the ordinary Release to 5, 5, 5, 8.

These are renders of the promoted score with the same automation within each comparison. The recorded movements inform the notes. For an exact continuous replay use the source take. Each 48 kHz mono 24-bit pass uses a constant gain. FFmpeg measured a spread of 0.01 LU within each reel. Follow8 is about −25.1 LUFS and Follow12 about −23.0 LUFS. The loudest true peak is −1.53 dBTP. Individual passes and measurements are under Audio and Analysis.

## Audition in Effect Knobs

Open Chain-3.33.html, choose Open and load Follow8.history.json or Follow12.history.json. Use Play and the first reply for a live launch at a safe boundary. For the written location use A/B Review on the proposal with “take” in its name. Hear both sides and stop. Review logs an audition. All three new proposals await a human decision. Keep the original files to revisit alternatives after accepting one.

## Local Astra 6.3 session

From the extracted folder on Linux x86-64, run the following with a fresh session directory.

```sh
python3 Source/acid-pal/tools/astra-session.py JamLab Conductor.history.json --pal Linux-x86_64/acid-pal
```

Ask the client to inspect jam_history, then use jam_context with `{"first":9,"last":12,"respond_to":8,"performance":true,"memory":true}`. Inspect response.motion and rehearse before submitting. The demo uses the scripted jam-demo MCP client. No Astra model was dispatched. The server reads saved targets, including conductor guidance. It has no microphone or live transport input.

To reproduce from Source/acid-pal, build the release CLI with arrangement and the Chain Studio as in the README. Use Node 24, Python 3, FFmpeg and empty output directories.

```sh
for n in 8 12; do
  python3 tools/jam-demo.py "call$n" --history ../../Conductor.history.json --follow "$n"
  python3 tools/jam-reel.py "call$n/Follow$n.history.json" "reel$n" --follow "$n"
done
```
