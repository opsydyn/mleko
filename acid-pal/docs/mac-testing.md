# Test ACID PAL on a Mac

The **Mac app** runs the Rust voice and recorder on Core Audio. It has a WebKit window and a native Effect Knobs panel. **Chain Studio** runs separately in a browser and includes the Astra 6.3 repertoire, live duets and version comparisons. You can have both open. Start with one playing at a time to measure timing.

## Build and launch

Use macOS 13 or newer with Xcode Command Line Tools, current stable Rust, Node 24 and npm. From the monorepo root, run

```sh
bash acid-pal/tools/build-studio.sh --open
```

The app builds for your local architecture. Keep the adjacent monorepo folders for Effect Knobs and the two Pleat archives. The initial build downloads locked dependencies. Each successful build prints a new path under `acid-pal/target/studio/`. Omit `--open` to leave the app closed. The build signs locally, verifies the signature, checks JavaScriptCore controls and compares audio offline at 512 and 256 frames.

## Measure the desktop app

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

## Try Astra 6.3

With the Countercurrent demo pack, open **Chain-3.60.html** in a current browser. Select **History → Load Pick** and choose **Repertoire.history.json**. Close History. Enable **Use Memory**, then **Rec → Live Evolve → Direct → Space → Memory → Develop → Keys**. Leave bars 4–6 clear to hear the opening exchange. For a side-by-side audition, use **Open** on **Countercurrent-Dialogue.history.json** and press **Play A/B**. See the [listening map](phase-3-60.md).

To build Chain Studio from source with the standard demo, run the following from the repository root. To start on Countercurrent instead, set `ACID_PAL_COUNTERCURRENT` to the absolute folder containing the demo's `Starter.json` before the build.

```sh
rustup target add wasm32-unknown-unknown
npm --prefix acid-pal/player ci
npm --prefix acid-pal/player run chain
open acid-pal/player/dist/ACID-PAL-Chain.html
```

Use the browser's **Timing** export for this session. The Mac app's ⌘T report covers its own audio engine only.
