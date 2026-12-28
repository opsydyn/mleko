# Conductor mixer integration

Conductor reuses the public `Knob`, `Fader` and `PushButton` components of `@opsydyn/effect-knobs`. No changes to the shared package are needed. Keep that package focused on audio hardware. Use Effect UI or local components for general interface elements such as editors, file pickers, dialogs and navigation.

## How the controls work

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
```

The build runs strict TypeScript checking and [esbuild](bundle.mjs) with the production and source export conditions. It verifies that all three control modules were bundled and embeds dependency notices in `controls.js`. Keep the generated bundle and checksum file together. The Python checks require Playwright and Chromium.

## Dependency sources

- `vendor/effect-knobs.tgz` contains the unmodified package sources, manifest, README and licence from `packages/effect-knobs` at Mleko revision `d35ad6dc37ab91eb43920c0b38f8c89fc35b9ee7`. The archive omits unit tests. The package is version 0.1.0.
- `vendor/pleat-core.tgz` and `vendor/pleat-ui.tgz` are the repository's verified Pleat 0.2.0 archives at revision `a732e0b1a264ea45f9e538d51ee2aa1c29842e09`.
- [package-lock.json](package-lock.json) pins Effect 4.2.1, Foldkit Viz 1.0.1 and the build tools. The peer override in [package.json](package.json) follows the Effect Knobs fixture for Pleat's legacy `@effect/ui` peer name.
