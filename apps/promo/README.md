# @mleko/promo

The Mleko website is a static Astro site with interactive Effect UI controls.

## Tutorial

After [workspace setup](../../README.md#tutorial), run `bun run promo` at the root. Open the printed URL on a desktop and scroll the mixer into view. Focus **Tempo** and press Arrow Up. The initial reading is 124.0 BPM. Check that the header and Deck A move to the same new value.

## How-to guides

- [Check link previews and refresh social artwork](../../docs/social-sharing.md).
- Change the shared tempo limits or loop length in [desk state](src/state/desk.ts). Exercise the calculations with `bun moon run promo:test`.
- To add an interactive section, inspect the [island registry](src/islands.ts) and [island components](src/islands). Scroll the section into view when testing hydration.
- Run `bun run promo:build` for the static output or `bun moon run promo:browser` for the built site in Chrome. The [desk tests](browser/desk.spec.ts) check shared tempo, transport and viewport layouts.

## Reference

| Setting  | Value                      |
| -------- | -------------------------- |
| Tempo    | 60–180 BPM, resting at 124 |
| Loop     | Four bars of four beats    |
| Step row | 16 steps per bar           |

[Server adapter](src/effect-ui.server.ts) · [Browser adapter](src/effect-ui.client.ts) · [Hosting](../../infra/promo/README.md)

## Explanation

Each island has its own Effect UI root. A shared atom registry keeps the tempo and transport consistent as sections hydrate at different times. Local details such as whether a pad is held stay with the control that owns them. [ADR 0011](../../docs/adr/0011-mleko-promo-site.md) records the design.
