# Phase 3.31 · Playback reliability

Open **Chain-3.31.html** in a current desktop browser. Start at low volume. Choose **Jam 01**, **512**, **Play**, **Conduct**, then **Ghost**. The output panel shows the observed worklet block in frames and the browser's XR counter. Stop and download **Timing**. Try **256** for quicker response. Keep **512** for the most headroom on this test system.

The live engine now asks for a matching render size and latency. Unsupported browsers may still deliver 128. Check the actual block range in Timing. XR can read N/A when browser statistics are unavailable. Neither the block range nor the browser latency is a measurement of the physical interface's hardware buffer.

The step highlight follows the latest worklet report. The rest of the panel, including step detail and meter, can lag by 200 ms or 300 ms in Eco during steady playback. Manual controls and transport commands bypass that limit. The supplied Conductor recording and history are the existing Phase 3.30 listening fixture.

## Evidence

Cloud Linux, muted headless Chromium 156, GPU disabled, 48 kHz. Each cell gives browser underruns for ordinary playback / extra canvas painting. Counts span the whole pass including the setup of guidance and the stop. Task measurements cover an eight-second window after queuing Ghost. One pass per condition. The baseline and candidate use the same test overrides for both hints, so the baseline also benefits from the explicit size request.

| Actual frames | 3.30 forced | 3.31 forced | 3.31 studio buttons |
| --- | --- | --- | --- |
| 128 | 17 / 6 | 17 / 38 | unavailable |
| 256 | 0 / 0 | 1 / 4 | 0 / 1 |
| 512 | 0 / 0 | 1 / 0 | 0 / 0 |

Across the six forced passes, mean main-thread task time fell from 53.94% to 45.23% of elapsed time. Style recalculation fell from 19.44% to 15.91%. The candidate had more underruns in this comparison. The forced 128-frame runs remain particularly unreliable. Scheduling varies between runs and these observations do not establish an improvement in xrun rate.

With the studio hidden during measurement, task time dropped to 7–10%. At 128 frames the browser still reported 14 / 58 underruns. At 512 it reported 0 / 0. This control removes dashboard layout and painting while preserving the application, message traffic and the separate canvas load. Reducing dashboard work alone did not eliminate the short-block failures.

See Analysis for baseline.json, candidate.json, studio.json, hidden.json and worklet.json. The baseline long-task observer also counted setup and earlier passes. Ignore baseline long-task counts and maxima for comparisons. The duration percentages use independent window deltas.

In Node 24.22.3 the production worklet processed 786,432 frames of The Harmonica per size, with guidance and repeated bursts on all five controls. The mono float bytes and 57,012-byte take matched across sizes. No process call exceeded its block duration in this run.

| Frames | Budget ms | 99th percentile ms | Max ms |
| --- | --- | --- | --- |
| 128 | 2.667 | 0.294 | 1.204 |
| 256 | 5.333 | 0.430 | 1.778 |
| 512 | 10.667 | 0.795 | 2.966 |

These timings exclude message dispatch, take serialization, browser scheduling and physical output. The automated assertions cover sample and take equality, merged controls and intact Wasm memory. Timing values are observations. Hardware xrun validation, TB-303 hardware calibration and native Mac work remain open.

## Repeat

From the source project, install the locked player packages and Rust wasm32-unknown-unknown target. Use Node 24, Chromium and Python Playwright. Set CHROMIUM if the executable is outside PATH. Leave ACID_PAL_DIST unset for the paths below. Run the measurements sequentially with builds stopped and use new report names.

```sh
cd player
npm run chain
npm run test:stress --silent > worklet.json
python3 stress_chain.py dist/ACID-PAL-Chain.html candidate.json
python3 stress_chain.py dist/ACID-PAL-Chain.html studio.json --native
python3 stress_chain.py dist/ACID-PAL-Chain.html hidden.json --frames 128 512 --hide-panel
```

Use the first browser command with the 3.30 HTML and a fresh filename for the baseline. The --native flag selects the web studio's own buttons. The default harness overrides context hints and keeps the application's original requested_frames field. Compare override_frames with min_block_frames and max_block_frames. Use --rounds 3 to alternate the order of loaded and unloaded playback. Each loaded window draws 1,200 rectangles every 32 ms. The browser test records diagnostics even when underruns occur. An exit code of zero means the scenario ran successfully.
