# Cloudflare hosting

Three Alchemy stacks deploy the three sites as Cloudflare Workers with static assets. The
decision is in [ADR 0010](../docs/adr/0010-cloudflare-hosting.md), and the full plan, with
the headers and the reasons for each setting, is in
[docs/plans/2026-12-05-cloudflare-alchemy-deploy.md](../docs/plans/2026-12-05-cloudflare-alchemy-deploy.md).
The promo site is [ADR 0011](../docs/adr/0011-mleko-promo-site.md); it is built but not yet
deployed.

| Folder     | Package                 | Stack            | Site                                       | Production                          |
| ---------- | ----------------------- | ---------------- | ------------------------------------------ | ----------------------------------- |
| `mleko`    | `@mleko/app-infra`      | `mleko`          | `apps/playground`, built by `Website.Vite` | <https://mleko.opsydyn.xyz/>        |
| `showcase` | `@mleko/showcase-infra` | `mleko-showcase` | `apps/showcase`, built by `Website.Astro`  | <https://effect-knobs.opsydyn.xyz/> |
| `promo`    | `@mleko/promo-infra`    | `mleko-promo`    | `apps/promo`, built by `Website.Astro`     | `mleko.app`, with `www` redirecting |

Every other stage answers only at its workers.dev address.

A fourth stack, `mleko-server` in `server` (`@mleko/server`), is Mleko's own music server:
a Worker with Durable Objects, an R2 bucket and a D1 database. Only a personal stage is
deployed. How is in [ADR 0020](../docs/adr/0020-deploying-the-server.md).

## Versions

Every Alchemy package comes from the root's `infra` catalog, pinned at `2.0.0-beta.88`, so
the stacks upgrade together. Effect is the workspace's own 4.2.0. The stacks keep their
state in `mleko-state-store`, a store of their own, separate from the account's default
store that fold-kit-experiments uses. Read an Alchemy release's notes before moving the
catalog: a new release can upgrade the store, and an older CLI may then lose its encryption
key.

## Credentials

Local deploys use the `tech-radar` Alchemy profile, which reaches the same Cloudflare account
as fold-kit-experiments; the package scripts pass `--profile tech-radar`. No site has
runtime secrets. The server has one, its owner's key: `bun run key` in `infra/server` writes
it to `.env.deploy`, which git ignores and which plan and deploy read. Never paste a token into a chat, a command line or a commit.

## Use

From `infra/mleko`, `infra/showcase` or `infra/promo`:

```sh
bun run plan                  # what a deploy would change, for your live_$USER stage
bun run deploy                # deploy your live_$USER stage, on workers.dev
bun run plan --stage prod     # what a production deploy would change
bun run deploy --stage prod   # the production gate, then production
bun run destroy               # remove your stage
```

`infra/server` has the same commands. Its `destroy` also erases everything the library knows
of its tracks and keys, and stops at a bucket that still holds files.

Read every plan before deploying. Never pass `--adopt` to take over resources this stack did
not create.

## The production gate

`bun run deploy` runs [`deploy.ts`](deploy.ts). For the `prod` stage it refuses unless the
checkout has no uncommitted or untracked files, `main` is checked out, and `bun run check`
passes. It always hands Alchemy the stage it checked as `--stage`, so `ALCHEMY_STAGE` in the
shell, a `.env` file or `--env-file` cannot move a deploy past the gate. Running
`alchemy deploy` directly skips the gate: don't, for production.

The gate reads the whole checkout. Another session's uncommitted work blocks a production
deploy too, since the build reads `packages/` and `verification/`.

## After a deploy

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
MLEKO_URL=<the deployed url> bunx playwright test --config apps/playground/playwright.config.ts
```
