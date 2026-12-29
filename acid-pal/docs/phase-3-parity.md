# ACID PAL · Phase 3.16

The embedded web panel and native Effect Knobs renderer now share the same 42 session keys and five voice controls. Chain Studio also uses the shared controls. A headless native adapter can read its arrangement state and emit commands for a Rust editor. Full native Chain Studio remains open.

## What you can try

Open **ACID-PAL-Chain.html** in a current desktop browser. It contains the offline synth and arrangement editor. Set monitoring volume low. Press **Copy**, select step **04**, raise the pitch and press **Assign**. **Undo** restores the bar. To try the arrangement review, choose **Plan 01** in Sections, listen to A and B and stop. **Accept** becomes available after both sides have played. The original score remains intact until approval.

The session panels use a different host. **Studio.html** needs the Rust bridge. In the embedded web panel, stop playback, choose a bar and select one of 16 steps. The amber highlight shows your selection, the green highlight follows playback, and the number under the pattern shows the selected gate in twelfths. Use **Pitch**, **Gate**, **Acc**, **Slide**, **Tie** and **Rest** to edit. Choosing a pad alone never writes music. The Rust session validates changes to every occurrence of the pattern. **Save Score** saves a new file and ends the current undo history.

## Parity by capability

| Capability | Session panels | Chain Studio |
| --- | --- | --- |
| Five dials, hold, release, reset, notes, gates, accents, slides and ties | Shared commands and control state | Shared musical rules with a Rust WebAssembly editor |
| Transport, playhead, oscillator, 512 and 256 requests, record, replay, undo, save and clear | Both renderers use one Rust session | Browser owns playback and storage. The native adapter exposes commands |
| Bank and bar chain, fill and latch cues, range, sections, automation and punch | Outside the desktop session protocol | Portable state and command tests. Browser runs the arrangement |
| Human A/B review, recovery, DAW, stem and Live ZIP | Outside the desktop session protocol | Portable guards and intents. Browser owns the file and audio work |

The two session windows share committed notes and the playback position. Each keeps its own stopped step cursor. The standalone HTML opens its own project. It has no live connection to the desktop session.

## Reproduce the checks

Work from the directory containing Cargo.toml. Keep the sibling Effect Knobs and Pleat folders. Use Node 24, npm, stable Rust with the wasm32-unknown-unknown target, Python 3, Playwright for Python and Chromium. Use an existing Chromium installation on PATH or set CHROMIUM to the executable. Install the two locked dependency sets once.

```sh
npm --prefix player ci
npm --prefix player/native ci --ignore-scripts
npm --prefix player run check:parity
```

This command type-checks and builds both Effect Knobs bundles, rebuilds Chain Studio with Rust, runs the native and contract tests and drives Chromium. It uses no Mac SDK or sound device. Set ACID_PAL_DIST to an absolute directory to redirect the generated files. For an existing build, run `npm --prefix player run test:parity` for the headless checks and `npm --prefix player run test:parity:browser` for the browser checks.

The first browser test supplies the same fixed session snapshots to the DOM and native bundle, then compares button states, actual messages and knob gestures. The second runs separate Rust WebAssembly editors. A native adapter trace and browser clicks perform 16 actions including copying, writing a step, assigning, inserting, removing, varying, changing the sound and ramping automation. The saved JSON bytes must match. The test replays a stale command and verifies that the accepted score stays unchanged.

For the real Rust session and the broader regression suite, use Linux with ALSA headers and pkg-config. The session test creates its own ALSA null device.

```sh
cargo build --release --locked --features studio,arrangement --bins
target/release/acid-pal-studio --self-check
python3 player/check_studio.py
npm --prefix player run test:chain
ACID_TEST_LOOPS=1 python3 player/check_chain.py
python3 player/check_chain_sections.py
python3 player/check_chain_punch.py
```

## Recorded checks

The Linux run of `check:parity` passed six native renderer tests and ten contract tests. Chromium matched all 42 session keys, 16 playhead positions and five dial endpoints and holds. The arrangement trace matched 1,776 visible button states. The two Rust editors produced identical 40,463-byte scores. A pointer drag started before a score load could originally change the next score. The regression test now verifies that it ends at the load.

The real session test mixed a native accent edit with a web gate change and saved the result. It also recorded at 256, replayed at 512 and matched the independent WAV render. The offline self-check matched all 2,880,000 frames per period. All 16 player tests and 19 Chain Studio tests passed. Five Pressure ZIPs matched Phase 3.15 byte for byte. The Rust suite passed 160 tests and skipped 12 that require private JACK servers.

## Boundaries

The adapter in `player/native/arrangement.ts` runs the Effect Knobs input model without a DOM. JavaScriptCore, AppKit layout and controls, desktop arrangement dispatch, macOS packaging, Core Audio and physical hardware remain deferred. There is no new Mac application in this delivery. The earlier desktop build stays at 0.3.5.

Null devices and matching renders verify sample values and state transitions. Browser latency requests do not establish device buffer sizes. Linux browser runs still reported underruns. The zero-xrun target at 512 frames or less remains open. See [the design decision](adr/0040-shared-ui.md) and [the preceding timing work](phase-3-10-15.md).
