# Conductor performance controls

Conductor reuses the public `JogWheel`, `Knob`, `Fader`, `Pad`, `PushButton`, `Meter`, `Lcd`, `Led`, `Screw`, `Port` and `Cables` components of `@opsydyn/effect-knobs`. No changes to the shared package are needed. Keep that package focused on audio hardware. Use Effect UI or local components for general interface elements such as editors, file pickers, dialogs and navigation.

## Perform desk

[controls.ts](controls.ts) mounts the existing Effect Knobs PushButton Key through [port.ts](port.ts) for the desk, handoff and pass actions. [take.ts](take.ts) reflects recorder preparation and count-in in the transport. The host supplies labels, lamp states and disabled states through each control's existing event binding. The audience window contains only the stage canvas. The layouts and ordinary fields live in the player, with no new shared library components.

## Score selector

[selector.ts](selector.ts) uses the existing PushButton Key in a toolbar. The [layout](../src/carbon-selector.css) sizes and spaces the hosts. The ten keys stay in source order. A mobile Source key gives access to the code. The retained original controls own the checked draft and all existing panel entry points. The selector observes the original controls for selection and availability. Only the mounted toolbar is exposed to the user. Finalization disconnects the observer and returns the originals to their position. Arrow navigation moves focus independently of activation.

## Score editor

[studio.ts](studio.ts) mounts the editor controls through Effect UI's BrowserHost. The editor uses public Pad, Knob and PushButton exports. The mounting code, mapping of the four instrument parts and responsive grid belong to this standalone instrument. The shared library is unchanged.

- [patch.ts](patch.ts) mounts the patch keys, send controls and section knobs. The [signal patch](../src/carbon-patch.mjs) draws the two-deck connections and turns pointer and keyboard edits into source changes.
- [stage.ts](stage.ts) mounts the visual patch on the Stage player. **Patch** opens it directly. **Expand** gives the same performance canvas the whole viewport. In the editor, **Deck A** and **Deck B** each expose eleven signals. **Mix** also carries key tension and key changes. **Relay** carries handoff progress and the four stem transfers. **Hands** carries fader, cue, loop and jog gestures. Cables show the selected bank. Coloured plugs on the visual inputs show connections to every bank.
- Drag from a signal to an input or press the two sockets in either order. With a keyboard, press Enter on each port. Escape cancels a held cable. Select a visual input to edit its Depth knob, enter a precise value or press **Unplug**. Delete on an input removes the same connection. The [editor adapter](../src/carbon-stage-patch.mjs) checks the changed score through Blood, preserving comments and unrelated text. The live preview follows the checked draft. **Apply score** publishes the patch to the decks.
- [scene-tools.ts](scene-tools.ts) uses the library’s Port and Cables for eight stem sources and eight destinations, along with scene keys for copying, pasting, moving, duplicating and listening to one scene.
- [rehearsal.ts](rehearsal.ts) provides the audition transport, adaptive overrides, snap keys and Write knob. The [draft monitor](../src/carbon-monitor.mjs) uses the existing Web Audio transport with a separate plan. The [editor](../src/carbon-rehearsal.mjs) handles audition state and writes automation into checked source. Completion and recovery stay local to the editor.
- [banks.ts](banks.ts) mounts 18 Effect Knobs dials and illuminated PushButton keys across Phrases, Harmony and Handoff. A key override uses twelve PushButtons arranged as a chromatic keyboard. Section weights, exact beat entry, the handoff curve, marker pagination and source selection belong to this instrument. Eight reusable memory keys per bank address up to 64 source rows. A capture listener commits any focused number before the next hardware press reads it.
- **Stem handoff** in the Handoff bank edits the score's four `relay` rules. From a score with eight declared stems, press **Add relay**. If needed this creates a bypassed transition and leaves the current scenes active. Use **Enable** on Handoff when ready. Selecting a part recalls its mode, start, search radius and fade. The solid bar marks the written fade. The shaded area shows where its start can move, clipped to the overlap. Fixed ignores the radius. The live transport shows the resulting decisions for the loaded tracks. Shortening a handoff moves only overflowing fades back into range. One Undo restores the previous duration and all timings. Removing a relay restores the regular bass policy and keeps the transition.
- [inspector.ts](inspector.ts) mounts temporary controls for each live match map. Cue keys commit on release and call the existing transport handlers. Previous and Next step through measured key spans on each deck without seeking. Closing the map releases its controls.
- [Bank layout](../src/carbon-banks.css) and [inspector layout](../src/carbon-inspector.css) apply only to the Conductor build. The original score fields remain the fallback where hardware is unavailable.
- [The editor](../src/carbon-editor.mjs) exposes the current checked draft and the selected stem, scene, adaptive section and point. This is separate from the transport plan. Each strike addresses a single source in the selected rule. Every change returns through the existing token editor. An Effect scheduler scoped to the pads drains each strike in a microtask. This preserves input order when the next edit is typed immediately into a number field. The audio clock and other controls keep their own schedulers. A held pad cannot repeat an assignment. The pad grid has one Tab stop with directional navigation.
- The Conductor bank has 32 pads. The scene bank has 16 and the sidechain bank has eight. Colours distinguish the eight policies. The text next to each part describes its assignment. The sidechain source must be a different, declared stem. Disabled sources cannot write to the draft.
- The editor keeps its precise numerical controls. During a drag the knob and readout move together. Release submits one change for Blood to check. Pointer cancellation restores the previous value. A scene start must follow the previous start and fade, and must leave space for its own fade. Eight-decimal timing is preserved when bounding the range. A fixed start disables its dial.
- [routing.ts](routing.ts) binds the audio and visual route parameters. Token offsets move during typing, so controls follow the parameter and its occurrence. The form reattaches existing hosts after each rebuild. Fixed-slot matrices keep their own stable hosts when rows change. Hosts and scoped listeners are removed with the Effect scope.
- [Studio layout](../src/carbon-studio.css) switches the adaptive matrix axes on compact surfaces. [Routing layout](../src/carbon-routing-hardware.css) groups signal keys and the corresponding send controls. File buttons and precise text editing stay local.

## Performance controls

The review separated functions a player needs under their hands from those used to organise a session. The controls in [panel.ts](panel.ts) use the existing Effect Knobs package. The [panel stylesheet](../src/carbon-panel.css) places them in a single row above the stem routing display and stacks the modules on small screens.

| Area | Previous issue | Current behaviour |
| --- | --- | --- |
| Timing | Enabled switches could look like proof of synchronisation. | Four illuminated keys show the selected modes. An independent lamp and text show the transport state. The LCD shows the lead, effective tempo, beat and cycle. Handoff replaces the scene control when the score uses that mode. |
| Timbre | Opening the score to adjust tone interrupted the performance. | Three aluminium knobs and a bypass key stay within reach. The Edit key brings up three matte knobs with precise fields, explanations and the highlighted rule. |
| Shared controls | Master mute, dual transport, Stems and Auto used a different interaction from the decks. | These four actions use the same key component as the lock bank. A single press forwards one action to the existing handler. |
| Routing | The adaptive decision and its settings shared a strip of text buttons. | Rules or Scenes and Phrases use hardware keys. Four local pads keep their live audio traces, source labels and forward or reverse cycling. |
| Editor | On/off controls were inconsistent with the front panel. | The editor uses matching enable keys for Beat Lock, Phrase, Key Lock, Timbre, Handoff, Scenes and Adaptive. They act only on the draft. |
| Utilities | File handling and navigation need distinct roles. | Load, Save, Reduce motion, Edit score, text fields and export use conventional local controls. The stage, routing pads and key map stay specific to this instrument. |

The default performance count is 12 keys and three knobs. The LCD, status light, screws, hidden controls and optional editor views are excluded. The 44 deck and mixer elements below are counted separately.

**State and timing**

- The hidden buttons supply the original action, disabled state and accessible shortcut. One hardware instance follows each action across changes to the scene rack. In a draft, the editor can replace buttons as structure changes. An observer mirrors the new state while ignoring changes within hardware hosts.
- Live edits replace only the changed numeric tokens in the current score. The Blood compiler checks the result and the transport keeps the analysed grid. While playing, changes across all three knobs share one 160 ms timer. Opening the editor flushes pending values. Changes to a strength require a replacement audio queue. Toggling just the bypass ramps the difference signal over 18 ms and leaves scheduled buffers in place.
- A disabled lock cannot be toggled by its shortcut. Disabling Beat Lock leaves the Phrase and Key preferences intact. Timbre requires Beat and Key Lock. Editing its settings while bypassed keeps bypass engaged.
- [Panel tests](../tests/conductor-panel.py) compare the entire source including comments, inspect the DSP plan and count starts and stops on Web Audio sources. [Touch tests](../tests/conductor-touch.py) also drag the Formants knob and operate the lock and bypass keys with simulated touch.

## Decks

[decks.ts](decks.ts) mounts nine hardware elements per deck. A turntable follows the playback clock at 1.8 seconds per revolution. Four transport keys forward play, cue, loop and lead actions to the existing handlers. A mode key switches one vertical fader between tempo trim and semitones. Two Effect UI views pass the measured channels into the library's stateless Meter function. The previous mixer contributes 26 more elements.

On an active deck, the jog wheel previews a hand position and commits one seek on release. Releasing the wheel discards inertia so a selected cue stays put. Rapid keyboard nudges accumulate over 95 ms. The transport applies the relative offset at its scheduled replacement time, including the audio already queued. An ordinary waveform seek cancels pending jog input. Active fader drags update audio at most once per 160 ms to limit expensive changes to the playback schedule. Control readouts follow the hand immediately.

The [audio transport](../src/carbon-locked.mjs) combines manual tuning with the existing score at the input to the Blood/WASM pitch kernels. A single clamped offset applies to every stem of a deck, preserving relative phase. Percent trim uses the existing lead selection and stretch clock. The [key display](../src/carbon-keys.js) reports the combined result. Neither fader mode rewrites score automation.

Each dry and echo return meets at the deck output. A parallel channel splitter feeds two analyser nodes with no connection back into the output. Sampling a rolling 4,096-frame window at 44.1 or 48 kHz provides channel peaks for a logarithmic ladder. The library handles fall, peak hold and over timing. The display samples during animation frames, so a stalled foreground tab can miss short peaks between windows.

## Mixer

[controls.ts](controls.ts) uses `BrowserHost.mountEffect` from `effect/ui/html`. Every component has a stable key. Its events go through the corresponding existing input or button. The mixer and score remain the source of truth. The app calls `sync()` after edits and `balance()` to follow automation. Only changed props are sent back to the controls. A ResizeObserver measures fader travel when the layout changes.

The [host stylesheet](../src/carbon-hardware.css) provides sizing, spacing and public material tokens. Effect Knobs supplies the faces, indicators, keyboard behaviour, focus and accessible states. Once all controls have mounted, the underlying inputs and buttons leave the layout and tab order. The Effect scope finalizes on page exit. Only the Conductor target embeds this bundle. The [player](../src/carbon-app.js) updates key states whenever transport, score or mixer state changes.

## Build from source

The offline player is self-contained. A standard build without npm dependencies checks the included bundle and all of its versioned inputs against [bundle.sha256](bundle.sha256). To change the TypeScript integration, run these commands from the project root with Node 24 and npm. A clean install needs registry access or a populated npm cache.

```sh
cd hardware
npm ci --ignore-scripts --no-fund --no-audit
npm run build
cd ..
node tools/pack-carbon.mjs --live-only
python3 -B tests/conductor-hardware.py
python3 -B tests/conductor-panel.py
python3 -B tests/conductor-modes.py
python3 -B tests/conductor-studio.py
python3 -B tests/conductor-rehearsal.py
python3 -B tests/conductor-patch.py
python3 -B tests/conductor-scene-tools.py
python3 -B tests/conductor-assist.py
python3 -B tests/conductor-console.py
python3 -B tests/conductor-banks.py
python3 -B tests/conductor-inspector.py
python3 -B tests/conductor-routing.py
python3 -B tests/conductor-surface.py
python3 -B tests/conductor-touch.py
python3 -B tests/conductor-decks.py
python3 -B tests/conductor-performance.py
python3 -B tests/conductor-tune.py
python3 -B tests/conductor-meters.py
```

The build runs strict TypeScript checking and [esbuild](bundle.mjs) with the production and source export conditions. It verifies that all nine hardware modules were bundled and embeds dependency notices in `controls.js`. Keep the generated bundle and checksum file together. The Python checks require Playwright and Chromium.

## Dependency sources

- [Effect Knobs](../../../packages/effect-knobs) is a local npm link. TypeScript and esbuild preserve symlinks so both resolve dependencies from this project's hardware installation. The bundle verifies that the link points to this checkout.
- [Pleat](../../../vendor/pleat) comes from the repository's pinned archives. Update the hardware dependency paths and lockfile when changing the Pleat revision.
- [package-lock.json](package-lock.json) pins Effect 4.2.1, Foldkit Viz 1.0.1 and the build tools. The peer override in [package.json](package.json) follows the Effect Knobs fixture for Pleat's legacy `@effect/ui` peer name.

## Port hardware setup

[Port](port.ts) mounts Effect Knobs PushButtons for the I/O key, input switches, output actions, bank and destination selectors, learning, assignment, pickup and bypass. Each key gets its label, light, disabled state and action from [the host](../src/carbon-port.js). The destination keys are reused when the player changes banks. Standard browser fields handle lists of permitted devices, channel numbers and exact OSC addresses. The player owns the input display and local dialog. No shared library change is required.

## Trace performance automation

The [Trace rack](../src/carbon-trace.html) reuses the [Port key mount](port.ts) for illuminated transport, editing and read/write commands. The [console](controls.ts) mounts another existing Effect Knobs dial for performing the selected destination. A readback updates the knob without emitting a new input event. Gesture capture, the envelope canvas, number fields and the score compiler remain in the application. No changes were made to the vendored package.

## Duplex linked recording

The [recorder transport](take.ts) owns the existing Effect Knobs LCD and **REC**, **STOP**, **Play**, **WAV** and **Session** buttons. The [Duplex strip](../src/carbon-duplex.html) reuses the [Port key mount](port.ts) for **Link**. The frame-position slider and time readouts belong to the standalone player. No additional shared hardware components are required.

**Link** starts enabled. **REC** arms the protected stereo main and the gesture pass together. Use the deck transport to start playback if needed. **STOP** keeps both. With Link off, **REC** captures stereo and **Write** manages the gesture pass independently.

The strip shows elapsed hours, minutes and seconds, storage mode and PCM size while recording. **Disk** is a private temporary file, and **Buffer** uses browser-managed chunks. A completed take shows its length and RIFF or RF64 format. Drag the cursor to cue a sample position or seek during playback. Recorder **Play** pauses both decks and streams the captured main through the monitor path. Gestures **Replay** starts the current score on the decks. Use [the session export](../COMPILER.md#session-format) to preserve both versions of the performance.

## Cinema movie controls

[Cinema](../src/carbon-cinema.html) uses the existing Effect Knobs push buttons through the [Port key mount](port.ts). **Movie** becomes **Cancel** during export. **To disk** appears only where the browser can provide a writable file handle. Progress and status belong to the player. The player owns the encoder and releases its outputs. The controls library has no video or filesystem dependencies.

## Safeguard on the Live player

The standalone Live build adds a recorder strip with an Effect Knobs monitor control and four Effect Knobs keys. **Mute Out** controls the physical safety mute independently of the printed master mute. **Next movie** selects full or still motion before REC. **MKV export** selects Public or Archive at save time. The Recovery key opens the local takes and storage dialog. The browser host manages all file handles, permissions, storage leases and error states. No new components were added to the hardware library.

The [current guide](../README.md) supersedes the earlier take and movie descriptions for Safeguard.
