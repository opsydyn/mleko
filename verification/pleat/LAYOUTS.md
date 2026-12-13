# Comparing Pleat page layouts

On 13 December 2026 we compared local production builds of `57f099e` (after the [control migration](RESULTS.md)) and `b82e636` (after the page migration). The [comparison results](comparison.json) record the changed pixel count and layout match for each capture.

All 51 PNG pairs and their recorded layouts matched byte for byte in Chrome 159.0.8154.58. The 37 playground captures and 14 showcase captures include five scrolled views in forced colours.

[Phone Player](phone-player.png) · [Mleko Stack](cases-Mleko-Stack.png) · [Showcase icons](desktop-showcase-icons.png)

## What the comparison covers

| Viewport                       | Scenes                                                                             |
| ------------------------------ | ---------------------------------------------------------------------------------- |
| 1440 × 960                     | Player and DJ in both themes, keyboard focus, Disco, Rack and three showcase pages |
| 390 × 844                      | Same scenes except keyboard focus                                                  |
| 844 × 390 and 1024 × 1024      | Player and DJ in both themes                                                       |
| 960 × 1100                     | Stack, Rhythm box, Flight case, Mono synth, Tape echo and Hi-fi in both themes     |
| 1280 × 800 with forced colours | Player and DJ in both themes and three showcase pages                              |

The [script](compare.mjs) runs both builds in the same installed Chrome on localhost, with reduced motion, device scale 1 and software rasterisation for page content. It compares decoded RGBA pixels without a tolerance. It also compares selected elements’ bounds, labels, colours, font sizes and display values. Any difference fails the run.

The showcase overview, icons and knob pages use a paused clock to keep live meters at the initial frame. Desktop and phone captures cover the full page. Forced-colour captures scroll through the page in overlapping viewports because Chrome sometimes dropped the emulated background colour during full-page capture, even on the original build.

DJ, Disco and Rack captures hide live canvases during the screenshot. Their dimensions and the controls over them still count. The separate playground browser suite exercises WebGPU rendering. These checks cover local Chrome viewports. They do not establish parity on physical devices, other engines or a hosted deployment.

## Reproduce the comparison

From the repository root with Bun, Node, Chrome and the baseline commit available, run the following. The recorded run used Bun 1.4.4 and Node 24.15.0 on macOS.

```sh
set -e
work=$(mktemp -d)
git archive 57f099e | tar -x -C "$work"
(cd "$work" && bun install --frozen-lockfile && bun run build && bun run showcase:build)
bun install --frozen-lockfile
bun run build
bun run showcase:build
node verification/pleat/compare.mjs "$work/apps/playground/dist" "$work/apps/showcase/dist" "$work/evidence"
```

Use a fresh evidence directory each time. Inspect the matching PNGs and viewport JSON files in `before/` and `after/` for any row flagged in `comparison.json`. For a timing-dependent difference, compare two copies of the baseline before changing a style.

## Production output

The Player entry script stayed at 897,651 bytes (295,387 bytes with gzip level 6). Its stylesheet grew from 36,829 to 36,973 bytes, or 8,453 to 8,540 bytes compressed. Vite still warns about the large script. Page styles are generated at build time. When upgrading Vite, recheck the experimental `runnerImport` integration by editing a nested style module and checking for a live update in development.

Median first contentful paint stayed at 84 ms for the Player and 32 ms for the showcase icons page. We loaded each route once to warm up, then alternated builds for seven measurements per build using fresh 1440 × 960 Chrome contexts on localhost. Player readings ranged from 84 to 92 ms for both builds. The icons page ranged from 28 to 52 ms before and 32 to 40 ms after. These small samples describe this machine only.
