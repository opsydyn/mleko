# @opsydyn/effect-knobs

Skeuomorphic audio controls for Effect UI, which ships inside [`effect`](https://effect.website) as `effect/ui`, styled with [Pleat](https://github.com/Manzanita-Research/pleat): knobs, faders, a jog wheel, pads, a guarded kill switch, selectors, toggles, push buttons, a step row, displays, meters and the panels they sit on. Every control handles the pointer, the keyboard, reduced motion and ARIA. Seven of them also come headless, with the behaviour and none of the markup.

## Tutorial

From the workspace root, run `bun run showcase` and visit `/knob/` on the local site. Tab to **Gain** and press Arrow Up. Watch the pointer and readout move together. Open `packages/effect-knobs/fixture/src/main.ts` in the repository to see the same control wired to an Effect UI model. Trace `Turned` from the knob to the model and back to the displayed gain.

## How-to guides

### Install

Version 0.1.0 is distributed as a tarball. It is not on npm yet, because one of the libraries it stands on is not:

| Peer                       | Where to get it today                                                                                                |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `effect`                   | npm, `^4.2.0`. Effect UI is part of it.                                                                              |
| `@pleat/core`, `@pleat/ui` | Not on npm. Pack them from the Pleat repository. Tested against 0.2.0 at `a732e0b1a264ea45f9e538d51ee2aa1c29842e09`. |

```json
{
  "dependencies": {
    "effect": "4.2.1",
    "@pleat/core": "file:./vendor/pleat-core-0.2.0.tgz",
    "@pleat/ui": "file:./vendor/pleat-ui-0.2.0.tgz",
    "@opsydyn/effect-knobs": "file:./vendor/opsydyn-effect-knobs-0.1.0.tgz"
  },
  "overrides": {
    "@effect/ui": "npm:effect@4.2.1"
  }
}
```

The `overrides` entry is for Pleat. Pleat 0.2.0 still names `@effect/ui` as a peer, a package that was never published, though it imports nothing from it. Without the entry the install fails looking for it. The entry points that name at `effect`, which is where Effect UI now lives.

Pleat's tarballs hold TypeScript source only, behind an export condition. Tell your bundler and TypeScript to use it:

```ts
// vite.config.ts
export default defineConfig({ resolve: { conditions: ["@pleat/source"] } });
```

```json
// tsconfig.json
{ "compilerOptions": { "moduleResolution": "Bundler", "customConditions": ["@pleat/source"] } }
```

`fixture/` in this package is a complete project set up this way, and `bun run knobs:pack-check` at the workspace root installs the packed tarball into a copy of it and drives the result in a browser.

### Use

```ts
import { Knob } from "@opsydyn/effect-knobs";

Knob(h, {
  props: {
    label: "Gain",
    valueText: `${gain.toFixed(1)} dB`,
    value: gain,
    min: -12,
    max: 12,
    rest: 0,
    taper: "Linear",
  },
  onEmit: ({ value }) => Message.Turned({ value }),
});
```

The controls are controlled: each reports what the user asked for, and shows the value you pass back. Importing the package registers its themes, so it has side effects.

### Sleeve

A track's artwork, or, for a track that has none, a face drawn for its genre with the genre's name on a plate.

```ts
import { Sleeve, SleeveStatus } from "@opsydyn/effect-knobs";

Sleeve(h, {
  props: {
    label: "Deck A track",
    layout: "Strip",
    legend: "NO DISC",
    status: SleeveStatus.Tagged({
      tags: {
        name: "night signal",
        title: "Night Signal",
        artist: "Kestrel",
        genre: "Techno",
        picture: model.pictureUrl,
      },
    }),
  },
  onEmit: ({ picture }) => Message.PictureRefused({ picture }),
});
```

- It only displays. Reading a file's tags is yours, and the sleeve draws what you found. A file with no tags is still `Tagged`, with its `name` alone.
- `picture` is an address: anything an `<img>` can load, an object URL included. Its life is yours: revoke an object URL only after you have passed the sleeve another, or none.
- The picture is loaded out of sight first. Until it has loaded the sleeve shows the genre, and if it cannot be drawn the sleeve stays on the genre and emits `Refused`, once for each address.
- `Cover` is the square alone, `Strip` a row with the title and artist beside the square, `Card` the square over the title, artist and album. A cover and a card take their width from the box you put them in, and a strip its height.
- A genre's name is drawn as one of 14 families: Electronic, Bass, Ambient, HipHop, Soul, Rock, Metal, Pop, Jazz, Classical, Folk, Reggae, Latin and Spoken. `genreFamily("Deep House")` says which. A name that fits none is drawn plainly under its own name, and `family` overrides the choice. A numeric ID3 genre code is not a name: turn it into one first.
- Each family's name is printed on a flat plate in a colour that contrasts with it at 7:1 or better.

### MIDI

`MidiPort` is a mount that asks the browser for MIDI and reports what arrives. `route` turns
each message into what it means for your controls: nothing, a control just taught, a control
waiting for the hardware to reach it, or a control moved. Keep a `Router` in your model, call
`arm` when the user picks a control to teach and `released` when they move one on screen, and
pass `lampsFor` to the port to send positions back to the hardware. For a pad or button, call
`arm(router, name, "Press")`: the next note or button press teaches it, and `route` then answers
`Pressed` and `Lifted` for it. The showcase's full deck
is a worked example. Web MIDI is not in Safari.

To keep what was taught between visits, run `RecallBindings` when your component starts and
`KeepBindings` when a control is taught, and provide `layerMidiMemory` over a `KeyValueStore`
from `effect/persistence`:

```ts
import { Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { layerMidiMemory } from "@opsydyn/effect-knobs";

const memory = layerMidiMemory.pipe(
  Layer.provide(KeyValueStore.layerStorage(() => globalThis.localStorage)),
);
```

`KeepBindings` answers `false` when storage refuses, so you can tell the user. In a test,
provide `KeyValueStore.layerMemory` instead.

The port also keeps time with another machine. Clock ticks never arrive as `Received`: the
port counts them and reports `Clocked`, with the tempo, the beat, whether the beat's light is
on, and whether the transport is running. A running clock that goes quiet for half a second
without saying stop, as when a cable is pulled, is reported as `Unclocked`. `clockHeard` and `clockTempo` do the counting, if you
have MIDI from somewhere other than the port.

## Reference

| Need             | Exports                                                            |
| ---------------- | ------------------------------------------------------------------ |
| Continuous input | `Knob`, `Fader`, `JogWheel`                                        |
| Discrete input   | `Pad`, `PushButton`, `Toggle`, `Selector`, `KillSwitch`, `StepRow` |
| Feedback         | `Lcd`, `Led`, `Meter`, `Waveform`, `Sleeve`                        |
| Layout           | `Panel`, `Section`, `Inset`, `Legend`                              |
| Custom markup    | `HeadlessSlider`, `HeadlessButton`, `HeadlessPad`                  |

The installed declarations in `dist/index.d.ts` list all exports. See the [change history](CHANGELOG.md) for additions.

### Limits

- Pleat is read from source, so a project needs a bundler that can compile TypeScript from `node_modules`.
- Tested with `effect` 4.2.1 and Pleat 0.2.0 at commit `a732e0b`. Pleat has no releases yet, so another commit of it may not work.

## Explanation

A control emits the value the user requested. The owning model decides what to keep and passes the result back as props. That lets a MIDI input and a pointer update the same control through one model. A headless control keeps the interaction behaviour while letting the application supply the markup. The drawn controls use Pleat to share themes and focus states.
