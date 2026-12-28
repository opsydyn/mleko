# Conductor deck and mixer integration

Conductor reuses the public `JogWheel`, `Knob`, `Fader`, `PushButton` and `Meter` components of `@opsydyn/effect-knobs`. No changes to the shared package are needed. Keep that package focused on audio hardware. Use Effect UI or local components for general interface elements such as editors, file pickers, dialogs and navigation.

## Decks

[decks.ts](decks.ts) mounts nine hardware elements per deck. A turntable follows the playback clock at 1.8 seconds per revolution. Four transport keys forward play, cue, loop and lead actions to the existing handlers. A mode key switches one vertical fader between tempo trim and semitones. Two Effect UI views pass the measured channels into the library's stateless Meter function. The previous mixer contributes 26 more elements.

On an active deck, the jog wheel previews a hand position and commits one seek on release. Releasing the wheel discards inertia so a selected cue stays put. Rapid keyboard nudges accumulate over 95 ms. The transport applies the relative offset at its scheduled replacement time, including the audio already queued. An ordinary waveform seek cancels pending jog input. Active fader drags update audio at most once per 160 ms to limit expensive changes to the playback schedule. Control readouts follow the hand immediately.

The [audio transport](../src/carbon-locked.mjs) combines manual tuning with the existing score at the input to the Blood/WASM pitch kernels. A single clamped offset applies to every stem of a deck, preserving relative phase. Percent trim uses the existing lead selection and stretch clock. The [key display](../src/carbon-keys.js) reports the combined result. Neither fader mode rewrites score automation.

Each dry and echo return meets at the deck output. A parallel channel splitter feeds two analyser nodes with no connection back into the output. Sampling a rolling 4,096-frame window at 44.1 or 48 kHz provides channel peaks for a logarithmic ladder. The library handles fall, peak hold and over timing. The display samples during animation frames, so a stalled foreground tab can miss short peaks between windows.

## Mixer

[controls.ts](controls.ts) uses `BrowserHost.mountEffect` from `effect/ui/html`. Every component has a stable key. Its events go through the corresponding existing input or button. The mixer and score remain the source of truth. The app calls `sync()` after edits and `balance()` to follow automation. Only changed props are sent back to the controls. A ResizeObserver measures fader travel when the layout changes.

The [host stylesheet](../src/carbon-hardware.css) provides sizing, spacing and public material tokens. Effect Knobs supplies the faces, indicators, keyboard behaviour, focus and accessible states. Once all controls have mounted, the underlying inputs and buttons leave the layout and tab order. The Effect scope finalizes on page exit. Only the Conductor target embeds this bundle. Its [player](../src/carbon-app.js) handles touch on the local Auto balance button after a fader drag.

## Build from source

The offline player is self-contained. A standard build without npm dependencies checks the included bundle and all of its versioned inputs against [bundle.sha256](bundle.sha256). To change the TypeScript integration, run these commands from the project root with Node 24 and npm. A clean install needs registry access or a populated npm cache.

```sh
cd hardware
npm ci --ignore-scripts --no-fund --no-audit
npm run build
cd ..
node tools/pack-carbon.mjs
python3 -B tests/conductor-hardware.py
python3 -B tests/conductor-touch.py
python3 -B tests/conductor-decks.py
python3 -B tests/conductor-performance.py
python3 -B tests/conductor-tune.py
python3 -B tests/conductor-meters.py
```

The build runs strict TypeScript checking and [esbuild](bundle.mjs) with the production and source export conditions. It verifies that all five hardware modules were bundled and embeds dependency notices in `controls.js`. Keep the generated bundle and checksum file together. The Python checks require Playwright and Chromium.

## Dependency sources

- `vendor/effect-knobs.tgz` contains the unmodified package sources, manifest, README and licence from `packages/effect-knobs` at Mleko revision `d35ad6dc37ab91eb43920c0b38f8c89fc35b9ee7`. The archive omits unit tests. The package is version 0.1.0.
- `vendor/pleat-core.tgz` and `vendor/pleat-ui.tgz` are the repository's verified Pleat 0.2.0 archives at revision `a732e0b1a264ea45f9e538d51ee2aa1c29842e09`.
- [package-lock.json](package-lock.json) pins Effect 4.2.1, Foldkit Viz 1.0.1 and the build tools. The peer override in [package.json](package.json) follows the Effect Knobs fixture for Pleat's legacy `@effect/ui` peer name.
