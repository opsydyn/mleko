# Phase 3.29 · Direct an evolving jam

## Listen

Directions-Matched.wav contains three consecutive 16-bar passes at 142 BPM. Each starts at the same musical position and has a constant gain adjustment. Use a low monitoring level. Listen for the pickup into bar 9, about 13.52 seconds into each pass.

| Start | Pass | What changes | LUFS |
| --- | --- | --- | --- |
| 0:00.00 | Original | Editable promotion from Recorded Jam | −23.08 |
| 0:27.04 | Hush | Four sparse opening bars, a softer drop and a pause in the full motif at bars 13–14 | −23.08 |
| 0:54.08 | Surge | Full motif from bar 3, brighter build and stronger accents through the drop | −23.10 |

Both proposals use bars 14–15 of the same promoted recording as their source. A deterministic local client supplied the briefs. Neither proposal has a producer decision. The recording's continuous knob movements are available separately in Recorded-Jam.take.json.

| Brief | Tension | Density | Aggression | Restraint | Attacks | Build end cutoff |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Hush | 30 | 15 | 20 | 85 | 81 | 712 Hz |
| Surge | 90 | 90 | 90 | 10 | 107 | 2382 Hz |

Open Chain-3.26.html locally and load Directions.history.json with **Open**. The unchanged Effect Knobs player shows Surge first. Use **First Scene** and **Next Scene** to inspect the five scenes. **A/B Review** focuses on bars 5–8 with surrounding context. Accepting a proposal applies its full 1–16 arrangement and makes the sibling stale. Keep the download if you want to explore both branches independently.

## Give Astra a brief

From the extracted package root on Linux x86-64, run the session helper with a fresh folder.

```sh
python3 Source/acid-pal/tools/astra-session.py JamLab Recorded-Jam.history.json --pal Linux-x86_64/acid-pal
```

This configures a local jam server and skill. The helper prints a launch command. Model availability depends on your client.

> Give the hook at bars 14–15 a 16-bar arc starting at bar 1. Build tension without making the accents harsh. Let the drop land at bar 9. Rehearse a restrained alternative and a denser one. Leave both pending.

The four controls are MCP arguments. They produce an editable arrangement proposal outside the audio thread. The player retains its existing listening and approval controls. For a direct call to jam_context, use a brief like this.

```json
{"first":5,"last":8,"direction":{"tension":75,"density":60,"aggression":40,"restraint":35,"motif":14,"length":2}}
```

- Tension sets the filter and resonance targets on the build. Aggression adjusts envelope depth and accent amount. Restraint scales back the brighter and stronger targets. These are written destinations. Existing automation at a scene entrance and the original hook also influence the result.
- Density allocates whole bars to the sparse and full versions of the hook and shortens envelope decay as it rises. Adjacent values can produce the same rhythm.
- Select a build of 2–8 bars. Reserve one block of that length before the build and two after it. This yields an 8–32 bar arrangement. The drop begins immediately after the selected build. All motif bars need a note on step one. The motif length defaults to one bar and cannot exceed the build length.
- To use earlier decisions, pass memory=true and optionally reviewer at the top level and omit motif. The server looks for a playable current occurrence of a remembered one-bar shape with more accepted than rejected appearances. It cites the source decision. Extra source bars come from the current song. An explicit motif wins. Without a qualifying hook it looks within the build.
- Pass first, last and plan from result.direction to jam_rehearse with the current head and tip. Use memory=true during rehearsal to check for repeated rejections. Compare the other scenes too. Use jam_submit for the chosen plans on the same focus. Human approval is separate.

## Reproduce

From the acid-pal source directory with the input history available, build the release CLI and Chain Wasm player, then run the fixture. The reel requires Node 24, Python 3 and FFmpeg.

```sh
cargo build --release --locked --features arrangement
(cd player && npm run studio && node chain.mjs)
python3 tools/pick-demo.py demo Recorded-Jam.history.json --direction
python3 tools/jam-reel.py demo/Directions.history.json demo/reel --direction
```

Analysis contains the exact briefs, scene targets, per-bar attack counts, rehearsal report and measured levels. The original take and history remain intact.
