# @opsydyn/effect-knobs

Skeuomorphic audio controls for [Effect UI](https://github.com/Effect-TS/ui), styled with [Pleat](https://github.com/Manzanita-Research/pleat): knobs, faders, a jog wheel, pads, a guarded kill switch, selectors, toggles, push buttons, a step row, displays, meters and the panels they sit on. Every control handles the pointer, the keyboard, reduced motion and ARIA. Seven of them also come headless, with the behaviour and none of the markup.

## Install

Version 0.1.0 is distributed as a tarball. It is not on npm yet, because two of its peers are not:

| Peer                       | Where to get it today                                                                                                                                                                                                                                                                                |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `effect`                   | npm, `^4.1.6`                                                                                                                                                                                                                                                                                        |
| `@effect/ui`               | Not on npm. Pack it from the Effect UI repository at commit `9a74c8278e18ceea2ef0aa153d1b78fb69a8694a`, which is what this is tested against. The project also serves a tarball of each commit at `https://pkg.pr.new/Effect-TS/ui/@effect/ui@<sha>`; installing from there has not been tried here. |
| `@pleat/core`, `@pleat/ui` | Not on npm. Pack them from the Pleat repository. Tested against 0.2.0 at `a732e0b1a264ea45f9e538d51ee2aa1c29842e09`.                                                                                                                                                                                 |

```json
{
  "dependencies": {
    "effect": "4.1.6",
    "@effect/ui": "file:./vendor/effect-ui-9a74c82.tgz",
    "@pleat/core": "file:./vendor/pleat-core-0.2.0.tgz",
    "@pleat/ui": "file:./vendor/pleat-ui-0.2.0.tgz",
    "@opsydyn/effect-knobs": "file:./vendor/opsydyn-effect-knobs-0.1.0.tgz"
  }
}
```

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

## Limits

- Pleat is read from source, so a project needs a bundler that can compile TypeScript from `node_modules`.
- Effect UI is at `0.0.0` and changes daily. Another commit of it may not work.
