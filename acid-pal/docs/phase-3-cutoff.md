# Phase 3.3 · Two windows, one cutoff

This guide records the cutoff trial at revision `384e863`. The current [Phase 3.4 panel](phase-3-dials.md) and its test commands exercise all five controls.

Open **ACID PAL.app** and press **⌘K**. The floating cutoff controls the same Rust voice as the Effect Knobs panel in the main Mac window. Both work offline. Standalone browser players have their own sessions.

## Try it

1. Start at low volume. In the main window, press **Space** to play Pressure Evolution. Watch both cutoff displays follow the score.
2. In the floating window, drag vertically. Hold **Shift** for fine changes. Try the wheel, arrows, Page Up and Page Down. Home and End select 40 and 6,000 Hz. A double-click returns to 40 Hz.
3. Move resonance in the main window. Your cutoff should stay held. Turn the main cutoff and check that the floating dial follows. Click **HOLD** in either window to return cutoff to automation. **AUTO** holds the current value. In the floating window, **Space** or **Return** toggles this button.
4. Press **⌘K** to hide or reopen the panel without clearing a hold. **Reset** in the main window releases all five controls. **Esc** stops the instrument from either window.
5. In the main window, press **R** to record. Move both dials and release cutoff. Stop, then press **T** to replay. Edits made over replay are temporary. Use [Save Take and WAV](phase-3-takes.md) to keep the recorded performance.

## Build

From the ACID PAL Cargo directory on macOS 13 or newer, run `bash tools/build-studio.sh`. See the [Mac prerequisites](phase-3-studio.md#build-on-a-mac). The script installs the separate `player/native` lockfile and packages the JavaScriptCore program, logo and licenses with the web panel. Keep the app bundle intact.

The [host decision](adr/0027-native-cutoff.md) documents how the native component uses Effect Knobs through a single AppKit view. The drawing preview is generated from the faceplate geometry. System fonts, title bar and event handling require checking on a Mac.

## Verification

The [studio checks](phase-3-studio.md#verify-the-build) include the packaged native module and a test bridge to Rust. Linux Chromium and WebKit passed bidirectional edits with simulated input, independent holds, late notifications, Reset, recording at 256, replay at 512 and identical WAV exports. The headless tests also cover a gesture crossing a score change, Shift, minimum detent, clamp, scale marks and readout.

For a deterministic comparison on Linux x86-64, run

```sh
cargo test --locked --release --features studio --bin acid-pal-studio shared_control_timing -- --nocapture
```

Each run recorded the same 3,516 changes over 2,880,000 frames of Pressure Evolution at 48 kHz. The web case sends all turns via the JSON protocol. The split case sends cutoff directly to the session and resonance via JSON. The stereo f32 samples and serialized takes matched byte for byte across both input paths and buffer sizes.

| Input | Frames per block | Blocks over budget in three runs | Longest fill |
| --- | ---: | ---: | ---: |
| Web | 512 | 2 / 16,875 | 14.619 ms |
| Split | 512 | 1 / 16,875 | 46.840 ms |
| Web | 256 | 3 / 33,750 | 9.984 ms |
| Split | 256 | 0 / 33,750 | 5.172 ms |

These are offline wall times around the renderer. They include scheduler interruptions and exclude UI work. The budget is 10.667 ms at 512 and 5.333 ms at 256. This test alone cannot detect device underruns or establish that one input path is faster.

## Paced recording

On Linux with JACK2 and its development files, run each command independently. Each starts a private, synchronous, non-real-time dummy server with no physical ports. Failures return a nonzero status. The `jack_studio` record precedes the assertions.

```sh
bash tools/check-jack.sh --studio 512
bash tools/check-jack.sh --studio 256
```

The clocked callback fills a preallocated stereo capture. The control thread sends cutoff and resonance gestures approximately every 20 ms. This exercises the shared session and studio recorder without drawing windows. After deactivation the test compares every captured sample with a replay in 128-frame blocks.

| Pass | Moves | JACK xruns | Fills over budget | Longest fill | Longest callback gap | Different replay samples |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 512 | 5,924 | 9 | 1 | 11.663 ms | 96.067 ms | 0 |
| 512 repeat | 5,933 | 21 | 2 | 31.772 ms | 126.591 ms | 0 |
| 256 | 5,948 | 28 | 2 | 26.379 ms | 82.291 ms | 0 |

JACK2 1.9.22 on the Linux cloud guest reported missed cycles at both sizes. Each pass completed the full 60 seconds of audio at 48 kHz. Every captured sample matched replay. That comparison cannot detect interruptions in wall time. Keep both buffer sizes open. The first 512-frame shell wrapper changed during the run and reported a parsing error after the measurement. The repeat used a fixed copy of the script. Both results are retained.

These tests ran without real-time scheduling or a physical device. [Earlier server-only controls](phase-2-acceptance.md#transport-measurements) also showed missed cycles. The results do not isolate the cause of individual xruns or measure GUI overhead on macOS.

## Mac checks still open

The Apple Silicon app was cross-compiled and signed ad hoc on Linux. A clean build reproduced the signed application byte for byte. Static verification checked its architecture, minimum version, linked libraries, code pages and sealed resources. Local launch, Apple signature verification and notarization remain separate.

On a Mac, run the [physical protocol](phase-3-studio.md#measure-on-a-mac) at 512 and 256 with the floating window closed, then open. Capture **⌘T** after each complete Play, Record and Replay. Compare actual frame counts, overloads, gaps and audible dropouts. Test a fast change of focus during a drag, release on both panels, hide and reopen, VoiceOver adjustments, Escape during playback and an unsaved take on quit. Keep Phase 1 xrun, TB-303 and hardware validation open.
