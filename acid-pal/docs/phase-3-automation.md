# ACID PAL · Automation and loops

## Hear the result

Open **ACID-PAL-Chain.html** in a current desktop browser. Start at low volume. The instrument, examples and export tools run locally. A browser that blocks local audio can use the [local server instructions](phase-3-chain.md#first-listen).

**Pressure Ramp** is an eight-bar example at 144 BPM with 52% swing. Use **Open** to load `Pressure-Ramp.json`. Press **Play** to perform live or **Listen** to repeat the printed loop. The cutoff rises from 128 Hz to 1,270 Hz while decay grows from 145 ms to 480 ms, then the phrase closes down. The green trace shows the selected lane. Its amber line marks the current bar.

For a take with live gestures, choose **Take 01** and press **Replay**. Select bars 5–12 to reproduce **Pressure Chain 05–12**. The take preserves cue changes, including the fill over the latch. Both example WAVs are 640,000 frames at 48 kHz.

## Write automation

1. Stop playback. For an editable arrangement, choose **Demo** or load a score. If a take is attached, save it before clearing it. To edit the performed order, reopen the saved take and press **Clear** twice.
2. Select a bar in **Bar Chain**. Turn any combination of cutoff, resonance, env mod, decay and accent. Amber **Hold** identifies the lanes you are about to write.
3. Use **Write** to set these controls on the selected downbeat. Playback moves continuously between downbeats. A point also affects the approach from the preceding bar.
4. To draw a sweep, select the starting bar and press **In**. Select the destination and press **Out**. Turn the knobs to their final positions. Press **Ramp**. The first point stays put, the last point takes the held values and intermediate points follow the sweep.
5. **Write** and **Ramp** release the held knobs after the edit. Click the lane name beside the trace to cycle through all five lanes. Review individual bar values, then **Save Score**. **Undo** and **Redo** apply to a whole automation edit.

Frequency and decay use logarithmic travel. Resonance, envelope depth and accent use linear travel. Only held lanes change. Editing a pattern changes its repeats. Writing automation changes the specified point or range on the timeline. **Reset** releases manual controls and preserves the written automation.

## Print a loop

The range includes both numbered bars. **I** and **O** mark the selected bar as the first or last. **All** restores the whole arrangement. An attached take supplies the performed order, oscillator and manual control moves. A score uses its written points. Record any temporary gestures you want to print.

**Listen** or **L** prepares the selected bars in a worker and repeats them on the browser audio clock. The knobs and pattern controls are read-only during this audition. **Stop**, **Esc**, **Space** or a second **Listen** ends it. Use **Play**, **Rec** or **Replay** for hands-on control. The in-memory audition supports up to 16,777,216 mono samples, about 5 minutes 50 seconds at 48 kHz. Longer selections can use **Loop ZIP**.

**Loop ZIP** exports a bar-aligned selection. **DAW ZIP** continues to export the complete arrangement or attached take. A loop needs whole recorded bars and a valid closing slide. If the last slide points to a rest, move the range boundary or edit the score. If the recording stopped partway through the final bar, move **Out** back to the last complete bar.

| File in Loop ZIP | Use |
| --- | --- |
| Loop.wav | Repeat this 24-bit mono audio at the source tempo. Set the DAW loop points to the exact selected bar count. |
| Loop.mid | Import the notes with tempo on channel 1, starting at bar one. |
| Loop.json | Edit the selected order and its stored automation in ACID PAL. |
| Bars.csv | Read local bar starts, exclusive ends and pattern numbers in samples. |
| Range.json | Check the original bar numbers, sample bounds, rate and edge length. |
| Source.json or Source.take.json | Open this file to restore the full source, including movements from a take. |

The renderer plays the lead-in internally to preserve incoming slides, envelopes and filter history. The first and last 2 ms taper to zero. When there are a fractional number of samples per bar, the exact length comes from subtracting absolute bar positions on the source clock. This can differ by one frame from rounding the duration on its own. Rendering Loop.json alone starts a fresh voice. Use Loop.wav for the original sound.

## Verification

From the `acid-pal` package directory, use a Rust toolchain with the `wasm32-unknown-unknown` target, Node 24, npm and the Linux development libraries for JACK and ALSA. The browser checks use Python Playwright, Chromium and Playwright's Linux WebKit. Keep the adjacent Effect Knobs and Pleat folders in place.

```sh
cargo test --locked --release --all-features
cargo build --locked --release --features studio,arrangement --bins
target/release/acid-pal-studio --self-check
npm --prefix player ci
npm --prefix player run chain
npm --prefix player run test:chain
python3 player/check_chain_pack.py player/dist/Pressure-Chain.zip \
  player/dist/Pressure-Ramp.zip player/dist/Pressure-Chain-05-12.zip
ACID_TEST_LOOPS=1 python3 player/check_chain.py
ACID_TEST_WEBKIT=1 ACID_TEST_LOOPS=1 python3 player/check_chain.py
```

The CLI can write a point and ramp from that point using the same Rust edits. The input must be unlocked. Each operation requires the current revision and a new filename.

```sh
target/release/acid-pal automate compositions/ap-001/pressure-evolution.json point.json \
  --expect 0 --first 1 --cutoff 140 --decay 145 --accent 0.80
target/release/acid-pal automate point.json sweep.json --expect 1 --first 1 --last 5 \
  --cutoff 920 --resonance 0.92 --env-mod 0.54 --decay 510 --accent 0.99
target/release/acid-pal render sweep.json sweep.wav --evolution
```

The Linux release suite passed 141 Rust tests. The default run skipped 12 tests requiring JACK. All 16 player tests and seven Chain Studio tests passed. A stale revision and an existing destination were both rejected. All 19,358,895 bytes of the 12 Phase 1 reference files matched. The entire Phase 3.6 Pressure Chain ZIP also matched byte for byte.

A separate clean build with cached dependencies reproduced the same HTML, scores, take, MIDI, WAVs and ZIPs. Chromium 156 and Linux WebKit 26.5 exercised the studio at 390, 820 and 1180 pixels wide. Both browsers recorded the accepted cue order, saved and reopened the take, replayed it and downloaded the expected loop. Both edited points and ramps, undid and redid the ramp, repeated the selection across its boundary and stopped it.

The short functional Chromium test counted one underrun during recording at a 256-frame request, zero on replay at 512 and zero on a four-bar buffered pass at 512. The WebKit test used 128-frame blocks for both live requests and exposed no underrun counter. Treat these as functional checks. Other build and test processes were active.

The Rust CLI independently verified both example loops against their complete source renders. Every 24-bit sample between the 96-frame tapers matched. Both endpoints were zero, and MIDI bytes, sample counts and bar markers matched. The fractional timing test also compared every quantized preview sample with its WAV. FFmpeg measured Pressure Ramp at −20.1 LUFS integrated and Pressure Chain 05–12 at −20.0 LUFS. Both measured −0.9 dB true peak.

### Isolate the engine and display

Run each measurement on an otherwise idle machine, separately from builds and the functional browser tests. The browser harness injects its controls at test time and uses a fresh page for every pass. It never needs a server or a network connection.

```sh
python3 player/check_chain_isolation.py player/dist/ACID-PAL-Chain.html timing.json \
  --periods 512 256 --modes engine panel clock full loop
bash tools/check-jack.sh --chain-buffered 512
bash tools/check-jack.sh --chain 512
bash tools/check-jack.sh --chain-buffered 256
bash tools/check-jack.sh --chain 256
```

Each Chromium pass covers the same 40 seconds of Take 01 at 48 kHz. **Engine** runs the actual synth, recorder interface and meter requests while suppressing intermediate display updates. **Panel** drives the display from the engine's recorded telemetry using a silent worklet. **Clock** runs that silent worklet with display updates suppressed. **Full** runs the shipping Replay path. **Loop** measures one full revolution of the buffered Listen path after preparation. In the first four cases the audio graph processed 15,000 blocks of 128 frames each. Loop uses the browser buffer source and has no worklet block count.

After stopping, **Timing** downloads the last 32 passes. It reports requested latency, device API latencies, actual worklet blocks, rendered length and underrun counts where available. In a buffered pass, `rendered_frames` is the length of one loop and `context_frames` is time played in audio context frames. An unavailable counter is recorded as `null`.

The JACK script exits unsuccessfully on client xruns, missed render deadlines or server overruns. **Buffered** prepares the same performance with all cues and movements before activating the client. The callback then copies the corresponding samples. The live test synthesizes the performance in the callback. Both compare every captured sample with an independent 128-frame replay after deactivation.

### Browser measurements

The arrows compare the Phase 3.6 page with Phase 3.7 on Chromium 156.0.8078.79 on the same Linux guest. Each cell represents one pass per build. Buffered Listen is new. The 512-frame request produced a reported base latency of 512 frames. The 256-frame request produced **481 frames**. Neither value establishes a hardware buffer size.

| Request | Mode | Underruns | Main thread tasks ≥50 ms | Current underrun time (ms) | Guest CPU steal time |
| --- | --- | --- | --- | --- | --- |
| 512 | Engine | 2 → 9 | 0 → 0 | 96.0 | 1.51% |
| 512 | Panel | 0 → 0 | 16 → 4 | 0 | 16.32% |
| 512 | Clock | 6 → 0 | 0 → 0 | 0 | 0.83% |
| 512 | Full | 4 → 1 | 33 → 7 | 10.7 | 16.22% |
| 512 | Loop | 0 | 11 | 0 | 16.13% |
| 256 | Engine | 3 → 2 | 0 → 0 | 20.1 | 1.42% |
| 256 | Panel | 7 → 4 | 23 → 7 | 40.1 | 16.60% |
| 256 | Clock | 4 → 0 | 0 → 0 | 0 | 1.51% |
| 256 | Full | 1 → 3 | 19 → 13 | 30.1 | 19.09% |
| 256 | Loop | 0 | 11 | 0 | 16.85% |

During Full, long tasks fell at both settings. The live underrun counts moved in opposite directions. Engine recorded underruns even with intermediate UI updates suppressed. Buffered Listen reported zero during both revolutions. The two buffered results support using Listen for repeat auditions while the live timing target remains open.

Linux reports time that a virtual CPU spent waiting for the hypervisor as steal time. The table shows its share of total CPU ticks across the whole guest, including preparation, for the current page. These samples describe changing host conditions. They cannot explain individual audio gaps. The raw timing report includes the page hashes, requested and reported latency, counter changes and task durations.

### Rust without the panel

These are 60-second Linux JACK2 dummy driver tests in synchronous, non-real-time mode. The server could not lock its requested memory. The client rendered 2,880,000 frames per pass, including 35 pattern changes and 14,064 control movements. The 512-frame budget was 10.67 ms and the 256-frame budget was 5.33 ms. The server counts include startup and teardown.

| Scheduling | Frames | 99th percentile fill | Longest fill | Over budget | Longest callback gap | Gaps over two periods | Client xruns | Server xruns |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Default | 512 | 1.720 ms | 7.602 ms | 0 | 85.326 ms | 5 | 4 | 4 |
| Default | 256 | 0.748 ms | 3.324 ms | 0 | 65.267 ms | 10 | 22 | 22 |
| Pinned | 512 | 1.270 ms | 23.901 ms | 1 | 74.203 ms | 16 | 16 | 16 |
| Pinned | 256 | 0.528 ms | 8.059 ms | 3 | 90.145 ms | 57 | 58 | 59 |

**All four timing runs failed.** Replaying each capture with 128-frame blocks produced zero sample differences. That check measures sample values. The wall clock still showed late callbacks with no UI and ample render time on the default runs.

The pinned experiment set `ACID_JACK_SERVER_CPU=3` and `ACID_JACK_CLIENT_CPU=4` for the private test processes on this guest. Use Linux CPU numbers available to the test process if repeating this experiment. Leave the variables unset for default scheduling. Pinning increased missed deadlines here and is disabled by default.

### Same audio with synthesis removed from the callback

The second set of runs paired the buffered control with a fresh live pass at each period. All four used default scheduling. The Rust audio renderer was unchanged. These runs used the updated harness, which opens the client after any preparation and samples Linux CPU counters around the active interval.

| Callback | Frames | 99th percentile fill | Longest fill | Over budget | Longest callback gap | Gaps over two periods | Client xruns | Server xruns | Guest CPU steal time |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Buffered | 512 | 0.058 ms | 1.528 ms | 0 | 67.496 ms | 8 | 7 | 7 | 0.38% |
| Live | 512 | 1.358 ms | 15.628 ms | 1 | 100.985 ms | 7 | 7 | 8 | 0.75% |
| Buffered | 256 | 0.036 ms | 1.958 ms | 0 | 112.421 ms | 7 | 9 | 9 | 0.67% |
| Live | 256 | 0.740 ms | 3.305 ms | 0 | 41.323 ms | 21 | 27 | 27 | 1.10% |

**The zero-xrun target remains open at both periods.** The four replays matched every sample. Every buffered callback finished within budget, yet the server and client still missed cycles. Removing display work and synthesis was insufficient on this guest. A live 512-frame callback also exceeded its deadline. These runs cannot establish how often either cause occurs on a physical output.

Use the WAV downloads for a fixed render, or **Listen** to audition a selection without performing live synthesis. For timing acceptance, repeat the buffered and live pairs on a host with real-time audio scheduling, then measure the actual interface at 48 kHz. Keep physical output, hardware TB-303 comparison and external MIDI timing open. Native Mac work remains deferred.
