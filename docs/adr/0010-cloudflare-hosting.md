# Host Mleko and the effect-knobs showcase on Cloudflare Workers, deployed with Alchemy

Accepted, 2026-12-06. The choices in it were settled with the user on 2026-12-05, and both sites were deployed to production on 2026-12-06. The full plan, with the evidence behind each setting, is [docs/plans/2026-12-05-cloudflare-alchemy-deploy.md](../plans/2026-12-05-cloudflare-alchemy-deploy.md).

### Implementation update, 13 December 2026

Vite emits the Player and DJ page styles as CSS and Astro includes the showcase styles in static HTML. Both use Pleat. The hosting configuration is unchanged. The [layout comparison](../../verification/pleat/LAYOUTS.md) covers local production builds. Hosted assets still need verification after deployment.

### Implementation update, 12 December 2026

The Player now uses Pleat for the triangle buttons and preset drop hint. The [local visual comparison](../../verification/pleat/RESULTS.md) covers these controls. The hosted build still needs its own browser check after deployment.

## Context

Two sites are ready to be public:

- **Mleko** (`apps/playground`) is a single-page WebGPU and Web Audio app built by Vite.
- **The effect-knobs showcase** (`apps/showcase`) is 24 static Astro pages.

Neither has server code, runtime secrets or bindings.

The user's other repository, `opsydyn/fold-kit-experiments`, already deploys sites to Cloudflare with Alchemy `2.0.0-beta.88`: one stack per site under `infra/`, Alchemy pinned in an `infra` catalog, a Cloudflare-hosted state store, a `tech-radar` profile, and production hosts on the `opsydyn.xyz` zone. Mleko follows that repository's tooling. Mleko has no git remote yet (it will be `github.com/opsydyn/mleko`), and CI is paused.

## Decision

- **Workers with static assets, not Pages.** Alchemy 2 deploys every frontend as a Worker with static assets, and has no Pages resource. Neither site has server code. Alchemy still uploads a small Worker script with each site (the showcase's comes from the Astro Cloudflare adapter), but static assets are matched first. On the deployed stages, pages, assets and missing paths all carried the `_headers` headers, which only Cloudflare's asset layer applies.
- **One stack per site.**
  - `infra/mleko` (`@mleko/app-infra`, stack `mleko`) deploys `Cloudflare.Website.Vite("Mleko")` from `apps/playground`.
  - `infra/showcase` (`@mleko/showcase-infra`, stack `mleko-showcase`) deploys `Cloudflare.Website.Astro("Showcase")` from `apps/showcase`.
  - These are the framework resources the Alchemy docs recommend.
- **Production hosts.**
  - Stage `prod` attaches `mleko.opsydyn.xyz` and `effect-knobs.opsydyn.xyz`. The showcase stays off any Mleko host, because effect-knobs is brand-free.
  - Every other stage answers only on workers.dev.
- **State.**
  - Both stacks keep their state in their own Cloudflare store, `mleko-state-store`, not the account's default store that fold-kit-experiments uses.
  - Each repository then moves to a new Alchemy on its own schedule. A store upgraded by a newer Alchemy can no longer be managed by an older one.
- **Versions.** The root `infra` catalog pins every Alchemy package at `2.0.0-beta.88`, so the two stacks always upgrade together. Effect is the workspace's own 4.2.0. The compatibility date is pinned at `2026-11-17`.
- **Credentials.** Local deploys use the `tech-radar` Alchemy profile. When CI exists, it will read `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` from the repository's secrets.
- **The production gate.**
  - Every deploy goes through `infra/deploy.ts`.
  - For `prod` it refuses unless the checkout is clean, on `main`, and `bun run check` passes.
  - It always passes the stage it checked to Alchemy as `--stage`, which outranks `ALCHEMY_STAGE` in the shell, `.env` or `--env-file`.
- **Headers.** Headers come from each app's `public/_headers`: `nosniff`, a referrer policy, and a year's immutable caching for content-hashed assets.
  - No cross-origin isolation: nothing shares memory between threads.
  - No Permissions-Policy: WebGPU, the audio worklet, the line-in, fullscreen and Web MIDI need only HTTPS.
  - No SPA fallback: Mleko is one page whose only state is its query string.
  - The showcase gets its own 404 page.

## Alternatives

- **`Website.StaticSite` for both**, running the repository's own `bun run build`. That would deploy exactly the files `playground:gpu` and `showcase:build` test. fold-kit uses it for its static Astro workbench. It was offered and not chosen, in favour of the documented framework resources.
- **One stack for both sites.** Less boilerplate, but every deploy would plan both sites, and neither could be rolled back alone.
- **The account's default state store, shared with fold-kit-experiments.** Nothing extra to bootstrap, but the two repositories would have to upgrade Alchemy in lockstep for good.

## Consequences

- **The deployed build is not the tested build.**
  - `Website.Vite` adds Alchemy's Cloudflare Vite plugin to `apps/playground/vite.config.ts`.
  - `Website.Astro` injects a Cloudflare adapter and prerenders the pages in workerd.
  - So the GPU browser suite must also run against each deployed Mleko. `apps/playground/playwright.config.ts` takes `MLEKO_URL` for that. If the Alchemy build breaks the audio worklet, the module Worker or the Pleat control styles, Mleko moves to `StaticSite`.
  - If workerd cannot prerender a showcase page, the showcase sets `prerenderEnvironment: "node"`.
- **`apps/showcase` carries a build-only dev dependency**, `@alchemy.run/frontend-frameworks`. `Website.Astro` loads it from the app.
- **Uncommitted work from other sessions blocks a production deploy.** The gate reads the whole checkout. That is intended: the Mleko build reads `packages/` and `verification/`.
- **Saved settings don't carry between hosts.** Browser storage is per origin, so Mleko's saved choices in `localStorage` don't move between localhost, workers.dev and `mleko.opsydyn.xyz`.
- **Upgrading Alchemy means moving both stacks together.** Move the `infra` catalog, read the release notes, and deploy a personal stage first. Never deploy with an older CLI than the store has seen.

## Verification

- **Before any deploy.**
  - `infra/deploy.test.ts` checks the stage the gate chooses, including the property that no `--stage` flag reaches Alchemy unchecked, and the gate's refusals.
  - `app-infra:typecheck` and `showcase-infra:typecheck` check the stacks once their packages are installed.
- **The first deploys, 2026-12-05 and 06.** A personal stage, then `prod` from a clean `main` at `e19df75`, whose gate ran `bun run check` (165 GPU tests). On both, the headers, MIME types, pages and 404 matched, WebGPU and the demo worked in a browser with an empty console, and the GPU suite passed against the deployed Mleko (153 of 153 on the personal stage, 165 of 165 on `https://mleko.opsydyn.xyz`). The line-in and Web MIDI, which need permission prompts, were not checked.
- **After each deploy.**
  - `curl -sI` the headers.
  - Check WebGPU, audio, the line-in, Web MIDI and the 404 page in Chrome.
  - Run the GPU suite with `MLEKO_URL` set to the deployed address.
