# Phase 3.27 · Afterglow

## Hear the difference

Start at low volume. Afterglow-Matched.wav plays bars 13–22 three times, each at about −23 LUFS. The A side is the editable promotion. Open Recorded-Jam.take.json in Chain and use **Replay** for the exact continuous knob movements of the original 16-bar pass.

| Start | Version | Listen for |
| --- | --- | --- |
| 0:00 | Promoted score | The motif at bars 14–15 sits under a closing filter. |
| 0:16.90 | Pulse | One new accent on the sliding final sixteenth of bar 15, about 4.96 seconds into this pass. |
| 0:33.80 | Rise | Breakdown at 14–15, build at 16–17, drop at 18–19 and return at 20–21. The filter opens toward 1550 Hz during the build. |

Open **Chain-3.26.html** locally and load **Afterglow.history.json** via **Open**. This release reuses the Phase 3.26 Effect Knobs player. The newest pending proposal is Rise. Use the scene controls to inspect each section. **A/B Review** focuses on the breakdown with surrounding context. Accepting Rise applies all four scenes. Use the older proposal for Pulse. Both proposals share one parent. Accepting either moves the head and makes the sibling stale. Keep the downloaded history to try both paths independently.

## Work with Astra

Build the CLI with `cargo build --release --locked --features arrangement`. In the download you can use the Linux x86-64 build from the package root.

```sh
python3 Source/acid-pal/tools/astra-session.py JamLab Recorded-Jam.history.json --pal Linux-x86_64/acid-pal
```

This prepares a local project, skill and MCP configuration. Model availability depends on your client. The example proposals came from a deterministic test client using the same Rust server. No inference or external service was involved.

For a performance enquiry, call `jam_context` with `{"first":1,"last":2,"performance":true}`. Use `at` for a specific session or promotion. The server follows the active take and includes the session ID. An unrelated version without a recording returns an error. Read `jam_history` for earlier captures.

- The requested length sets the search width. Up to three non-overlapping complete windows are returned. The two-bar search here picked 14–15, 9–10 and 4–5. The first has 15 attacks, five accents, five slides and changes to 25 steps compared with the pre-recording score.
- Request 14–15 with the same flag for played steps and per-bar gestures. Each lane reports the held downbeat value, move and release counts and the range of new numeric targets. Start is inclusive and end is exclusive in frames at the recording rate. A null hold follows the written score. A partial ending cannot contribute a complete window.
- Suggestions require identical notes on the current bars, an unlocked score and a valid edit. A historical highlight can still be useful when the notes have changed. Check the current section map and boundaries. Rehearse a suggestion by adding the current head and tip to its first, last and plan. Only submit a batch after checking rehearsal. The agent cannot vote.

## Reproduce from source

From the built acid-pal directory, run the following with a copy of the input history. The reel uses the existing Chain Wasm build, Node 24, Python 3 and FFmpeg.

```sh
python3 tools/check-astra-session.py Recorded-Jam.history.json --performance
python3 tools/pick-demo.py demo Recorded-Jam.history.json --performance
python3 tools/jam-reel.py demo/Afterglow.history.json demo/reel --afterglow
```

The reel fixture checks the specific 14–15 focus of this example. The report and history retain the actual proposals. No hardware xrun or TB-303 calibration claims are made here.
