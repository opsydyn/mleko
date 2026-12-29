# MIDI Exchange · ACID PAL 3.54

**Same-Call.wav** puts two exchanges back to back in seven seconds. Listen to the second bar of each pair. The same four-note call gets a different reply in the same Psychedelic voice. The first reply starts on step 2. The later reply picks up the player's new emphasis on step 7 and holds two notes longer. The second pair starts at 3.63 seconds. Both pairs use a single gain adjustment per pair and match within 0.01 LU.

For the full performance, play **MIDI Exchange.mp3** or **Midi-Exchange.wav**. To hear it through the instrument, open **Chain-3.54.html**, choose **Open** on **Midi-Exchange.take.json** and press **Replay**. The standalone studio starts on the editable backing. Keep a copy of a take before clearing it.

## Play your own call

1. In a current desktop browser, set **From**, **Via** and **To** while stopped. Press **Rec** or **Play**, then **Live Evolve**. The Input strip appears. The default route is Hypnotic → Psychedelic → Peak Time.
2. Press **Keys** to play on the laptop without giving device access. Use **A S D F G H J K** for C2, D2, E♭2, F2, G2, A♭2, B♭2 and C3. Hold **Shift** to accent a note. Overlap two keys for a slide. Release them to keep the line short.
3. For a controller, turn Keys **Off**, press **MIDI In** and allow the browser's MIDI request. Check the name, cycle with **Next** and press **Arm**. Use a Web MIDI browser such as Chrome or Edge in a secure context. If browser policy blocks local files, serve the extracted files on localhost or use Keys.
4. Play a short figure within one bar. On the next downbeat the 303 plays **Your Call**. Leave that bar free and listen for **Astra Reply** one bar later. Playing through the gap gives you the next bar again. You hear the line one bar after playing it. There is no immediate MIDI monitoring.
5. Repeat a rhythm three or four times. Change the accent pattern and try connecting the notes. **Pulse** shows the strongest recurring step. **Accent** and **Legato** show percentages of attacks. The last eight nonempty input bars inform each reply. The four-bar conductor still responds to your knob sweeps. **Reset** gives the dials back to it.
6. **Forget** clears the learned style and pending MIDI turns while keeping the input armed. **Off** disconnects it. **Cut Queue** ends guidance altogether. A sounding row finishes. After recording use **Stop → Save Take**. Reopening a take restores the performed notes and movements. Start a fresh live pass to learn a new feel.

The input is monophonic across channels 1–16. Use MIDI notes 12–96. Velocity 96 or higher produces an accent. Velocity zero releases a key. The closest swung sixteenth wins. Two attacks on that step keep the later one. The drop count covers overwritten cells, invalid or late notes and calls with no remaining playback bar. A reserved reply, a manual fill, an unsafe slide landing or a full recording bank can skip a turn. A skipped reply expires. The instrument never writes over existing patterns to make room.

Web MIDI is input only. ACID PAL keeps its own clock and sends no audio, controller data or learned profile to a model. The local Rust conductor provides Astra's on-beat response. The separate MCP workflow remains available for planned or reviewed variations of a saved performance.

## Listen through the jam

The demo uses original scripted MIDI notes and dial gestures over a new 48-bar order from the project's AP-001 score The Harmonica. It runs 1:21.127 at 142 BPM and 52% swing. The 222 MIDI packets produce 17 calls and 13 replies. Four times a fresh call keeps the line. Every planned handoff played. The render uses one continuous synth pass.

| Time | Bar | Cue |
| --- | ---: | --- |
| 0:02 | 2 | The first syncopated call is followed by a Hypnotic response. |
| 0:08 | 6 | First statement of the four-note comparison. |
| 0:10 | 7 | Psychedelic answers on steps 2, 3, 6, 10 and 14. |
| 0:14 | 9 | The next answer lands as the route reaches Peak Time. |
| 0:27 | 17 | The first closing sweep breaks down the line. |
| 0:34 | 21 | An earlier backing hook returns. |
| 0:42 | 26 | The four-note call repeats exactly. Legato has risen from 0% to 42%. |
| 0:44 | 27 | The reply lands on steps 3, 7, 8, 11 and 15 with two ties. |
| 1:08 | 41 | A second breakdown leads to the final return at bar 45. |

The 24-bit, 48 kHz mono print has a single −3 dB trim and measures −25.32 LUFS integrated and −2.58 dBTP. The saved take keeps original synth gain. **Cues.json** contains every scripted event, knob target, bar position, response role and style summary. **Listening.json** lists the comparison levels, gains and attack positions. The two shorter WAVs in the kit preserve each call and its reply together.

## Reproduce

Use the project Rust toolchain with wasm32-unknown-unknown, Node 24, the player dependencies, Python 3.11+, FFmpeg and Playwright with Chromium. From Source/acid-pal, use an unused directory for the render.

```sh
cargo build --release --locked --features arrangement --bin acid-pal --example midi_exchange
target/release/examples/midi_exchange /tmp/acid-354
python3 tools/midi-exchange.py /tmp/acid-354
cargo test --release --locked --features arrangement --lib --bin acid-pal --test allocations --test arrangement --test mcp --test history --test song_review --test punch
cargo clippy --locked --features arrangement --all-targets -- -D warnings
cargo fmt --all -- --check
cd player
export ACID_PAL_MIDI_DEMO=/tmp/acid-354
npm run chain
node --test midi-input-test.mjs personality-test.mjs scene-merge-test.mjs history-test.mjs chain-test.mjs
ACID_PAL_MIDI_CHECK=1 python3 check_song_history.py
```

A normal build without a demo variable opens Pressure Evolution. For an actual controller check, select one port, compare isolated and overlapping attacks against a metronome, pull the cable during a held note and reconnect explicitly. Record an extended pass, download **Timing**, and compare actual block size, graph jumps and device counters with the same backing unarmed.

## Verification on Linux

The selected suites passed 130 Rust tests and 49 web tests. Formatting, TypeScript and strict Clippy checks passed. The web count includes the earlier demo fixtures from phases 3.51–3.53. The Rust tests cover every nonempty 16-step attack mask in each of the four personalities, manual control, storage limits and zero heap operations on the measured capture and reply path.

Two native passes produced identical starter scores, cue maps, takes and WAVs. The 128-frame render matched all 3,894,085 float samples on native replay with 512-frame blocks. The WebAssembly test fed the same 222 MIDI packets and all dial movements into the live engine with blocks up to 509 frames. It produced byte-identical take JSON and matched every sample of the listening WAV after applying the same trim and rounding.

The browser check used muted Chromium and simulated input ports. It exercised explicit selection, filtering, disconnection, keyboard input, learned statistics, the saved note cells and widths of 390, 780 and 1180 pixels. Under concurrent builds and tests, one run showed 79 underruns by bar 10. A separate recording check without those jobs reported 7 underruns over 634,096 rendered frames. That run included resizing and screenshot capture. See Timing/midi-timing.json.

To repeat a comparison without resizing or screenshot capture, run `ACID_PAL_MIDI_TIMING=1 python3 check_song_history.py` in the same build environment. Each playback starts at bar 1 and stops after entering bar 9. With Keys enabled the script plays two short calls. Both conditions run Live Evolve. See Timing/exchange-timing.json.

| Run | Keys | Actual block size | Browser underruns | Reported lost time |
| ---: | --- | ---: | ---: | ---: |
| 1 | Off | 512 | 1 | 10.7 ms |
| 2 | On | 512 | 3 | 32.0 ms |
| 3 | On | 512 | 5 | 53.3 ms |
| 4 | Off | 512 | 11 | 117.3 ms |

The graph frame counter showed zero jumps in every measured pass. Browser underruns persisted with input both on and off. The four short passes do not isolate their cause. The 512-frame xrun goal and real controller and device timing remain open. Native Mac work stays deferred.
