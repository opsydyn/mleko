# Double Return · ACID PAL 3.52

Play **Evolution.wav** or open **Chain-3.52.html** in a current desktop browser and press **Play**. The player starts with the editable performance. The three style selectors set up your next draft.

## What to listen for

One two-bar figure from bars 50–51 of The Harmonica runs through two connected arcs. The first moves from Hypnotic to Industrial to Psychedelic. The second carries that last sound across the join, eases back to Hypnotic, then pushes into Peak Time.

| Time | Bar | Cue |
| --- | ---: | --- |
| 0:00 | 1 | The hook plays in full before the gaps widen and the filter settles. |
| 0:14 | 9 | Short Industrial accents start appearing at the ends of the bars. |
| 0:41 | 25 | The first breakdown cuts 84 attacks in the previous scene to 19. Listen for the lone pickup just before the return. |
| 0:54 | 33 | The exact opening figure comes back through a low filter. |
| 1:08 | 41 | Octave slides take over and the decay stretches. |
| 1:45 | 63 | The motif returns twice, carrying the line over the halfway point at bar 65. |
| 2:02 | 73 | The Psychedelic line slowly gives way to Hypnotic. |
| 2:29 | 89 | The second breakdown leaves 18 attacks and no accents across eight bars. |
| 2:42 | 97 | The hook returns low and sparse. |
| 2:56 | 105 | Doubles build toward the 2,470 Hz cutoff at bar 113. The Peak Time scene has 98 attacks and 44 accents. |
| 3:33 | 127 | The two-bar figure plays unchanged to close the piece. |

The render runs 3:36.338 at 142 BPM and 52% swing. One Rust Evolution pass covers all 128 bars with no audio edits at the joins. The WAV is 48 kHz, 24-bit mono. A single −2.07 dB trim across the file gives −23.46 LUFS integrated and −1.80 dBTP in FFmpeg loudnorm. The score and web synth retain their original gain. **Cues.json** includes frame positions, articulation counts, panel values and the two review IDs.

## Try another route

1. In Effect Knobs, use **From**, **Via** and **To** to cycle through personalities. Adjacent choices must differ. The last choice can return to the first.
2. **Draft Arc** proposes eight equal scenes. Choose 4–8 bars with **In** and **Out**. For longer selections the current bar starts an eight-bar focus. The first two bars supply the motif. Both need a sounding downbeat. Check the full span shown beside **8 Scenes**.
3. Hear both sides of the opening scene. Use **Later** to leave the plan pending, then **History** and **First Scene** to explore the remaining passages. **Accept applies the whole arrangement.** Save History to retain versions and pending plans.

**Evolution.json** is the final score. It uses 51 of 64 pattern slots. The default draft on the opening scene fits. For more space open **Starter.json**, which uses three slots, or load **AP-001** and choose **49 Heat**. A route that runs out of slots or repeats an entire scene unchanged fails without replacing stored patterns.

For the exact demo comparisons, open **Evolution-1.history.json** or **Evolution-2.history.json** and select **A/B Review** in History. The second project starts from the first candidate score. Each file has one pending proposal. No human decision was recorded.

## Give Astra 6.3 a route

The included scripted client used the local MCP tools. The same tools are available to Astra through the project integration. Try this first request to jam_context on the starter score.

```json
{"first":1,"last":8,"evolution":{"from":"hypnotic","via":"industrial","to":"psychedelic","motif":50,"length":2}}
```

Inspect evolution.span and evolution.motif_returns. Rehearse evolution.plan with the returned head and tip and the same first and last. Check the other seven scenes and the controls at every transition. Submit only when requested. A route is a planned arrangement with a review step. It requires no model inference or live audio input.

To set up an operator session from the extracted kit, run this from Source/acid-pal on Linux x86-64 with a fresh destination.

```sh
python3 tools/astra-session.py /tmp/astra-352 ../../Evolution-1.history.json --role arranger --focus 1 8 --evolution hypnotic industrial psychedelic --motif 50 2 --pal ../../Linux-x86_64/acid-pal
```

## Reproduce

Use Rust with wasm32-unknown-unknown, Python 3.11+, FFmpeg, Node 24, the player dependencies and Playwright with Chromium. Run from the source directory with a fresh demo path.

```sh
cargo build --release --locked --features arrangement
python3 tools/evolution-demo.py /tmp/acid-352
python3 tools/check-astra-session.py /tmp/acid-352/Evolution-1.history.json --evolution
cargo test --release --locked --features arrangement --lib --bin acid-pal --test allocations --test arrangement --test mcp --test history --test song_review --test punch
cd player
export ACID_PAL_EVOLUTION=/tmp/acid-352
npm run chain
node --test personality-test.mjs scene-merge-test.mjs history-test.mjs chain-test.mjs
ACID_PAL_PERSONALITY=1 python3 check_song_history.py
```

The standard build without ACID_PAL_EVOLUTION still opens Pressure Evolution. New projects have independent identities, so proposal IDs differ between runs. Compare the score and WAV for musical reproducibility. Offline checks do not establish hardware xrun performance. Native Mac work and physical listening tests remain outstanding.

## Verification on Linux

The selected Rust suites passed 112 tests. The web suites passed 38 tests including comparison against the previous four-style gallery and the two new native scores. The muted Chromium check covered the loaded demo, score export, fresh drafting, keyboard operation, the A/B approval gate, the unchanged head and widths of 390, 780 and 1180 pixels. The local operator session resumed its saved brief.

Three independent native prints produced identical listening WAVs. The final offline render exceeded the duration of 15 of its 81,127 blocks at 128 frames. The two preceding runs exceeded 138 and 12 blocks respectively under varying host load. These measurements include operating system scheduling delays. They do not measure output-device underruns. The 512-frame hardware target remains open.
