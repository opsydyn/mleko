# ACID PAL 3.38 · Dusk and Flare

## Hear the main drop

Drop-Matched.wav plays bars 45–52 twice. Dusk starts at 0:00.00 and Flare at 0:13.52. Listen for the pickup slide into the accented downbeat at 0:06.76 and 0:20.28. Both passes measured −23.10 LUFS.

## Hear the full arc

LongArc-Matched.wav plays two 64-bar arrangements at 142 BPM, using bars 81–84 of The Harmonica as the source. Dusk starts at 0:00.00 and Flare at 1:48.17. The following offsets are relative to each pass.

| Bars | Offset | Musical change |
| --- | --- | --- |
| 1–8 | 0:00.00 | Dusk leaves one attack per bar. Flare states the complete hook. |
| 9–16 | 0:13.52 | First build. Cutoff targets reach 703 Hz and 1,129 Hz respectively. |
| 17–24 | 0:27.04 | Accented downbeats after the first slide. |
| 25–32 | 0:40.56 | Both thin out to the opening gesture. |
| 33–40 | 0:54.08 | The four-bar motif returns twice. |
| 41–48 | 1:07.61 | Main build. Dusk reaches 1,120 Hz and 0.668 resonance. Flare reaches 2,450 Hz and 0.907. |
| 49–56 | 1:21.13 | Main drop with stronger envelope and accent in Flare. |
| 57–64 | 1:34.65 | Original motif notes return under each version's automation. |

The full passes measured −24.10 and −24.11 LUFS. Each comparison uses 48 kHz mono 24-bit studio renders with one constant gain per pass. The highest measured true peak was −1.51 dBTP. The short and long reels were matched separately. Analysis includes per-scene data and audio measurements.

## Review in Effect Knobs

Open Chain-3.33.html and load LongArc.history.json. Both proposals are pending. Inspect the eight scene boundaries with Find Change and Next Change. A/B Review compares the active song to one proposal around bars 41–48 with one bar of context on each side. **Approval applies all 64 bars.** Hear the full reel before deciding. Accepting one makes the other stale. Keep the original bundle to revisit either version.

## Local session

The local scripted jam-demo client drafted and rehearsed both alternatives. No Astra model was invoked. Use a fresh directory on Linux x86-64 for the packaged session.

```sh
python3 Source/acid-pal/tools/astra-session.py JamLab LongArc.history.json --pal Linux-x86_64/acid-pal
```

For a different arc try jam_context with the following request.

```json
{"first":1,"last":4,"direction":{"arc_bars":32,"motif":81,"length":4,"tension":80,"density":40,"aggression":65,"restraint":35}}
```

The arc starts at 1. The inspection covers 1–4. Use the returned focus of 21–24 to rehearse. Check the full span and other scenes before submission. Choose 16–64 bars within the existing song, with motif length at most floor(arc_bars / 8).

To reproduce the demo from Source/acid-pal, build the arrangement CLI and Chain Studio as described in the README. Use Python 3, Node 24, FFmpeg and fresh output directories.

```sh
python3 tools/jam-demo.py demo --long-arc
python3 tools/jam-reel.py demo/LongArc.history.json full --long-arc
python3 tools/jam-reel.py demo/LongArc.history.json drop --drop
```
