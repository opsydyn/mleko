# Phase 3.1 · ACID PAL on macOS

The desktop studio plays one monophonic Rust Evolution voice through the Mac's default Core Audio output. AppKit hosts the Effect Knobs panel in WebKit. It works offline and opens without starting the device. The [design decision](adr/0025-native-studio.md) covers the clock, callback and host boundary.

The [Phase 3.5 native performance panel](phase-3-performance.md) shares the embedded panel's voice, transport, playhead and recorder. Press **⌘K** to show or hide it. The native panel also edits the steps shown in the web roll. Keyboard shortcuts below assume the main window has focus.

## Play a line

1. Start with low monitoring volume. Open **ACID PAL.app**, leave **512** selected and press **Play** or **Space**. Pressure Evolution plays once, 36 bars at 144 BPM with 52% swing. The meter reads the synthesized output before the system volume control. The roll shows the current pattern, note lengths, accents as dots and slides as links.
2. Turn **Cutoff**, **Resonance**, **Env Mod**, **Decay** or **Accent** to take over that control. Use the arrow keys on a focused dial for small moves. **Auto** holds the current value. **Hold** releases it back to the moving score. **Reset** releases all five at once. Automation keeps running underneath.
3. Use **Stop** or **Esc** to fade out. **Play** starts again at bar one with your holds intact. Choose saw or square, a different buffer request or another score while stopped. **Evolution** restores the built-in score and its controls.
4. To play a Phase 2 proposal, extract its ZIP and use **Open File** on `scores/preview.json`. Use `scores/main.json` for the original. The changes in Glide, Lift and Punch occur in bars 29, 30, 33 and 36. The studio plays raw synth output. Use [Agent review](phase-2-mcp.md) for level-matched switching, approval and merge.

The picker accepts a local UTF-8 ACID PAL score with a `.json` extension up to 1 MiB. The same picker opens [studio takes](phase-3-takes.md) up to 8 MiB. A review packet or a branch journal is a different document. Opening a score keeps its revision and lock state. Recording stores a separate performance. Nothing writes to the project or sends MIDI.

## Build on a Mac

Target macOS 13 or later with an up-to-date system WebKit. Install Xcode Command Line Tools, current stable Rust and Node with npm. The cross-build used Rust 1.101.0 and Node 24.22.3. Keep the adjacent `packages/effect-knobs` and `vendor/pleat` folders. The first dependency install may require network access. From the directory containing Cargo.toml run

```sh
bash tools/build-studio.sh
```

The script builds the panel, compiles the host for the local architecture, creates a new bundle under `target/studio/`, signs it locally, runs Apple's strict signature check and compares the audio offline. Open the path it prints. The HTML inside the app is an embedded resource and requires the native bridge.

The downloadable development build targets Apple Silicon. It was cross-linked on Linux and signed ad hoc without a Developer ID or notarization. Gatekeeper may block it. In that case build locally from source. Keep macOS security settings enabled.

## Verify the build

Run the following checks on a development machine with audio development libraries, including ALSA on Linux.

```sh
cargo test --locked --release --features studio
cargo build --locked --release --features studio --bin acid-pal-studio
target/release/acid-pal-studio --self-check
```

The last command never opens a device. At 48 kHz it renders the full minute into interleaved stereo and compares both channels bit by bit with the Rust Evolution transport in 128-frame blocks. The Linux x86-64 run matched all 2,880,000 frames per pass at both 512 and 256. Other tests cover 44.1 and 96 kHz, odd block sizes, a stalled display queue, multichannel silence, callback allocations, invalid commands, picker recovery, control smoothing and swing boundaries.

For the Linux panel test install Python Playwright, Chromium and optionally Playwright WebKit. Build the release executable above with the `studio` feature alone. Run

```sh
npm --prefix player ci
npm --prefix player/native ci --ignore-scripts
npm --prefix player run studio
npm --prefix player run test:native
python3 player/check_studio.py
ACID_TEST_WEBKIT=1 python3 player/check_studio.py
```

Set `CHROMIUM` to an executable path if needed. Set `ACID_TEST_SCORE` to a Phase 2 preview score to exercise that import. The harness routes the local page's messages to the Rust host through a test adapter, disables Web Audio and uses a private ALSA null device. It checks both periods, saw and square, five controls, rapid Reset and Stop, file errors and a full pass. The virtual device runs faster than real time. Its timing counts cannot assess a Mac. The native picker, keyboard menu and WKWebView bridge still require a Mac.

## Measure on a Mac

Use the system default float32 output at 44.1–96 kHz. A multichannel interface gets sound on the first pair only. A fixed-size request can affect other applications sharing the device. Use an idle output. If the driver rejects a size or the host reports a mismatch, keep that result with the device configuration.

1. Start with the unmodified Evolution demo and saw oscillator. Let one pass reach **Complete**. Choose **ACID PAL → Copy Timing Report** or press **⌘T** before starting another run. Paste the JSON into a local note. Record the Mac model, OS version, interface and driver separately.
2. Repeat at 256. Then make a second pass at each size while moving the dials. Test **Esc**, opening a Phase 2 score, output loss, recovery and closing the window separately. Keep interrupted reports separate from complete runs.
3. Compare actual minimum and maximum frames with the request. Both should match. For a full minute at 48 kHz expect 2,880,000 rendered frames, 5,625 callbacks at 512 or 11,250 at 256. At another rate use 60 times the rate, rounding the callback count up after division. The display follows the latest processed frame. Device latency and display refresh affect what you see.

| Report field | Meaning |
| --- | --- |
| `phase` | Ready, playing, stopping, stopped, complete or fault. Only complete represents a full pass. |
| `reported_xruns` | Overloads reported by the driver to CPAL. Some drivers may miss events. |
| `over_budget`, `max_fill_us` | Blocks whose renderer exceeded their audio duration and longest measured render in microseconds. |
| `gaps_over_2x`, `max_gap_us` | Callback start gaps longer than twice the preceding block duration and longest observed gap in microseconds. |
| `rt_denied` | The backend reported a real-time priority denial. |

Retain failures even if no glitch was audible. Investigate missed blocks, nonzero counters, priority warnings, drift or audible breaks before clearing a buffer size. The [earlier JACK failures](phase-2-acceptance.md#transport-measurements) remain open. The [combined MIDI and audio check](phase-2-transport.md#measure-on-a-mac) is separate. Repeat with the [recorder](phase-3-takes.md) and [native performance panel](phase-3-performance.md) active. Physical TB-303 comparison and MIDI device testing also remain open.
