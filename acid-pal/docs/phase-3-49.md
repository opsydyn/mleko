# Phase 3.49 · Adaptive live direction

Open **Chain-3.49.html** in a desktop browser. Select **Jam 01**, press **Rec**, then enable **Conduct** in the live deck. Starting at the opening, raise cutoff over four bars. During Build, queue a reply and watch its actual launch bar. Hold any knob to override it. **Cut Queue** stops guidance and clears future answers. Stop and replay to hear the captured turns.

## Listen to Adaptive.wav

This scripted performance uses the original Pressure Evolution patterns at 150 BPM. The input is a sequence of dial movements and a two-bar incoming note reply. The Rust conductor chooses the turns as the performance plays.

| Time | Bar | Listen for |
| --- | --- | --- |
| 0:00 | 1 | A sparse opening under a rising cutoff hold |
| 0:06.4 | 5 | The filter build, with a reply queued during bar 6 |
| 0:12.8 | 9 | The two-bar answer landing on the reserved drop |
| 0:19.2 | 13 | Space after the drop, with the player opening the filter again |
| 0:25.6 | 17 | The early second build in response to that rise |
| 0:32 | 21 | A return instead of another drop after the filter closes |

## Astra 6.3

The live audio engine observes played steps, queued answers and dial holds locally. Astra can inspect saved performance data through the existing local MCP tools. It has no direct microphone or transport access. Use **Open** with Adaptive.chain.json to load the captured take. The answer histories are independent pending alternatives from that performance. Open them individually in History. No example vote or external model dispatch is required.

Ask Astra to read the last complete call with jam_context, performance and memory enabled. For example, use respond_to 16, first 17 and last 20. Check response.live_direction, including its reason and wait flag. Rehearse the proposed notes at the returned pins and check live_notes. A missing plan is a cue to leave space. Preserve pending status until the producer decides.

## Reproduce locally

From the acid-pal directory with the project dependencies installed, use a new output folder.

```sh
cargo build --release --locked --features arrangement
cargo run --release --locked --features arrangement --example adaptive -- /tmp/acid-349
python3 tools/adaptive-demo.py /tmp/acid-349
cargo test --release --locked --features arrangement --test arrangement --test allocations --test mcp
cd player
npm run chain
ACID_PAL_CONDUCT=/path/to/Jam-01.history.json python3 check_song_history.py
```

The example compares the generated audio with the saved take replayed at 512 frames before writing a 24-bit WAV. Offline sample equality cannot establish hardware xrun performance. Native Mac work remains deferred.
