# @mleko/showcase

The Astro showcase lets you try [Effect Knobs](../../packages/effect-knobs/README.md) in isolation and together on a deck or rack.

## Tutorial

After [workspace setup](../../README.md#tutorial), run `bun run showcase` at the root. Visit `/knob/` on the printed URL. Focus **Gain** and use the arrow keys to change the reading. Open `/rack/`, move a module and watch its cables follow. The initial patch has six modules and five cables.

## How-to guides

- [Check link previews and refresh social artwork](../../docs/social-sharing.md).
- To add a control example, start in the [story catalogue](src/stories.ts). Choose a slug, label, range, rest point and unit. Check the [story template](src/pages/%5Bstory%5D.astro) and the [stage](src/stage) for the rendering path.
- Run `bun run showcase:build` to produce static pages. Run `bun moon run showcase:browser` to build and drive them in Chrome. Use [Rack tests](browser/rack.spec.ts) for pointer, keyboard and cable behaviour.

## Reference

| Route                      | Example                          |
| -------------------------- | -------------------------------- |
| `/headless/`               | Behaviour with custom markup     |
| `/deck/`                   | Deck controls and MIDI           |
| `/rack/`                   | Patching and module placement    |
| `/surfaces/`, `/lighting/` | Panel materials and illumination |
| `/install/`                | Consumer setup                   |

## Explanation

The showcase reads the library source through [shared aliases](../playground/pleat.ts), so edits appear without packing a release. The [shell](src/layouts/Shell.astro) uses `Sheet.styleTag(body)` to include [shared rules](src/styles/shell.ts) and the Pleat classes used by each page in the static HTML. Navigation, [icons](src/styles/icons.ts) and [overview](src/styles/overview.ts) layouts are available before the interactive examples mount. [Code examples](src/layouts/Example.astro) keep Shiki’s syntax colours and let Pleat set the panel background.

The [consumer fixture](../../packages/effect-knobs/fixture/README.md) checks the separate question of what an installed tarball provides.
