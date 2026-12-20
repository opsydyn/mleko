# Can Zecer’s renderer host Mleko?

13 December 2026. Local, headless feasibility check for the [Mac proposal](../adr/0035-mac-player.md). Mleko `6c6278e`, sibling checkout `zecer` at `4460f2b`. All experiments ran from temporary copies.

**Yes for a small screen. Keep the catalogue out of the view model.** The existing sample reached a native table node under Effect 4.2.1. Passing 50,000 rows at once took hundreds of milliseconds including runtime startup. This is enough to reject sending the full library on mount. It says little about the cost of a single selection or how well a window scrolls.

## Source checks

Paths in this table are relative to the Zecer checkout.

| File | Finding |
| --- | --- |
| `docs/adr/ADR-003-native-ui-renderer.md`, `spikes/renderer/RESULTS.md` | Zecer recorded native selection, form input and a host round trip with Effect 4.2.0. Its core has a separate agent client. |
| `apps/macos/src/app.ts`, `packages/ui-model/src` | The app separates screen logic from SwiftUI vocabulary. Host services are supplied at the shell. |
| `apps/macos/Sources/Zecer/ZecerApp.swift` | The delegate requests termination after the last window closes. |
| `vendor/effect-swiftui/PROVENANCE.md` | MIT, 0.6.0 at upstream `1eba3b7` with four local patches including host transport and the move to `effect/ui`. An upstream package alone would change this experiment. |
| `vendor/effect-swiftui/Sources/EffectSwiftUI/` | `EffectSwiftUISurface.swift` releases the runtime on disappear. `EffectSwiftUIRuntime.swift` decodes and checks the full rows property on the main actor. `DataTable.swift` binds one selected ID. `NativeViewRegistration.swift` supports custom native controls. |

## Compatibility check

On macOS 26.6.2 arm64, Swift 6.4.2 in Swift 5 language mode, Bun 1.4.4 and TypeScript 7.0.2, copy Zecer’s vendored adapter and the renderer spike’s `src` and `protocol` to an isolated directory. Resolve `effect` to Mleko’s installed 4.2.1 and retain `text-encoding-utf-8` 1.0.2. Use the vendor package’s self-referencing exports. No Zecer core or server runs.

- Type-check the adapter and sample with strict, exact optional properties, ES2023, DOM, bundler resolution and JSON imports. With Zecer’s unchecked index setting this passed. Enabling Mleko’s `noUncheckedIndexedAccess` reported TS2339 and TS18048 in `ts/style.ts` lines 60–61. Guard the indexed field before destructuring and use `rule?.type` for a missing definition. That temporary change passed strict checking.
- Bundle `src/app.ts` with Bun’s browser target, production condition, IIFE format and minification. The original build produced 340,276 bytes with one Effect root in the metafile. The guarded build produced 340,294 bytes.
- Compile the adapter’s Swift sources with a same-module console harness. Initialise `EffectSwiftUIRuntime` with the bundle and an inert host transport, inspect the tree for toolbar and table, then await the close callback. Both versions mounted and closed. Swift warned about a non-Sendable function conversion in `NativeDrawing.swift` line 21. Recheck isolation in a real target.

## Initial table cost

Replace only the sample view’s rows expression with synthetic rows. Give each an ID of `local#i` and four strings with track number, artist modulo 100, album modulo 400 and a fixed duration. Use the guarded adapter and optimised Swift build. In one process, start a fresh JS context per measurement. Rotate the first size each cycle. Repeat in a second process.

Time with `DispatchTime` from just before runtime initialisation through the first matching native table row count. This includes JS evaluation, row generation, serialisation, validation and tree construction. All counts were available synchronously. Close between measurements. Discard one cycle per process, then pool 10 samples per size from each. Values in milliseconds.

| Rows | Run 1 median | Run 2 median | Pooled median | Worst retained |
| ---: | ---: | ---: | ---: | ---: |
| 0 | 45.4 | 29.0 | 29.2 | 60.5 |
| 100 | 41.9 | 30.3 | 31.2 | 87.6 |
| 1,000 | 51.6 | 35.2 | 38.0 | 69.5 |
| 10,000 | 129.6 | 107.4 | 113.3 | 179.4 |
| 50,000 | 538.4 | 440.4 | 452.6 | 686.1 |

Run-to-run variation is substantial. The empty and 100-row cases overlap. Do not subtract them to estimate an individual row cost. No window was drawn, no RPC response was supplied and no audio played. Native interaction, accessibility, Swift-only comparisons, energy, file permissions and actual playback latency all remain open.

<details>
<summary>Samples in milliseconds, first value per line is the warm-up</summary>

```text
run rows   warm-up and ten retained measurements
1      0   33.880 26.810 33.665 47.320 58.929 48.078 43.385 50.246 60.451 26.323 29.086
1    100   27.387 24.575 28.247 50.940 87.620 54.668 39.419 52.554 44.368 31.392 27.795
1   1000   31.606 30.500 31.985 69.470 63.778 59.478 64.620 54.911 48.361 37.882 38.187
1  10000   93.536 92.206 92.849 95.915 163.864 169.765 179.439 166.420 142.123 117.073 109.557
1  50000   357.094 373.008 360.436 403.271 686.053 635.461 660.420 566.817 667.932 509.976 444.791
2      0   35.431 24.106 31.310 29.278 38.109 28.507 29.196 28.818 26.959 24.784 29.139
2    100   29.336 31.896 29.492 29.699 34.233 30.657 29.917 25.706 28.489 32.809 31.083
2   1000   37.215 36.205 34.078 39.211 35.315 42.492 39.176 34.586 33.637 35.084 34.959
2  10000   116.519 111.105 103.680 101.273 118.776 117.527 115.550 126.028 103.044 103.024 102.882
2  50000   463.671 441.805 493.147 461.220 460.455 460.481 438.925 398.961 399.026 404.425 394.571
```

</details>

## What changed upstream

13 December 2026. Source and release review. The timings above apply only to Zecer’s patched 0.6.0. None of these newer options was benchmarked here.

**Try upstream before forking.** [Effect SwiftUI 0.8.5](https://github.com/tanvesh01/effect-swiftui/releases/tag/0.8.5) shipped on 10 December. Its [package](https://github.com/tanvesh01/effect-swiftui/blob/0.8.5/package.json) accepts Effect 4.2 and its [view code](https://github.com/tanvesh01/effect-swiftui/blob/0.8.5/src/swiftui.ts) imports `effect/ui` directly. [Recent releases](https://github.com/tanvesh01/effect-swiftui/releases) added Finder drops, file picking, split panes, context menus and customisable toolbars. File selection still needs an app-owned policy for durable access.

The important addition for Mleko is [cancellable TypeScript calls](https://github.com/tanvesh01/effect-swiftui/blob/0.8.5/src/service.ts) to [Swift services](https://github.com/tanvesh01/effect-swiftui/blob/0.8.5/Sources/EffectSwiftUI/NativeServiceRegistration.swift). Test search and transport commands directly. The service returns one result. We still need a strategy for a skip from a media key or an automatic advance. Verify the packaged exports before relying on code generation.

The [Swift manifest](https://github.com/tanvesh01/effect-swiftui/blob/0.8.5/Package.swift) requires macOS 15 and adds Textual. The [surface](https://github.com/tanvesh01/effect-swiftui/blob/0.8.5/Sources/EffectSwiftUI/EffectSwiftUISurface.swift) still releases its runtime on disappear. [Row decoding](https://github.com/tanvesh01/effect-swiftui/blob/0.8.5/Sources/EffectSwiftUI/EffectSwiftUIRuntime.swift) still processes the full supplied array. The two [style lookups](https://github.com/tanvesh01/effect-swiftui/blob/0.8.5/src/style.ts) that needed strict guards are still present. Retest all three behaviours.

### Alternatives for the same listening test

| Candidate | What makes it useful | What would decide it for Mleko |
| --- | --- | --- |
| [Effect GPUI](https://github.com/utopyin/effect-gpui) | The project reports tests with Effect 4.2.1 and Bun 1.4.4, shared atoms across windows and a hidden native check. [GPUI Shell](https://gpui-kit.com/shell/) allows an embedded Rust host. | First Swift-free trial for a bespoke player. Check the cost of rebuilding descriptions and JS callbacks while scrolling. Prove focus, table selection, accessibility and macOS integration before choosing it. |
| [Effect Rune](https://github.com/just-be-dev/effect-rune) | QuickJS has a dedicated thread. The Rust host accepts custom views and streaming services. | Strong candidate for a busy instrument display. Its [virtual list notes](https://github.com/just-be-dev/effect-rune/blob/e4f868ed9c180a2ce6e46d1981c061b774c4ef80/docs/DESIGN.md) say all row records still cross the protocol. Measure end-to-end transfer with paged data. |
| [Official native host 4.2.1](https://github.com/Effect-TS/effect/releases/tag/@effect%2Fui-native@4.2.1) | Since 6 December apps can register SwiftUI and AppKit views in Swift without writing a Fabric component per control. | Credible if mobile sharing matters. The [Mac example](https://github.com/Effect-TS/effect/tree/main/examples/ui/native-macos) uses React Native macOS 0.83, CocoaPods and Metro. The [standalone SwiftUI and Compose example request](https://github.com/Effect-TS/effect/issues/11332) closed as unplanned. |
| [NativeScript MacosHost](https://github.com/nstudio/ns-effect-ui/blob/main/packages/effect-ui/src/macos/MacosHost.ts) | Direct AppKit access from TypeScript could reduce handwritten Swift. | Its [dependencies](https://github.com/nstudio/ns-effect-ui/blob/main/packages/effect-ui/package.json) still reference the preview UI package. Prove one current Effect runtime first. The separate [compiler](https://github.com/nstudio/nativescript-compiler/tree/main/packages/effect-ui) documents iOS and Android targets. |
| [Effect UI Qt](https://github.com/jpowersdev/effect-ui-qt) | Desktop widgets, menus, tray and dialogs across three desktop OSes. | Revisit if Windows and Linux become equal priorities. It adds a Qt and NodeGui distribution to qualify for a Mac-only release. |

Choosing a renderer changes who supplies the controls. It leaves an app-level owner for playback, durable file access, media keys and the queue in every design. A Rust host would need to provide those integrations too.
