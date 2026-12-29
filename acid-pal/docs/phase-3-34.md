# Phase 3.34 · Bounded live lookahead

**Keep direct synthesis for live work.** The worker queue remains a separate experiment. The packaged Chain-3.33.html is the unchanged Effect Knobs studio. Use Replay for manual turns or Buffer for fixed listening to Conductor.take.json. The included recording is the existing Conductor fixture. The benchmark uses The Harmonica score and its own scripted control sequence.

## What we measured

The experiment runs the same Rust WebAssembly voice, recorder and conductor in two places. The reference renders on demand in an AudioWorklet. The candidate renders ahead on a dedicated worker. Both use the same lab harness and preallocated capture. Neither runs the whole dashboard. No queue exceeds 512 frames. Each case ran for ten seconds at 48 kHz in muted Chromium 156 on cloud Linux. The loaded pass drew 1,200 rectangles every 32 ms and reversed the depth order. No physical device was measured.

Each pair gives ordinary / loaded results. A zero lookahead is direct rendering.

| Block frames | Lookahead frames | Browser XR | Empty callbacks | Median turn offset (ms) |
| --- | --- | --- | --- | --- |
| 128 | 0 | 42 / 10 | 0 / 0 | 0.00 / 0.00 |
| 128 | 128 | 15 / 17 | 27 / 65 | 2.67 / 2.67 |
| 128 | 256 | 11 / 7 | 3 / 12 | 5.33 / 5.33 |
| 128 | 512 | 22 / 15 | 0 / 3 | 10.67 / 10.67 |
| 256 | 0 | 2 / 3 | 0 / 0 | 0.00 / 0.00 |
| 256 | 256 | 2 / 0 | 872 / 850 | 5.33 / 5.33 |
| 256 | 512 | 8 / 0 | 3 / 1 | 10.67 / 10.67 |
| 512 | 0 | 1 / 0 | 0 / 0 | 0.00 / 0.00 |
| 512 | 512 | 0 / 0 | 4 / 4 | 10.67 / 10.67 |

All 18 recordings matched their accepted samples on replay. No graph jumps or merged gestures were observed across 1,440 updates. The stop lead equaled the configured lookahead in all passes. Only the loaded direct 512-frame pass met all strict checks. The 128-frame experiment reduced browser events in some conditions but did not pass the reliability check. A deeper queue also moved the first editable frame further from the performer.

Browser XR counts reflect reported output underrun events. Empty callbacks are blocks of silence the worklet inserted because the worker had no published block ready. The counters can overlap and must not be added. Zero browser events alone can conceal a severe audio failure. With 256-frame blocks and only one slot, 872 empty callbacks represent about 4.65 seconds of inserted silence. The result is consistent with callbacks arriving in bursts, but this test does not trace operating system scheduling.

Every 125 ms a script changes cutoff, resonance, envelope modulation, decay and accent. Every fourth gesture releases the controls. The median turn offset counts musical frames from the last consumed block boundary observed at submission to the first render block that applied the gesture. A zero offset means the next block was still editable. This excludes UI event latency, intervening empty callbacks, synthesis smoothing and device output time. The stop offset uses the same frame reference, before the existing 240-sample fade. Neither figure measures end-to-end physical latency.

The deterministic test schedules identical effective turns and releases on 8,192-frame boundaries. Across different callback sizes and queue depths it compares the entire 409,840-sample stream and serialized take byte for byte, including accented and sliding notes and the final fade. It separately forces starvation, verifies a silent output block, and checks recovery without overwriting unread samples.

Each browser pass replays its own take in 509-frame chunks. Exact comparison covers the float samples accepted from the producer. The recorded take excludes inserted silence, so a perfect replay comparison can coexist with a stretched live performance. No audio reaches a device in these tests.

## Repeat

From the source project use Node 24, Python Playwright, Chromium and the Rust wasm32-unknown-unknown target. Install the locked player dependencies first. The browser test builds the probe from source, fulfills the isolated page locally and writes raw results before failing strict checks. Use fresh report paths and run separately from other builds.

```sh
cargo build --locked --release --lib --features arrangement --target wasm32-unknown-unknown --target-dir target/arrangement
cd player
npm run test:lookahead
python3 stress_lookahead.py paired.json --seconds 10 --strict
python3 stress_lookahead.py small.json --frames 128 --seconds 10 --strict
```

See Analysis/paired.json and Analysis/small.json for all passes. A strict pass needs a known zero browser count, zero graph jumps, no empty callback and no merged control updates. Missing samples or mismatched replay fail immediately. Use --rounds 2 to reverse the order of loaded and unloaded conditions. See the [architecture decision](adr/0058-bounded-lookahead.md) for concurrency and portability constraints. Native Mac work and hardware validation remain open.
