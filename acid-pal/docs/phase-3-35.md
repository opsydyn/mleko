# Phase 3.35 · Call and response

## Listen

Response-Matched.wav presents four passes of bars 80–85 of The Harmonica. Start at low volume. Each pass lasts 10.14 seconds at 142 BPM. Bar 80 is the call. The response occupies bars 81–84, followed by the same exit bar. The table counts note attacks in the four response bars. Ties extend notes.

| Start | Version | Attacks per bar | What to listen for |
| --- | --- | --- | --- |
| 0:00.00 | Original | 3, 3, 3, 6 | Held low D and the sliding answer halfway through the bar |
| 0:10.14 | Echo | 3, 5, 3, 8 | The closing C to D from bar 80 returns in gaps in 82 and 84 |
| 0:20.28 | Build | 4, 4, 5, 8 | A pickup slides into existing notes, then doubles in the back half |
| 0:30.42 | Release | 1, 1, 1, 5 | The opening rings alone for three bars before the rhythm returns |

Each mono 48 kHz pass uses the studio's review renderer and one constant gain correction. FFmpeg measured all four at −23.0 LUFS with true peaks below −3.9 dBTP. The unchanged dial automation makes the changes in note placement, slides and accent easier to hear. Measurements and individual listening copies are in Analysis and Audio.

## Audition in Effect Knobs

Open Chain-3.33.html from the package. Choose **Open** and select **Response.history.json**. The studio is unchanged. The new logic runs on the Rust MCP server. All three proposals are pending.

- For a live answer press **Play**, then choose Release, Build or Echo. The live queue launches on a safe bar boundary. A live launch can happen elsewhere in the arrangement. Dial movements remain under your control.
- For the written location, select the proposal in History and use **A/B Review**. Hear both sides and stop. Only the producer decides. Accepting a proposal makes the other two stale. Keep the original download to revisit all three.

## Give Astra a call

From the extracted package on Linux x86-64, use a new directory for the session.

```sh
python3 Source/acid-pal/tools/astra-session.py JamLab Response.history.json --pal Linux-x86_64/acid-pal
```

The helper prints a local launch command. Model availability depends on the installed client. The demo used a scripted MCP client named jam-demo. No Astra model was invoked. The session skill and the four-tool protocol were tested locally.

A useful prompt is “Read bars 81–84 in the current song. Answer bar 80, preserve the low downbeat, and rehearse a sparse reply. Compare it with the pending Release idea. Avoid submitting a duplicate.”

For a fresh source, request this through jam_context after checking jam_history.

```json
{"first":81,"last":84,"respond_to":80,"memory":true}
```

Inspect response.suggestions, skipped and recommended. Bar 80 has ten attacks, so the density rule suggests Release. Check the producer's brief before choosing. Send a selected plan and the original span, head and tip to jam_rehearse. Use jam_submit for up to three alternatives only when requested. Submit the desired live answer last. The server reads the score, not a microphone or live transport. For an improvised call, save and promote it first.

## Reproduce from source

Use the locked Rust and player dependencies, Node 24, Python 3 and FFmpeg. From Source/acid-pal run the following with fresh output directories.

```sh
cargo build --release --locked --features arrangement
cargo build --release --locked --features arrangement --lib --target wasm32-unknown-unknown --target-dir target/arrangement
python3 tools/jam-demo.py demo --response
python3 tools/jam-reel.py demo/Response.history.json audio --response
python3 tools/check-astra-session.py demo/Response.history.json
cargo test --release --locked --features arrangement --test mcp
```

With Chromium and Python Playwright, build the player with npm run chain in player. Set ACID_PAL_RESPONSE to the absolute demo history path and run python3 check_song_history.py there. The test checks live Build, Release A/B and unchanged decisions on an isolated copy. Hardware xrun validation, physical TB-303 comparison and native Mac work remain open.
