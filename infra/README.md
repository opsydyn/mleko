# Cloudflare hosting

Three Alchemy stacks deploy the three sites as Cloudflare Workers with static assets. The
decision is in [ADR 0010](../docs/adr/0010-cloudflare-hosting.md), and the full plan, with
the headers and the reasons for each setting, is in
[docs/plans/2026-12-05-cloudflare-alchemy-deploy.md](../docs/plans/2026-12-05-cloudflare-alchemy-deploy.md).
[ADR 0011](../docs/adr/0011-mleko-promo-site.md) covers the promo site.

## Tutorial

From the root, run `bun moon run app-infra:typecheck showcase-infra:typecheck promo-infra:typecheck root:deploy-gate`. Read [the guard tests](deploy.test.ts) to see how the production stage is selected. These checks run locally without deploying anything.

## How-to guides

### Check the deployment matrix

**Dry run only.** The [workflow](../.github/workflows/ci.yml) and local deploy wrapper cannot publish a Worker. The [selector](affected.mjs) reports which sites need a build. It does not compare provider state, run Alchemy or publish an npm package.

Run these commands from the repository root after installing the frozen workspace.

```sh
bun run ci:matrix
bun run ci:affected HEAD~1 HEAD
bun run ci:affected HEAD~1 HEAD --check
```

The first command exercises the pinned Moon CLI with synthetic file paths. The next two compare committed trees and optionally run the selected checks in the current checkout. Use the merge base as the first argument for a feature branch. Commit changes in a disposable checkout when testing the range selector. Local edits affect the checkout being tested but are absent from the commit diff.

| Changed input                                                          | Cloudflare candidates     |
| ---------------------------------------------------------------------- | ------------------------- |
| Root documentation, test-only edits, deploy guard                      | None                      |
| Player, audio, WebGPU, imported MilkDrop fixtures or reference signals | Mleko                     |
| Showcase pages or promo copy                                           | Corresponding site        |
| Effect Knobs runtime, Pleat aliases or vendored Pleat tarballs         | All three                 |
| One stack definition or its package manifest                           | That stack                |
| Shared lockfile or TypeScript configuration                            | All three, conservatively |

Moon also schedules browser checks when a spec changes. The suite can restore its prerequisite build from cache without making the site a deployment candidate. CI configuration changes select the full verification gate. Root script-only edits rerun checks without queuing sites. Changes to the shared lockfile still invalidate all apps until we have a reliable per-workspace dependency comparison.

### Compare with the last successful deployment

Pull requests compare the base commit with GitHub’s merge result. A push to main compares the previous tip with the new tip. Git diffs include deletions and both sides of a rename. An initial push checks the whole tree.

To replay a range on GitHub, choose **Mleko CI → Run workflow**, select `main` and supply the full SHA of an ancestor as `base`. Replays ignore deployment markers and report only changes since that commit.

For a pending deployment, set the appropriate non-secret repository variable to the full Git SHA last successfully deployed to that site. Use `LAST_DEPLOYED_MLEKO`, `LAST_DEPLOYED_SHOWCASE` or `LAST_DEPLOYED_PROMO`. A missing variable falls back to the event range. A malformed, unavailable or non-ancestor SHA stops the rehearsal. Leave a failed deployment’s baseline unchanged. Dry runs never advance these markers. Before enabling writes, establish known baselines for all three sites and verify a retry across consecutive pushes.

### Use

From `infra/mleko`, `infra/showcase` or `infra/promo`, run `bun run deploy` to print the target stage. Use `bun run deploy --stage prod` to rehearse the full local production gate. Neither command calls Cloudflare.

The separate `bun run plan --stage prod` command contacts Cloudflare through the local `tech-radar` Alchemy profile. It requires credentials and is outside automated CI. Direct Alchemy and destroy commands bypass the rehearsal. Do not use them for validation.

`infra/server` has the same commands. Its `destroy` also erases everything the library knows
of its tracks and keys, and stops at a bucket that still holds files.

### After a deploy

Check the sites by hand:

- `curl -sI` the pages and assets for the headers in each app's `public/_headers`.
- Open Mleko in Chrome. Check WebGPU, audio, the line-in, and that the browser console has no
  errors.
- Open the showcase's deck page (Web MIDI) and a path that doesn't exist (the 404 page).
- Open the promo site. Press Play on the deck and turn the mixer's tempo: the header's
  display, the platter and the step row must all follow. Open a path that doesn't exist.

Then run the GPU suite against what Alchemy built, since that build adds Alchemy's Vite
plugin to the one `playground:gpu` tests:

```sh
MLEKO_URL="https://mleko.opsydyn.xyz" bunx playwright test --config apps/playground/playwright.config.ts
```

## Reference

| Folder                           | Package                 | Stack            | Site                                       | Production                          |
| -------------------------------- | ----------------------- | ---------------- | ------------------------------------------ | ----------------------------------- |
| [`mleko`](mleko/README.md)       | `@mleko/app-infra`      | `mleko`          | `apps/playground`, built by `Website.Vite` | <https://mleko.opsydyn.xyz/>        |
| [`showcase`](showcase/README.md) | `@mleko/showcase-infra` | `mleko-showcase` | `apps/showcase`, built by `Website.Astro`  | <https://effect-knobs.opsydyn.xyz/> |
| [`promo`](promo/README.md)       | `@mleko/promo-infra`    | `mleko-promo`    | `apps/promo`, built by `Website.Astro`     | `mleko.app`, with `www` redirecting |

Every other stage answers only at its workers.dev address.

A fourth stack, `mleko-server` in [`server`](server/alchemy.run.ts) (`@mleko/server`), is
Mleko's own music server: a Worker with Durable Objects, an R2 bucket and a D1 database. It
is outside the deployment matrix. One personal stage of it is deployed, from before the
wrapper became a dry run. [ADR 0020](../docs/adr/0020-deploying-the-server.md) has the
details.

### Secrets

No site has runtime secrets. The server has one, its owner's key. `bun run key` in
`infra/server` writes it to `.env.deploy`, which git ignores and which its plan reads. Never
paste a token or a key into a chat, a command line or a commit.

### Versions

Every Alchemy package comes from the root's `infra` catalog, pinned at `2.0.0-beta.88`, so
the stacks upgrade together. Effect is the workspace’s own 4.2.1. The stacks keep their
state in `mleko-state-store`, a store of their own, separate from the account's default
store that fold-kit-experiments uses. Read an Alchemy release's notes before moving the
catalog: a new release can upgrade the store, and an older CLI may then lose its encryption
key.

## Explanation

### The production gate

The [local wrapper](deploy.ts) checks the chosen stage, a clean checkout on main and the full workspace gate for production. It stops after reporting the target. GitHub Actions verifies affected checks and summarises candidates in separate, permissionless jobs on main. Each site has its own concurrency group. No Cloudflare credentials are used.

Hosted CI uses `playground:smoke` for offline audio and the missing-WebGPU error path. The full `playground:gpu` suite rejects software adapters. Keep hardware qualification on a trusted machine before any production approval. A successful CI summary alone cannot qualify a deploy.

### Worktrees and remote caching

Each site has a cacheable build with declared `dist` outputs. Linked worktrees share Moon’s local content-addressed cache. To verify restoration, start with two clean worktrees at the same revision, install frozen dependencies in each and run `bun moon run playground:build showcase:build promo:build` in both. Check for three cache hits in the second tree and compare output hashes. Browser tasks use fixed local ports, so run those suites in one worktree at a time.

Opsydyn Moon Cache integration is deferred until the service is ready. No remote endpoint, cache token or alternate remote cache is configured. As the final step, verify isolated read and write access, restrict writes to trusted main builds, keep pull requests credential-free and compare restored bytes in two fresh checkouts. Repeat with a changed shared dependency and with the cache offline.
