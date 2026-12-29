# Phase 3.32 · Browser scheduling and buffering

Open **Chain-3.32.html** in a current desktop browser. At low volume choose **Jam 01**, **512**, **Play**, **Conduct** and **Ghost**. Stop and download **Timing**. To try smaller worklet blocks select **256** before starting another pass. Toggle **Eco** before a third pass to keep 256-frame synthesis and request 512 output frames. Eco also reduces status polling and dashboard refreshes. It can increase the latency of a live turn. The supplied Conductor recording and history remain the Phase 3.30 listening fixture.

## Reading the measurements

Playback uses the same Rust renderer and Effect Knobs controls. The step cursor, recording, level meter and manual overrides remain active.

- Compare requested_frames with min_block_frames and max_block_frames to see how many frames the browser asked the worklet to render. The device may use a different period. Compare output_hint_frames with base_latency_seconds and output_latency_seconds for the browser's latency estimates.
- underruns_during_pass counts browser events from the worklet start request to the last status report. underrun_seconds is the change in the browser's reported cumulative duration if available. A missing or reset counter leaves its delta unknown.
- first_xrun_observed_ms and last_xrun_observed_ms give the first and last status samples where the browser counter rose. Their resolution depends on the status interval and main-thread availability. max_status_gap_ms includes the wait for the first report.
- context_frame_jumps counts unexpected changes in the worklet's graph position between active blocks. A continuous graph can still miss physical output deadlines. Never advance the song to compensate for late UI reports.

## Results

Muted headless Chromium 156 on cloud Linux, 48 kHz, GPU disabled. Each Studio pass started Jam 01, engaged Conduct and queued Ghost. The test measured 30 seconds of playback before stopping. The loaded condition added 1,200 canvas rectangles every 32 ms. Each pair below gives ordinary / loaded playback. The full pass includes starting guidance and stopping. These are individual observations under variable scheduling load.

| Studio configuration | Full-pass underruns | 30-second underruns | Graph jumps |
| --- | --- | --- | --- |
| 3.31 · 256 | 2 / 1 | 2 / 1 | unavailable |
| 3.31 · 512 | 1 / 7 | 0 / 7 | unavailable |
| 3.32 · 256 | 2 / 8 | 2 / 2 | 0 / 0 |
| 3.32 · 512 | 3 / 5 | 3 / 5 | 0 / 0 |
| 3.32 · Eco 256 with 512 output hint | 9 / 0 | 8 / 0 | 0 / 1 |

**Sustained zero-underrun playback remains open.** All six release passes failed the strict check. The only pass with zero browser events had a graph jump. That jump alone cannot establish audible loss. The renderer delivered the selected block size in every pass. The four standard runs used 42.07% mean main-thread task time compared with 51.25% for 3.31, but total full-pass underruns rose from 11 to 18. Eco changed the reported base latency and reduced panel work. The two Eco results vary too much to recommend it as a fix. The 512 setting remains the default.

The ordinary and loaded 512 runs reported 32.0 and 53.3 ms of cumulative browser underrun duration. The graph clock stayed contiguous in both. Do not infer a Rust scheduling error or apply a musical timing correction from these counters. A useful next comparison is a browser-native pre-rendered buffer versus the same performance in the live worklet on a dedicated audio device.

The minimal Chromium graph had no Studio, Rust engine or controls. The worklet wrote one low-amplitude sample per block in a muted browser. Over separate 15-second windows the 256 block / 256 output request produced six browser events. The 256 / 512 and 512 / 512 requests both produced zero. Chromium reported about 10.02 ms base latency for the first request and 10.67 ms for the others. This shows underruns can occur independently of the app. It cannot establish the cause of an individual event.

A discarded trial suppressed CSS transitions and animations for all descendants of the plate. Across the four ordinary-mode passes, mean style calculation rose from 18.25% in 3.31 to 29.69% in the trial. It also reported one graph jump in the loaded 512 pass. The final build restores the original styles. Analysis/trial-studio.json and trial-eco.json retain the trial results separately. See baseline.json for 3.31, studio.json and eco.json for the release, clock.json for the minimal graph and worklet.json for Node.

Node 24.22.3 rendered 786,432 mono samples per size. All float bytes and the 57,012-byte recorded take matched across 128, 256 and 512 frames. The isolated process call exceeded its nominal time budget once at 128, once at 256 and never at 512. The 99th percentiles were 0.442, 0.644 and 0.860 ms respectively. Wall-clock spikes in Node include scheduling delays and cannot count device xruns.

## Repeat

Use Node 24, locked dependencies, the Rust wasm32-unknown-unknown target, Python Playwright and Chromium. Set CHROMIUM for a custom browser path. From the source project leave ACID_PAL_DIST unset for these paths. Run each test separately, with other builds stopped, and use fresh report names.

```sh
cd player
npm run chain
npm run test:chain
npm run test:stress --silent > worklet.json
python3 stress_chain.py dist/ACID-PAL-Chain.html studio.json --native --seconds 30 --strict
python3 stress_chain.py dist/ACID-PAL-Chain.html eco.json --native --eco --frames 256 --seconds 30 --strict
python3 stress_clock.py clock.json --seconds 15
```

The --native switch operates the web studio's own buttons. Omitting it allows test-only AudioContext overrides including 128 frames. For a longer soak use --seconds 120 --rounds 2 to reverse the load order in the second round. Strict mode saves the report before exiting with a failure for any wrong block size, missing graph or underrun evidence, graph jump or nonzero underrun count. Run the old HTML without --strict to measure the baseline. It predates graph tracking.

For device validation repeat the sequence on a physical interface with audible output. Compare normal playback, visual load and live turns. Keep the full timing downloads with browser version, device, operating system and driver period. Native Mac work and hardware TB-303 comparison remain deferred.
