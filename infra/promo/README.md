# @mleko/promo-infra

This Alchemy stack serves the [Mleko website](../../apps/promo/README.md) and configures its production redirect.

## Tutorial

From the [workspace root](../../README.md#tutorial), run `bun moon run promo-infra:typecheck` and `bun run promo:build`. Open `apps/promo/dist/` and locate the home page and 404 page. Find the stage match in [alchemy.run.ts](alchemy.run.ts) to see when custom domains apply.

## How-to guides

- Use `bun moon run promo:browser` to exercise tempo and transport across hydrated islands before reviewing a hosting change.
- For a domain change, inspect the [production plan](../README.md#use) for the apex, the `www` redirect and any changes to other zone rules. After deployment, check that `www` redirects to the apex and that an unknown path returns the 404 page.

## Reference

| Setting         | Value                                             |
| --------------- | ------------------------------------------------- |
| Stack           | `mleko-promo`                                     |
| Resource        | `Website.Astro`                                   |
| Production host | `mleko.app`                                       |
| Redirect source | `www.mleko.app`                                   |
| Headers         | [Promo headers](../../apps/promo/public/_headers) |

## Explanation

The static site serves the apex. A zone rule handles the permanent redirect before a page loads. Alchemy manages that redirect phase, so a change to its ownership can affect rules outside the app. Other stages use their workers.dev address. See [ADR 0011](../../docs/adr/0011-mleko-promo-site.md).
