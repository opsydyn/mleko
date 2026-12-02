# @opsydyn/effect-knobs

Skeuomorphic audio controls for Effect UI, which ships inside [`effect`](https://effect.website) as `effect/ui`, styled with [Pleat](https://github.com/Manzanita-Research/pleat): knobs, faders, a jog wheel, pads, a guarded kill switch, selectors, toggles, push buttons, a step row, displays, meters and the panels they sit on. Every control handles the pointer, the keyboard, reduced motion and ARIA. Seven of them also come headless, with the behaviour and none of the markup.

## Install

Version 0.1.0 is distributed as a tarball. It is not on npm yet, because one of the libraries it stands on is not:

| Peer                       | Where to get it today                                                                                                |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `effect`                   | npm, `^4.2.0`. Effect UI is part of it.                                                                              |
| `@pleat/core`, `@pleat/ui` | Not on npm. Pack them from the Pleat repository. Tested against 0.2.0 at `a732e0b1a264ea45f9e538d51ee2aa1c29842e09`. |

```json
{
  "dependencies": {
    "effect": "4.2.0",
    "@pleat/core": "file:./vendor/pleat-core-0.2.0.tgz",
    "@pleat/ui": "file:./vendor/pleat-ui-0.2.0.tgz",
    "@opsydyn/effect-knobs": "file:./vendor/opsydyn-effect-knobs-0.1.0.tgz"
  },
  "overrides": {
    "@effect/ui": "npm:effect@4.2.0"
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

## Use

```ts
import { Knob } from "@opsydyn/effect-knobs";

Knob(h, {
  props: {
    label: "Gain",
    valueText: "0.0 dB",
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

## MIDI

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

## Limits

- Pleat is read from source, so a project needs a bundler that can compile TypeScript from `node_modules`.
- Tested with `effect` 4.2.0 and Pleat 0.2.0 at commit `a732e0b`. Pleat has no releases yet, so another commit of it may not work.
