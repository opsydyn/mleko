# @mleko/app-infra

The Alchemy stack for the [Mleko Player](../../apps/playground/README.md) serves the Vite build as static Cloudflare assets.

## Tutorial

From the [workspace root](../../README.md#tutorial), run `bun moon run app-infra:typecheck` and `bun run build`. Find `index.html` in `apps/playground/dist/`. Open the [stack](alchemy.run.ts) and match its `rootDir` to the app you just built. These steps use no Cloudflare credentials.

## How-to guides

- When adding an asset outside the app or workspace dependencies, check `memo.include`. It names the eight external presets and the reference signals. Update the [Moon build inputs](../../apps/playground/moon.yml) and run `bun run ci:matrix` from the repository root.
- To check delivery, follow the [hosting guide](../README.md#after-a-deploy). Exercise the audio worklet, analysis worker, Pleat controls and preset drop in Chrome.

## Reference

| Setting         | Value                                                   |
| --------------- | ------------------------------------------------------- |
| Stack           | `mleko`                                                 |
| Resource        | `Website.Vite`                                          |
| Production host | `mleko.opsydyn.xyz`                                     |
| Headers         | [Player headers](../../apps/playground/public/_headers) |

## Explanation

The Player keeps scene choices in the query string. A request for an unknown path should return a 404. The deployed build includes Alchemy’s Vite integration, so the hosted browser check covers a build path that the local preview cannot exercise.
