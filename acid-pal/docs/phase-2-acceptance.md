# Phase 2 acceptance

## What to listen for

Open **ACID-PAL-Agent-Review.html** locally, start at low volume and press **Play**. The first eight-bar loop starts at bar 29 of Pressure Evolution with the preceding filter and envelope history intact. Alternate **A** and **B**. Press **1** for Glide, **2** for Lift or **3** for Punch. Use **L** to hear the full minute. The original and all three proposals share the first 28 bars.

Glide connects notes while shortening the downbeat. Lift changes the octave jump on step 7. Punch puts accents on steps 4, 8 and 12 against shorter gates. Listen to the approach to bar 36 and the return to bar 29. Main stays at revision 0 until a human chooses **Approve** and **Merge**. Save a ZIP before leaving the session.

## Reproduce the offline checks

Run from the folder containing Cargo.toml. The reference build uses Rust 1.101.0 on Linux x86-64, Node 24.22.3 and Python 3.12. Keep the sibling Effect Knobs and Pleat packages in place. The live feature needs the host audio development libraries, including ALSA on Linux. Use a Python virtual environment and an installed Chromium on PATH or set `CHROMIUM` to its executable.

```sh
rustup target add wasm32-unknown-unknown
python3 -m pip install mcp==1.29.0 jsonschema==4.26.0 playwright==1.62.0
npm --prefix player ci
python3 tools/check_phase2.py --out renders/acceptance
```

For the Linux reference run add `--jack` with the JACK development libraries installed. This compiles both backends in separate Rust test runs. All browser tests use temporary, muted Chromium profiles and intercept requests locally. No test in this command opens an audio or MIDI device. Device tests marked ignored stay outside the offline result.

Use an unused output path. The suite leaves a machine-readable `report.json`, per-command logs, the newly generated studio in `studio/`, the unapproved MCP project in `branches/`, and native MIDI exports in `MIDI/`. The `two-bar/` and `replay/` directories and the browser test ZIPs contain disposable test decisions. Never use them as a record of the musician's choice.

| Check | Evidence |
| --- | --- |
| Frozen Rust engine | [12 files](../tests/parity-v1.sha256) for scores, transformations, timing, MIDI and four raw WAVs |
| Three-way merge | [17 files](../tests/branches-v1.sha256) for the original two-bar project, history, scores and raw renders |
| MCP review | [35 files](../tests/review-v1.sha256) from Phase 2.5 including nine edits and forks, the review packet, four raw renders and twenty device MIDI files |
| Studio | TypeScript, Rust WebAssembly, the actual Effect Knobs controls, synchronized switching, loop start, approval reset, stale input, locks, full history, silent scores and export |
| Native replay | Reopen all three exported journals independently. Compare the musical diffs and projected scores. Preview, approve, reject stale approval, then restore and compare the audio and MIDI to main. Compare the browser's Punch merge and restore records with native records. |

The three manifests contain 64 files. Preserve each reference when changing implementation languages or compiler settings. A difference on another host requires investigation. See the [byte comparison rules](adr/0018-rust-reference.md) and [approval decision](adr/0024-review-acceptance.md).

## Offline result

The Linux reference run with `--jack` passed all 21 checks. The all-features command passed 109 tests and left 10 live tests ignored. A separate portable binary run passed four tests. The 16 player tests and nine Core Audio report tests passed. Rust formatting, Clippy for both backends and the Apple Silicon type check also passed. The Apple Silicon check did not run the app on a Mac.

The three reference sets matched all 57,957,045 bytes. The browser and native 24-bit samples agreed for all 11,520,000 positions across the four one-minute takes. All three reviews had the same changed bars, 29, 30, 33 and 36. Restoring each approved copy produced the original audio and MIDI. No test changed the main revision of the MCP project.

FFmpeg EBU R128 measured the actual full-length WAVs exported by the browser at −22.005 LUFS each, with the highest true peak at −3.11 dBTP. The [separate listening reel](phase-2-mcp.md) uses trimmed and independently matched excerpts. These measurements were made separately from the automated suite.

## Transport measurements

Measured independently from the offline suite using JACK2 1.9.22 in synchronous, non-real-time dummy mode on a Linux x86-64 cloud guest at 48 kHz. Each period had a separate private server. The guest had no sound device and a real-time priority limit of zero. Both runs failed the timing requirement.

| Period | Sender xruns | Server timer xruns | Longest callback gap | Longest fill | Callbacks over budget |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 512 frames | 15 | 23 | 128.726 ms | 0.779 ms | 0 |
| 256 frames | 22 | 34 | 84.193 ms | 2.165 ms | 0 |

Sender figures cover the full one-minute Pressure Evolution performance. Server totals also cover startup, clock-only compensation, disconnect and gaps between tests. Each graph delivered 2,880,000 identical samples and 4,962 correct MIDI packets at their expected frame positions, including 3,456 clocks. Receiver clock phase finished 874.147 ms late at 512 frames and 360.892 ms late at 256. Wall-clock delays persisted despite correct sample order. The CPU quota throttle counters did not increase during either run. These figures cannot establish the cause of the scheduling delays or predict hardware performance.

On the same guest two additional 85-second server-only runs recorded 13 timer xruns at 512 frames and one at 256. No clients were connected. This establishes that JACK missed cycles even without the instrument. The controls ran at different times from playback and cannot isolate a per-client xrun count.

To reproduce, use two single-pass runs on an otherwise idle Linux host. Keep stdout and stderr together. The shell checks return nonzero on server xruns. Run both even if the first fails.

```sh
mkdir -p renders/timing
bash tools/check-jack.sh --perform 512 > renders/timing/perform-512.log 2>&1
bash tools/check-jack.sh --perform 256 > renders/timing/perform-256.log 2>&1
python3 tools/report_transport.py renders/timing > renders/timing/measurements.json
bash tools/check-jack.sh 512 idle > renders/timing/idle-512.log 2>&1
bash tools/check-jack.sh 256 idle > renders/timing/idle-256.log 2>&1
```

The report command fails if either run is incomplete, if audio or MIDI checks fail, or if server errors, sender xruns, missed fill deadlines or callback gaps over two periods occur. Run `python3 tools/test_transport_report.py` to test the parser with synthetic inputs. The [transport guide](phase-2-transport.md) includes earlier measurements and server-only controls.

## Open checks

- Repeat on a real-time-capable host and complete the [Mac playback and clock checks](phase-2-transport.md#measure-on-a-mac) at 512 and 256 frames. Verify simultaneous output by recording the physical return.
- Confirm T-8, S-1 and TR-6S behavior on the devices, including note priority, slides, accent response, clock and stop cleanup. The programmed mappings and MIDI files are tested offline.
- Collect a human listening decision and retain the Phase 1 TB-303 hardware comparison as open. Byte parity establishes repeatability of this engine. Authenticity requires listening and hardware evidence.
