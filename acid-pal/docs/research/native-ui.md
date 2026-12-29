# Reusing Effect Knobs on macOS

**Phase 3.3 update.** The original investigation below preceded implementation. [ADR 0027](../adr/0027-native-cutoff.md) adopts a single AppKit view using Effect Native's component API and JavaScriptCore. Rust now owns the holds. See the [implementation and measurements](../phase-3-cutoff.md).

The [current desktop studio](../adr/0025-native-studio.md) gets the most reuse today. AppKit owns the window and file dialogs. A local WKWebView draws the same [Effect Knobs controls](../../player/voice-controls.ts) as the web player. Rust owns the score, recorder, output stream and audio clock. The desktop bundle targets macOS 13.

For controls drawn by macOS, the first candidate is [Effect's own native host](https://github.com/Effect-TS/effect/tree/97bb35b0d030a3423dd7ddb3517adfe7a1e4592b/packages/ui/native). Try one cutoff dial in an optional second window before committing to a renderer. This is a feasibility study. The studio build and dependencies are unchanged.

## What carries over

The library's `Knob.init` and `Knob.update` handle knob motion, fine dragging, detents and value changes. The five [ranges and tapers](../../player/channels.ts), scale marks and dial angles can also be shared. [Knob](../../../packages/effect-knobs/src/knob.ts) draws HTML with Pleat styles. Even [HeadlessSlider](../../../packages/effect-knobs/src/headless.ts) attaches its input handlers to an HTML element. A native host needs its own drawing, event bindings, accessibility and animation scheduling.

| Candidate | What it adds | Cost to check |
| --- | --- | --- |
| [@effect/ui-native 4.2.1](https://github.com/Effect-TS/effect/tree/97bb35b0d030a3423dd7ddb3517adfe7a1e4592b/packages/ui/native#native-views) | Matches our Effect version. `Native.hostedView` connects a registered NSView or SwiftUI control to Effect. | The pod targets macOS 14+. Uses React Native macOS, Fabric and Hermes. The [Mac example](https://github.com/Effect-TS/effect/tree/97bb35b0d030a3423dd7ddb3517adfe7a1e4592b/examples/ui/native-macos) lists keyboard and W3C pointer gaps. Test capture, Shift, focus and keyboard control in the hosted view. |
| [effect-swiftui 0.8.5](https://github.com/tanvesh01/effect-swiftui) | Third-party SwiftUI host with a JavaScriptCore bridge and custom views. | macOS 15+. Verify Swift packaging and input delivery. |
| [effect-gpui 0.5.1](https://github.com/utopyin/effect-gpui) | Third-party Rust desktop host with QuickJS and custom elements. | Brings another window runtime. Verify custom drawing, focus and drag capture. |

[NativeScript's AppKit host](https://github.com/nstudio/ns-effect-ui/tree/main/packages/effect-ui/src/macos) also accepts HTML-shaped trees. Its style resolver maps a subset of classes to AppKit. The source reviewed targets a separate `@effect/ui` preview. There is no evidence yet that the Pleat skins, wheel mount or drag capture work there.

## Reproduce the headless check

Run from the ACID PAL Cargo directory with the [player dependencies](../../player/package.json) installed. Only the probe uses these extra packages. The command skips native runtime peers and install scripts.

```sh
probe=$(mktemp -d)
npm install --prefix "$probe" --legacy-peer-deps --ignore-scripts --no-save --omit=optional \
  @effect/ui-native@4.2.1 effect-swiftui@0.8.5 effect-gpui@0.5.1
NODE_PATH="$PWD/player/node_modules:$probe/node_modules" player/node_modules/.bin/esbuild \
  tools/probe-renderers.mjs --platform=node --format=esm --bundle --preserve-symlinks \
  --conditions=@effect-knobs/source,@pleat/source --outfile="$probe/run.mjs"
node "$probe/run.mjs"
```

On Linux x86-64 with Node 24.22.3 and Effect 4.2.1, the [probe](../../tools/probe-renderers.mjs) confirmed all three host vocabularies reject the unmodified HTML knob. It then exercised each adapter through normal drag, Shift-drag, the low detent and the upper clamp. All 20 requested values per adapter matched the HTML component's events exactly. Half travel gave 489.8979485566356 Hz cutoff, 300 ms decay and 50% on each linear control.

The test uses Effect's HTML scene, a single-view Fabric test double, a JavaScript stand-in for Swift and GPUI's commit mirror. It exercises the host JavaScript and uses synthetic input. Real windows, appearance, native event delivery, WebKit and Core Audio require separate tests on a Mac.

## Two panels and one performance

The [studio panel](../../player/studio.ts) currently keeps the five holds locally and sends the entire array. If two windows do that, a resonance edit can undo another window's cutoff edit. The standalone browser instruments also run their own audio engines.

For a side-by-side trial, keep the existing web panel in its WKWebView. Have the [Rust session](../../src/desktop/session.rs) own the holds and accept changes to individual controls, including release back to automation. Drain the meter queue once on the control thread and send both windows the same versioned snapshot. Keep Stop independent. A separate browser tab would also need an explicit local connection and a mode that disables its own audio output.

Verify that simultaneous changes survive, both displays agree after a release or reconnect, and closing either panel cannot block Stop. Compare recorded targets and replay output with one panel and two. Repeat the [512 and 256 frame checks](../phase-3-studio.md#measure-on-a-mac) while dragging. No UI work belongs in the audio callback.

## Where Blood fits

The handoff proposed Blood for the control plane, including typed commands, concurrency, MCP and native interop. It also suggested [Blood Golem](https://github.com/golemcloud/blood-golem) for optional durable production jobs. That SDK links to [anomalyco/blood](https://github.com/anomalyco/blood). The Phase 0 review examined a different compiler with the same name.

Anomaly's [GPU desktop UI](https://github.com/anomalyco/blood/tree/main/pkg/ui) and [browser adapter](https://github.com/anomalyco/blood/tree/main/pkg/ui/web) use Blood's own view model. They would require a new adapter or port for Effect Knobs. No Blood compiler or Golem runtime was tested here. [ADR 0018](../adr/0018-rust-reference.md) keeps the instrument and control logic in Rust through completion. Evaluate Blood later against frozen score, edit, event, MIDI and WAV bytes.
