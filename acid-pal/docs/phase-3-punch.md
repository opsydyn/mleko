# ACID PAL · Punch and compare

## Hear the edit

Open **ACID-PAL-Chain.html** in a current desktop browser. Start at low volume. Choose **Take 01**, then **Demo B**, then **Listen**. Press **A** or **B** while it loops. The two performances share one clock. Switching takes eight milliseconds and keeps the playhead in place. **Space** or **Esc** stops playback.

The demo plays bars 5–12 of Pressure Chain at 144 BPM. Side A is the original performance. Side B starts with a darker cutoff, opens up through the middle and closes again. Only cutoff targets in the chosen section and their hand-back change. Both sides preserve the same notes, pattern launches, resonance, envelope depth, decay and accent. The studio preserves the original levels so the comparison includes any level change caused by moving the filter.

The WAVs contain exactly 640,000 mono frames each, about 13.33 seconds at 48 kHz. The [loop guide](phase-3-automation.md#print-a-loop) covers the 24-bit files, sample positions, MIDI and short edge tapers. The full take files preserve the original 40-second performances.

## Record one control again

1. Choose **Take 01**, record with **Rec**, or open a saved take. If two versions are loaded, choose the side you want and press **Keep** twice. Save any version you want to keep on disk before discarding it.
2. Select the first bar, press **In**, then select the final bar and press **Out**. Both bars are included. A punch requires complete recorded bars in an unlocked 48 kHz take.
3. Use the lane name by the graph to choose cutoff, resonance, env mod, decay or accent. You can also turn a knob to select it and stage its value. **Reset** releases staged controls.
4. Press **Punch** or **P**. Playback starts at bar one so the filter and slides have the full lead-in. Only the selected knob is armed. Stage a value before In for an exact downbeat change. If you wait until after In, the first touch starts recording and preserves everything up to that sample.
5. Press **Hold** to release the knob to written automation. On the first sample after Out, the original lane resumes. Stop before that boundary to cancel. Once the strip says **Out**, press **Stop** to finish or let the take play through.
6. **A** is the source. **B** is the new pass. Choose **Listen** for a synchronized comparison. Press **Save Take** separately for each side you want on disk. **Loop ZIP** and **DAW ZIP** export the selected side. **Keep A** or **Keep B** makes that side the source for another pass.

The hand-back restores the target that would have been active at the exit. A turn at that exact sample wins. Knob smoothing, oscillator phase and filter memory continue naturally. Audio immediately after the edit can differ from the original even though the same targets are now playing. Punching does not shorten the source. An empty pass, early cancellation or recording that exceeds the 65,536-move capacity leaves the source available.

## Make the performance editable

Choose **To Score** to download an editable score from the selected take. Open the downloaded JSON, select a bar and use **Write** or **Ramp** to change its points. The export keeps the whole performed order and oscillator. Inside the range it samples all five active knob targets on each downbeat. A released control keeps its written value. Outside the range the existing points remain. The score interpolates between these points, so save the take as well for exact between-beat gestures.

The CLI uses the same Rust conversion. From the package directory, use the revision inside the take's score. For the built-in B example the command is

```sh
target/release/acid-pal take-score player/dist/Pressure-Punch.take.json points.json \
  --expect 2 --first 5 --last 12
```

The browser can replay and convert takes at other supported sample rates. Punching in the browser requires a matching 48 kHz source. Preview memory is limited to 16,777,216 mono samples across both sides, about 2 minutes 55 seconds per side at 48 kHz. For longer selections, shorten the range or export the sides separately. Keep both takes saved before closing the page.

## Verification

The [build prerequisites](phase-3-automation.md#verification) still apply. Keep the adjacent Effect Knobs and Pleat folders in place. From the `acid-pal` package directory run

```sh
cargo test --locked --release --all-features
cargo build --locked --release --features studio,arrangement --bins
target/release/acid-pal-studio --self-check
npm --prefix player ci
npm --prefix player run chain
npm --prefix player run test:chain
python3 player/check_chain_pack.py player/dist/Pressure-Chain-05-12.zip player/dist/Pressure-Punch-05-12.zip
python3 player/check_chain_punch.py
ACID_TEST_WEBKIT=1 python3 player/check_chain_punch.py
ACID_TEST_LOOPS=1 python3 player/check_chain.py
ACID_TEST_WEBKIT=1 ACID_TEST_LOOPS=1 python3 player/check_chain.py
python3 tools/test_chain_clock.py
```

The browser checks use the built file through a local Playwright route. This guest's managed Chromium blocks direct file URLs. If local file playback is blocked, put the HTML in its own directory, run `python3 -m http.server 8030 --bind 127.0.0.1` in that directory and open `http://127.0.0.1:8030/ACID-PAL-Chain.html`. Stop the local server with Ctrl+C.

### Audio checks

The demo replaces cutoff from frame 320,000 through frame 959,999 inclusive. The monitor used 997-frame blocks. Reloading the punched take in 128-frame blocks reproduced every one of its 1,920,000 floating-point samples. The native CLI verified the downbeat score, MIDI, frame markers and all 24-bit samples inside the 96-frame edge tapers. FFmpeg measured −20.0 LUFS integrated and −0.9 dB true peak on A, and −20.1 LUFS and −0.8 dB true peak on B. No normalization was applied.

The Linux release suite passed 148 Rust tests, including the callback allocation check. The standard test command skipped 12 tests requiring JACK. All nine chain tests, 16 earlier player tests and two timing report tests passed. The Phase 1 reference matched all 19,358,895 bytes across 12 files. The three Phase 3.7 archives remained byte-identical. A clean offline rebuild reproduced all 15 files including the HTML and both sides of the comparison.

Chromium 156 and Linux WebKit 26.5 checked the panel at 390, 820 and 1180 pixels wide. Both browsers scheduled two 640,000-frame buffers at exactly the same instant in one context. Both recorded a two-bar decay edit, kept all other moves, restored the previous decay target and returned the original take byte for byte. The CLI reproduced the exported downbeat points and the edited loop.

An earlier WebKit check timed out polling for bar 2 while other tests were running. The check now records changes to the displayed bar during the whole loop. Isolated reruns in both browsers showed the complete sequence 2, 3, 4, 5, 2. The earlier failure remains in the release logs. Chromium also reported 5, 20 and 8 underruns during the concurrent Record, Replay and single-loop checks. The separate rerun reported 2, 0 and 0 respectively. These short checks verify the controls and files. Use the sustained measurements below to judge timing.

### Buffered switching under sustained playback

Run the following separately from other tests and builds.

```sh
ACID_TEST_COMPARE=1 python3 player/check_chain_punch.py
```

Each Chromium run used two continuously playing sources for three complete revolutions. Twelve A/B switches produced 24 complementary gain ramps with no new source starts. The actual elapsed frames include the time taken to stop after the third revolution.

| Requested frames | Reported base latency in frames | Elapsed context frames | Reported underruns |
| --- | --- | --- | --- |
| 512 | 512 | 1,923,680 | 5 |
| 256 | 481 | 1,929,696 | 4 |

These are headless browser measurements. A latency request cannot establish the hardware period. Chromium counted zero underruns in a separate short A/B check and four during its decay punch. Other builds and tests were active during that functional check. WebKit exposed no underrun counter.

### Real-time validation

Run each command separately on an idle Linux host with JACK2. Use a fresh output directory for each report. The first command requires real-time scheduling for a private dummy server and verifies the callback thread policy. The second explicitly allows ordinary scheduling for diagnosis. Neither changes permissions or system scheduling settings.

```sh
python3 tools/verify_chain_clock.py results-rt
python3 tools/verify_chain_clock.py results-diagnostic --diagnostic
```

To check an existing device clock, the operator can select a running JACK server explicitly. It must already be using the specified period at 48 kHz. Run the matching command for each period. The client requests no server startup, registers no ports and leaves the server settings alone. The server's own overrun count is unavailable through this client. Retain the host's server log separately. This test measures device-paced callback timing. It does not verify audible output, analog latency or external MIDI.

```sh
python3 tools/verify_chain_clock.py device-512 --server default --period 512
python3 tools/verify_chain_clock.py device-256 --server default --period 256
```

Each pair renders the same 60 seconds with 35 pattern launches and 14,064 control movements. **Buffered** copies precomputed samples. **Live** runs synthesis inside the callback. Both compare 2,880,000 samples with a 128-frame replay. The report includes raw logs and a JSON summary. Exit code 0 means the requested checks passed, 1 means at least one measurement failed, and 2 means the measurement could not be completed. A diagnostic pass cannot qualify as a strict real-time pass.

### Results on this Linux guest

**Real-time validation remains blocked.** JACK2 1.9.22 requested round-robin scheduling at priority 10 and the kernel denied the request. The real-time priority limit was zero, locked memory was limited to 8 MiB and the guest had no physical audio device. The strict check stopped before measuring. The table covers the separate ordinary-scheduling passes. The first and last callback in every pass reported Linux policy 0.

| Frames | Callback | CPU p99 | Wall p99 | Longest wall time | Over budget | Longest callback gap | Gaps over two periods | Client xruns | Server xruns |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 512 | Buffered | 0.083 ms | 0.089 ms | 21.004 ms | 1 | 102.625 ms | 15 | 15 | 15 |
| 512 | Live | 1.624 ms | 1.668 ms | 20.071 ms | 1 | 119.912 ms | 18 | 17 | 17 |
| 256 | Buffered | 0.002 ms | 0.017 ms | 3.825 ms | 0 | 37.245 ms | 6 | 6 | 7 |
| 256 | Live | 0.549 ms | 0.568 ms | 3.104 ms | 0 | 66.231 ms | 9 | 9 | 10 |

**All four diagnostic passes failed the timing checks.** All four sample comparisons matched. At 256 frames every fill fit within 5.33 ms. The callback gaps still exceeded two periods. At 512 frames both modes recorded one fill above 10.67 ms. Thread CPU and wall clocks were sampled inside the guest, including fast copies in the buffered test. They cannot establish how the hypervisor scheduled the physical CPU. Server counts include setup and shutdown. Treat scheduling, physical audio, external MIDI and hardware TB-303 comparison as open. Native Mac work remains deferred.
