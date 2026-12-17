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

The [selector](affected.mjs) runs without provider credentials. Only pushes to `main` can reach the [production job](../.github/workflows/ci.yml). Pull requests and manual replays can run checks but cannot publish. Package releases remain separate.

Before setting up Node, Bun or dependencies, the runner uses its bundled Node to compare paths. Root guides, Markdown under `docs/` and workspace READMEs can skip setup. Effect Knobs packages its README, so that file still goes through Moon. Changes to Astro pages, public files, mixed changes and pending releases also take the full selection path. A successful parent push establishes that older changes to other sites have already been considered.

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

The production job records a GitHub deployment with task `mleko-<stack>` after Alchemy succeeds and [delivery checks](delivery.mjs) pass. Each stack compares against its own latest successful record. Failed uploads and failed checks leave the previous baseline in place. An incomplete record or an invalid or unrelated SHA stops selection for investigation. Rerun a failed job if its SHA still heads `main`. Otherwise the next push checks outstanding changes.

Before the first record, the workflow uses `547e7af` for Mleko and Showcase, verified on 13 December 2026. Promo starts as `pending` until both the apex and the permanent www redirect pass. A pending stack is selected even on a docs push. To supply a different verified starting point before a first record, set the full deployed SHA in `LAST_DEPLOYED_MLEKO`, `LAST_DEPLOYED_SHOWCASE` or `LAST_DEPLOYED_PROMO` in repository variables.

### Use

Configure the GitHub `production` environment for `main` only. Store `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` as environment secrets. Scope the token to the hosting account and zones. Alchemy needs access to the existing state store, Workers, assets and custom domains. Promo also manages the dynamic redirect for `www.mleko.app` in the `mleko.app` zone. Require reviewer approval for the hardware qualification before releasing the Player. Never copy a local login profile to GitHub.

For local operation, change to `infra/mleko`, `infra/showcase` or `infra/promo`. Run `bun run plan --stage prod` with the local `tech-radar` profile to review the provider plan. Use `bun run deploy --stage prod` to rehearse the gate. **`bun run deploy --stage prod --publish` publishes to production.** The wrapper requires an explicit stage, checks clean main before and after the full gate, invokes Alchemy interactively and verifies delivery. A local deployment does not write a GitHub release record. Coordinate local recovery with the automated workflow.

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
is outside the deployment matrix and the production job, and has no production stage. One
personal stage of it is deployed. From `infra/server`, `bun run plan` shows what a deploy to
your own stage would change and `bun run deploy` makes it, by calling Alchemy directly. Its
`destroy` also erases everything the library knows of its tracks and keys, and stops at a
bucket that still holds files. [ADR 0020](../docs/adr/0020-deploying-the-server.md) has the
details.

### Secrets

The sites have no runtime secrets. The server has one, its owner's key. `bun run key` in
`infra/server` writes it to `.env.deploy`, which git ignores and which its plan and deploy
read. Never paste a token or a key into a chat, a command line or a commit.

The server's keys are read through [varlock](https://varlock.dev)
([ADR 0030](../docs/adr/0030-secrets-through-varlock.md)). `infra/server/.env.schema` says
which keys there are and which are secret, and holds no value. The values stay in the
git-ignored files beside it: `.env` for the server on this machine, `.env.deploy` for the
deployed one's owner, and `.env.listener` for its address and a listener's key.
`MLEKO_ENV` (`local`, `deploy` or `listener`) picks the file read over `.env`. A command
that needs a key is run by `varlock run`, which hands it the key and masks it in output that
is piped or written to a file. `varlock load --agent` shows what is set, masked;
`bun run listen` asks the deployed server, as the listener, for its albums and artists.

### Versions

Every Alchemy package comes from the root's `infra` catalog, pinned at `2.0.0-beta.88`, so
the stacks upgrade together. Effect is the workspace’s own 4.2.1. The stacks keep their
state in `mleko-state-store`, a store of their own, separate from the account's default
store that fold-kit-experiments uses. Read an Alchemy release's notes before moving the
catalog: a new release can upgrade the store, and an older CLI may then lose its encryption
key.

## Explanation

### The production gate

The [local wrapper](deploy.ts) runs the full workspace gate. GitHub Actions uses affected checks and a separate environment job for each selected site. Each stack has a concurrency group. Before calling Alchemy the job verifies that the checkout is clean and still matches the remote main tip. Only the publish step receives Cloudflare credentials. The delivery check compares the live homepage with the build, checks security headers and verifies Promo’s path and query redirect.

Hosted CI uses `playground:smoke` for offline audio and the missing-WebGPU error path. The full `playground:gpu` suite rejects software adapters. Keep hardware qualification on a trusted machine before any production approval. A successful CI summary alone cannot qualify a deploy.

### Worktrees and remote caching

Each site has a cacheable build with declared `dist` outputs. Linked worktrees share Moon’s local content-addressed cache. To verify restoration, start with two clean worktrees at the same revision, install frozen dependencies in each and run `bun moon run playground:build showcase:build promo:build` in both. Check for three cache hits in the second tree and compare output hashes. Browser tasks use fixed local ports, so run those suites in one worktree at a time.

On protected pushes to `opsydyn/mleko` main, [verification-cache.mjs](verification-cache.mjs) routes only affected `root:typecheck`, `root:lint`, `effect-knobs:test` and `playground:test` tasks to the production verification cache. A full gate expands `:test` from the Moon graph before partitioning. A task with upstream dependencies stays local. The remaining gate runs after the original workspace configuration is restored. Build, browser, GPU, packaging and deployment tasks never receive remote configuration or the writer.

Pull requests, manual replays and developer worktrees retain local caching. Documentation-only preflight and Cloudflare selection are unchanged. The verification job uses the main-only `moon-cache-production` environment without a deployment record. Keep `ci-checks` credential-free. To disable remote verification, remove `MLEKO_VERIFICATION_WRITER` from the cache environment. The gate will run locally on the next job. Never bypass a failed verification to recover from a cache issue.

See the [cache runbook](../tools/moon-cache/README.md) for operating the production stack and the independent pilot.
