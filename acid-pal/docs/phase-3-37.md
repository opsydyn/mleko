# ACID PAL 3.37 · Musical memory across exchanges

## Listen to the endings

Endings-Matched.wav compares bars 93–96 of The Harmonica. Both answers share the same timing, attacks, gate lengths, accents, slides and automation. The pitches differ at the end of bars 94 and 96.

| Start | Answer | Listen for |
| --- | --- | --- |
| 0:00.00 | Fresh | The last call ends on A–F. Echo repeats A–F twice. |
| 0:06.76 | Recall | The earlier C–D returns, with the last D an octave higher. |

The two 24-bit mono 48 kHz passes measured −22.99 and −23.00 LUFS after a constant gain adjustment. Maximum true peak was −1.65 dBTP.

## Hear the full exchange

Exchange-Matched.wav plays bars 81–96 three times. The first twelve bars of each pass share the same score. Echo introduces C–D, Build turns the pair around and adds pickups, then Release removes six attacks. At bar 89 a second identical Build was excluded. The last four bars compare three endings.

| Pass starts | Ending starts | Last four bars |
| --- | --- | --- |
| 0:00.00 | 0:20.28 | Existing line |
| 0:27.04 | 0:47.32 | Fresh |
| 0:54.08 | 1:14.37 | Recall |

All three passes measured −23.5 LUFS. See Analysis for decisions and measurements. The original in this reel includes the first three simulated decisions on a new copy of AP-001. The scripted local MCP client chose Echo first and followed the recommendations thereafter. No Astra model was dispatched. No producer history was edited.

## Try the studio

Open Chain-3.33.html and load Exchange.history.json. The two pending proposals are Echo-92 (Fresh) and Echo-jam-92 (Recall). Use A/B Review to compare either to the active score. Both sides must play before approval. The first live reply launches Recall at a safe bar boundary. A live launch can land elsewhere in the song. Keep an untouched copy for repeat comparisons.

To prepare a Linux x86-64 session from the extracted package, run the following in a fresh directory containing the package files.

```sh
python3 Source/acid-pal/tools/astra-session.py JamLab Exchange.history.json --pal Linux-x86_64/acid-pal
```

Ask for jam_context with `{"first":93,"last":96,"respond_to":92,"memory":true}` and inspect response.exchange. Omit memory to compare the call alone. After a real approval, use the returned history and advance the call to 96 and destination to 97–100. Memory follows up to four adjacent approved note-only phrases. A manual edit or a gap starts a new exchange. A restore follows its selected branch.

## Reproduce

From Source/acid-pal build the release CLI with arrangement and the Chain Studio as described in the README. Use Node 24, Python 3 and FFmpeg with new output folders.

```sh
python3 tools/jam-demo.py demo --exchange
python3 tools/jam-reel.py demo/Exchange.history.json reel --exchange
python3 tools/jam-reel.py demo/Exchange.history.json endings --endings
```
