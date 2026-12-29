# Live Evolution · ACID PAL 3.53

Open **Chain-3.53.html** in a desktop browser to play the instrument. Listen to **Live-Evolution.wav** or **Live Evolution.mp3** for a 56-bar performance. The player opens on the backing so you can take it in another direction. To hear the recorded pass in the synth, use **Open** on **Live-Evolution.take.json** and press **Replay**.

## Join the jam

1. While stopped, set **From**, **Via** and **To** in the Astra 6.3 strip. The demo starts on **Hypnotic → Psychedelic → Peak Time**. Try Industrial in the middle for shorter, harder accents.
2. Press **Play** or **Rec**, then **Live Evolve** beside **Conduct**. The first phrase keeps the original notes. The strip reports the current style, the incoming style, the reason for the turn and which notes are playing. The percentage tracks the four-bar phrase.
3. Start with cutoff low, then open it by an octave before the next four-bar boundary. Try another rise in the next phrase. Turn it down sharply to call a breakdown. **Reset** hands the dials back. You can keep playing any of the five knobs over Astra.
4. Select **Fill**, then tap a pattern pad. It plays for one bar on the next downbeat, clears waiting replies and keeps Live Evolve running. Try pad 13 to leave space or pad 18 to crowd the beat. A sparse call invites a lift, a busy one encourages a retreat. A pronounced sweep takes priority over both. Play a call with a sounding downbeat and no slide out of the last note to give Astra a new hook.
5. Press **Cut Queue** or **Evolving** to end guidance and clear future replies. The sounding row finishes. **Latch** and a pad return the line to you. **Stop** ends the pass. After recording, choose **Save Take** to keep the actual notes and dial movements. The original score stays intact.

Style changes begin at bars 5, 9, 13 and so on. A fill or a scheduled reply keeps its own notes. The incoming style works its way from the end of a bar towards the beginning, keeping slides and ties together. The last phrase of a long build can fall away on its own. A breakdown usually ends with a single pickup into the remembered hook. Written gaps and safe slide destinations take precedence. If the 64-pattern recording bank fills up, the chain supplies the notes and unheld dials continue to move. A new run starts with fresh phrase memory.

## Listen for the response

This performance uses scripted pad presses, a two-bar reply and knob moves through the live Rust instrument. The backing starts with bars 50–51 from the project's original AP-001 score, The Harmonica. The performance runs 1:34.648 at 142 BPM with 52% swing. There are 45 generated bars and 8,425 recorded control movements.

| Time | Bar | What to listen for |
| --- | ---: | --- |
| 0:00 | 1 | The filter opens under the original figure. |
| 0:07 | 5 | The first lift introduces Psychedelic slides. |
| 0:14 | 9 | A second sweep brings in Peak Time doubles. |
| 0:20 | 13 | A two-bar reply takes the lead while cutoff falls. Remember the second bar. |
| 0:27 | 17 | The line thins to a pickup. |
| 0:34 | 21 | The exact notes and articulation of bar 14 return through the low filter. |
| 0:37 | 23 | Two sparse fills set up a climb at bar 25. |
| 1:06 | 40 | A busy fill turns Peak Time back toward Psychedelic. |
| 1:14 | 45 | The second closing sweep clears space. |
| 1:21 | 49 | The fill from bar 40 comes back intact. |
| 1:28 | 53 | The line heads into Psychedelic again before the last two manual fills. |

**Cues.json** maps every bar to its first frame, input gestures, pattern and decision. **Listening.json** reports the two returns and the WAV levels. A single −3 dB trim across the 48 kHz, 24-bit mono WAV gives −23.33 LUFS integrated and −2.78 dBTP. The take retains the synth's original gain.

## Bring a route from Astra 6.3

Open **Live-Route.history.json** in the player. With the pending plan selected in **History**, press **Use Route**, then **Play** or **Rec** and **Live Evolve**. You borrow just the three styles. The proposal stays pending, and the backing and its history stay unchanged. The planned 32-bar arrangement is still available for separate A/B review. To go back to the demo backing alone, open **Starter.json**.

The supplied history was made with a scripted client of the local MCP server. The Astra integration guide gives the same request for an operator session. Live timing and phrase choices run locally in Rust. The input is your in-app playing, including controls, fills and played note replies. This version has no microphone listener, direct external MIDI input or audio stream to a model. Native Mac work and actual audio device xrun verification remain deferred.

## Reproduce

Run from Source/acid-pal with the project Rust toolchain, wasm32-unknown-unknown, FFmpeg, Python 3.11+, Node 24, player dependencies and Playwright Chromium. Choose a fresh demo directory.

```sh
cargo build --release --locked --features arrangement --bin acid-pal --example live_evolution
target/release/examples/live_evolution /tmp/acid-353
python3 tools/live-route.py /tmp/acid-353
cargo test --release --locked --features arrangement --lib --bin acid-pal --test allocations --test arrangement --test mcp --test history --test song_review --test punch
cd player
export ACID_PAL_LIVE_DEMO=/tmp/acid-353
npm run chain
node --test personality-test.mjs scene-merge-test.mjs history-test.mjs chain-test.mjs
ACID_PAL_LIVE_EVOLVE=1 python3 check_song_history.py
```

The standard player build without a demo variable still opens Pressure Evolution. A new history has its own identity. Compare the WAV, take, backing and cues when reproducing the scripted pass.

## Verification on Linux

The selected Rust suites passed 119 tests. Formatting and strict Clippy checks passed with the arrangement feature. The web suites passed 42 tests with the earlier 3.51 gallery and 3.52 Double Return fixtures enabled. The browser checks ran muted in Chromium. They covered one-bar fills, held cutoff changes through lift, breakdown and recall, displayed versus saved notes, cancellation, widths of 390, 780 and 1180 pixels, route loading without a vote and the existing eight-scene A/B workflow.

Three runs produced byte-identical WAVs, takes, cue maps and starter scores. The live pass used blocks of up to 128 frames. Native replay at 512 frames matched all 4,543,099 float samples bit for bit. WebAssembly replay at 512 frames matched every 24-bit listening sample after applying the same trim and rounding. These comparisons test reproducibility. The hardware xrun target of 512 frames or less remains open.
