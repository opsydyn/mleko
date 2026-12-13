# @mleko/showcase-infra

This stack publishes the static [Effect Knobs showcase](../../apps/showcase/README.md) as Cloudflare assets.

## Tutorial

From the [workspace root](../../README.md#tutorial), run `bun moon run showcase-infra:typecheck` and `bun run showcase:build`. Find `apps/showcase/dist/knob/index.html` and `apps/showcase/dist/404.html`. Compare those files with the [stack’s asset settings](alchemy.run.ts).

## How-to guides

- After changing an example route, run `bun moon run showcase:browser`. Check the new route, its trailing slash and the custom error page following an approved deployment.
- When changing shared source aliases, review the stack’s `memo.include` and the [showcase build inputs](../../apps/showcase/moon.yml). See the [hosting guide](../README.md#the-production-gate) for production checks.

## Reference

| Setting         | Value                                                   |
| --------------- | ------------------------------------------------------- |
| Stack           | `mleko-showcase`                                        |
| Resource        | `Website.Astro`                                         |
| Production host | `effect-knobs.opsydyn.xyz`                              |
| Headers         | [Showcase headers](../../apps/showcase/public/_headers) |

## Explanation

Astro emits directories for stories. Cloudflare’s `auto-trailing-slash` setting serves the directory index at its canonical URL. The `404-page` setting keeps a miss distinct from a valid story. The site also imports [shared aliases](../../apps/playground/pleat.ts) outside its directory, so that file participates in build caching.
