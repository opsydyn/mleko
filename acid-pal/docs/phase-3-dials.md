# Phase 3.4 · ACID PAL native voice panel

This guide records the five-dial milestone. The [current native panel](phase-3-performance.md) adds a transport, sequencer and recorder, and includes the keys in the Tab order.

On a Mac, open **ACID PAL.app** and press **⌘K**. The floating panel and the main window's embedded web controls play and record one Rust voice. The standalone HTML players still have separate sessions.

## Try it with Pressure Evolution

1. Start with the level low. Click **Play** in the main window. Both rows follow the score. Play through a bar change to see the automation.
2. Turn **Resonance** in the floating panel. Its button changes to amber **HOLD** in both windows. Change **Env Mod** in the main window and check that resonance stays held.
3. Click **HOLD** under resonance to return just that dial to the score. Click **AUTO** under any dial to freeze its current value. Hiding and reopening the window keeps these choices. **Reset** in the main window releases all five.
4. Press **Esc**, then **R** in the main window. Record a short pass using both windows. Press **Esc** to finish. Use **T** in the main window to replay. Live changes over replay are temporary. The previous holds return when replay ends. Use **Save Take** or **WAV** to keep the result.

| Control | Range | Half travel |
| --- | --- | --- |
| Cutoff | 40–6,000 Hz | 490 Hz |
| Resonance | 0–100% | 50% |
| Env Mod | 0–100% | 50% |
| Decay | 60–1,500 ms | 300 ms |
| Accent | 0–100% | 50% |

**In the floating panel**, click a dial or press **Tab** or **Shift Tab** to select it. The focused label turns green. Drag vertically or use the wheel, arrows or Page Up and Page Down. Hold **Shift** for smaller changes. **Home** and **End** select the limits. Double-click returns to the minimum. **Space** and **Return** toggle the selected hold.

**In the main window**, **Space** starts or stops playback. **Esc** stops from either window. Press **⌘T** after a complete pass to copy its timing report.

## Build on macOS

The downloadable development app targets Apple Silicon and macOS 13 or later. It was cross-built on Linux and signed ad hoc. Apple has not notarized it. If Gatekeeper blocks launch, keep protections enabled and build locally with Xcode Command Line Tools, current Rust, Node and npm. From the extracted distribution folder run

```sh
cd source/acid-pal
bash tools/build-studio.sh
```

The script builds both panels, signs the local app and checks the signature. It runs `--check-dials` to turn and release all five controls through Apple's JavaScriptCore bridge, then `--self-check` to compare the audio offline. Neither check opens an audio device. The [studio guide](phase-3-studio.md) covers prerequisites and the [design decision](adr/0028-native-dials.md) explains the shared controls.

## Verification

Run the [studio tests](phase-3-studio.md#verify-the-build) with the `studio` feature. For all optional Linux backends install the JACK development packages and run `cargo test --locked --release --all-features`. The private JACK tests require a dedicated server and run separately.

On Linux, Chromium and WebKit exercised the embedded web panel against Rust on a private ALSA null output. A second JavaScript context ran the native bundle with simulated input. Both passed edits in each direction, a held zero, stale notifications, per-control release, Reset and restoration of all five holds after replay. The recording test saved 11 sample-timed changes at 256 frames, reloaded them, replayed at 512 and compared the exported WAV with an independent command-line render. The files matched exactly. A separate headless JavaScriptCoreGTK test exercised all five controls without a DOM.

Decay at both endpoints was tested at 44.1, 48 and 96 kHz. The conversion back to milliseconds previously put valid limits slightly outside the allowed range. The regression test now captures the readout as a manual target before and during playback.

For a repeatable audio comparison, run

```sh
cargo test --locked --release --features studio --bin acid-pal-studio shared_control_timing -- --nocapture
```

The test sends identical gestures across all five controls. One run uses the web protocol throughout. Another splits them between the direct native session API and the web protocol. All four combinations at 512 and 256 frames produced byte-identical takes and stereo samples for 3,517 moves over the full 2,880,000 frames at 48 kHz. During the initial offline comparison one split-input block at 256 took 5.357 ms against a 5.333 ms budget. Offline wall times include scheduling delays and cannot measure device overruns.

## Paced recording

Run these independently on an otherwise idle Linux system. Each launches its own JACK2 dummy server and returns a failing status if it detects xruns.

```sh
bash tools/check-jack.sh --studio 512
bash tools/check-jack.sh --studio 256
```

| Frames | Recorded changes | JACK xruns | Fills over budget | Longest fill | Longest callback gap | Different replay samples |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 512 | 5,936 | 2 | 0 | 8.584 ms | 31.615 ms | 0 |
| 256 | 5,949 | 12 | 2 | 27.994 ms | 44.020 ms | 0 |

These one-minute runs used JACK2 1.9.22 in synchronous non-real-time mode in a Linux cloud guest. Every 20 ms the control thread requested a turn or release through each input, cycling across the five controls. The callback filled a preallocated stereo capture. After deactivation, replay at 128 frames matched that capture exactly. Sample equality cannot detect gaps in wall time.

**Both timing checks failed.** This test used no physical device and drew no windows. The numbers cannot establish Mac performance or isolate the source of the xruns. Keep Phase 1 timing, physical MIDI and TB-303 validation open.

## Mac checks still open

The native images are previews generated from the AppKit faceplate drawing code. A physical Mac is needed to check actual launch, graphics, keyboard focus, VoiceOver, drag capture and Core Audio. Repeat the [device protocol](phase-3-studio.md#measure-on-a-mac) with the native panel closed and open, including Record and Replay. Keep the requested and actual periods, device, sample rate and timing report for each pass.
