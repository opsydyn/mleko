# Phase 3.50 · Musical memory

## Listen

Play **Callback-AB.wav**. A begins at 0 seconds and B at 8.5 seconds. Both use the Rust Evolution voice on bars 19–23 of the same score. Listen at 5.7 seconds in A and 14.2 seconds in B. The difference is a three-note answer in bar 22, steps 10–12. The original figure occurred in bars 6, 9 and 11 of the recorded performance. B brings it back once.

The two clips measure −22.99 and −23.00 LUFS integrated. Only constant gain was applied. A.wav and B.wav retain original gain. Recall.json includes the measured levels, evidence and proposed edits.

## Try the pending callback

Open **Chain-3.50.html** locally and load **Callback.history.json** using Open. The file includes the source take. On this demo copy, press **Clear** twice to free the live deck. This removes the take from memory. The source files on disk stay intact. Leave Save History until after the audition or decision, since saving the cleared session can advance its version.

- For live launch, press **Play** and select the Callback reply. Press Stop after it enters.
- For a direct comparison, use **A/B Review** on the pending plan, then play both A and B. You can leave the plan pending.

Adaptive.chain.json also contains the source performance. Use Jam 01 and enable Conduct during playback to try the local conductor. After sustained dense playing it eases the next build. A rising hold can override that restraint.

## Reproduce

Run from the acid-pal source directory with Rust, Python 3 and FFmpeg installed. The browser check also uses the player dependencies, Node 24, the Rust wasm32-unknown-unknown target, Chromium and Playwright. Point the demo at the packaged source performance.

```sh
cargo build --release --locked --features arrangement
python3 tools/recall-demo.py ../../Adaptive.chain.json /tmp/acid-350
cargo test --release --locked --features arrangement --lib --bin acid-pal --test allocations --test arrangement --test mcp
cd player
npm run chain
ACID_PAL_FOLLOW=/tmp/acid-350/Callback.history.json python3 check_song_history.py
```

The scripted local MCP request uses the following arguments for jam_context.

```json
{"first":21,"last":22,"respond_to":16,"performance":true,"memory":true}
```

The played history stops at bar 16. Its four activity totals are 55, 100, 129 and 50. The final drop in activity opens space. The demo also checks that bars 17–20 lack a safe gap, a falling gesture favours release, restarting MCP returns the same answer and submitting leaves the original history unchanged.

Live tension history lasts up to 32 bars per Conduct pass. Recorded motif search covers up to 64 bars from one take. Astra receives the evidence through MCP when requested. The demo runs without model inference. Physical audio timing and native Mac work remain separate.
