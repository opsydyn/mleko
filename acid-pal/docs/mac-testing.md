# Test ACID PAL on a Mac

Testing a pull request from a clean checkout? Follow the [Mac agent handoff](mac-agent-handoff.md) for revision checks, a repeatable test matrix and the report template.

The Mac app includes **Chain Studio** for Astra 6.3 and a separate performance session. Both use Effect Knobs. Run one transport at a time. Lower the monitor level before starting.

## Build and launch

Use macOS 13 or newer with Xcode Command Line Tools, current stable Rust, Node 24 and npm. From the monorepo root, run

```sh
bash acid-pal/tools/build-studio.sh --open
```

The app builds for your local architecture. Keep the adjacent monorepo folders for Effect Knobs and the two Pleat archives. The initial build downloads locked dependencies and adds the wasm32-unknown-unknown target via rustup when needed. Build from a logged-in desktop session. Each successful build prints a new path under `acid-pal/target/studio/`. Omit `--open` to leave the app closed. The build signs locally, verifies the signature, checks JavaScriptCore controls, compares audio offline at 512 and 256 frames and opens a temporary Chain window to test the actual WebKit bridge without audio. A storage warning means you should rely on explicit file saves.

## Jam in the Mac app

1. Press **⌘J** for **Open Chain Studio — Astra 6.3**. Countercurrent opens on a fresh session. The main performance window and its **⌘K** panel continue to share their own score.
2. In **Duet Mix**, select **Jam with Astra · Rec + Keys**. Wait for Keys to light. Play **A S D F G H J K**. Use **Shift** for accents and overlap notes for slides. Leave space for a reply. Try changing the two voices independently.
3. Press **Esc** to stop. Replay and **Save Take** under a new filename. Mark favourite bars while recording, or set In and Out on complete recorded bars afterwards. Use **Play A/B** and switch A or B. Use **History → Save History** to preserve versions and decisions.
4. For a controller instead, begin from an unlocked score without a loaded take. Choose **Rec → Live Evolve → Direct**, optionally **Space → Memory → Develop**, then **MIDI In**. Select the intended source and press **Arm**. Check notes, accents, overlapping notes, Off and unplug while holding a note. No port should reopen automatically.
5. For the saved repertoire demo, choose **History → Load Pick** and select **Repertoire.history.json** from the kit. Enable **Use Memory** and close History. Choose **Jam with Astra** and leave bars 4–6 clear to hear saved bar 9 call and bar 49 respond. For a ready-made comparison, use **Open** on **Countercurrent-Dialogue.history.json** and press **Play A/B**. See the [listening map](phase-3-60.md).

## Measure Chain Studio

Select **512** while stopped. Play the whole score, then try a recording with keys, slides, overlapping dial movements and the journal panel visible. Stop, save the take and replay at **256**. Repeat each workload at the other setting. Press **⌘T** with Chain Studio focused to copy the last 32 passes or use **Timing** to save JSON. Save before closing. Capture any audible glitch with the bar and time.

For each Core Audio pass, report the output device, macOS, Mac model, sample rate, requested frames, observed minimum and maximum frames, reported xruns, over-budget callbacks and gaps over twice the previous period. A device that supplies a different buffer has not passed the requested setting. A gap alone does not prove an audible dropout. See [3.61](phase-3-61.md) for limits. Loop, A/B and Buffer use Web Audio and cannot qualify a Core Audio pass.

## Measure the original performance window

1. Turn the monitor level down. Use the default output you want to test and stop other playback. Start with **Pressure Evolution** and **512**. Press Space and let the one-minute score finish. Press **⌘T** in the main window and paste the report into a text file before the next pass.
2. Press **⌘K** for the native panel. Record a pass while moving Cutoff, Resonance, Env Mod, Decay and Accent. Confirm that the other window follows. Save the timing report and the take, then replay it.
3. Select **256** while stopped and repeat. Keep the actual block size, sample rate, xrun count and any audible dropout time for each pass. Note the Mac model, macOS version, output interface and which panels were open.

For a separate short device check, quit the app, keep the output level low and run this from the repository root with Python 3. It plays two bars at each buffer size. It sends no MIDI. A nonzero result indicates a failed check. Keep the report even when a pass fails.

```sh
(
  cd acid-pal || exit 1
  export CARGO_TARGET_DIR="$PWD/target"
  python3 tools/check-coreaudio.py --evolution --score compositions/ap-001/line.json \
    --report "$HOME/acid-pal-$(date +%Y%m%d-%H%M%S).json"
)
```

The CLI plays a prepared score. The app test measures interactive playback and recording. Both matter. See [native controls](phase-3-performance.md) and [timing interpretation](phase-3-studio.md#measure-on-a-mac).

## Compare against the independent browser build

To build Chain Studio from source with the standard demo, run the following from the repository root. To start on Countercurrent instead, set `ACID_PAL_COUNTERCURRENT` to the absolute folder containing the demo's `Starter.json` before the build.

```sh
rustup target add wasm32-unknown-unknown
npm --prefix acid-pal/player ci
npm --prefix acid-pal/player run chain
open acid-pal/player/dist/ACID-PAL-Chain.html
```

Use the browser's **Timing** export for this session. Keep these measurements separate from the app's native passes.
