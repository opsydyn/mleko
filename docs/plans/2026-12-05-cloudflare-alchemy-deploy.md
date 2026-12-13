# Plan: deploy the showcase and Mleko to Cloudflare with Alchemy

Update, 13 December 2026. The Vanilla Extract references below describe the original deployment. The preparation branch now uses Pleat for both sites. See the [updated hosting decision](../adr/0010-cloudflare-hosting.md).

Status: steps 1 to 8 are done. Both sites are live at <https://mleko.opsydyn.xyz/> and
<https://effect-knobs.opsydyn.xyz/>, deployed from `main` at `e19df75` on 2026-12-06, and
ADR 0010 is accepted. Nothing has been pushed: step 9, the remote and CI, still needs the
user's go-ahead.

Update, 12 December 2026. The build notes below describe the original deployment. The current Player uses Pleat for its controls. See [the updated hosting decision](../adr/0010-cloudflare-hosting.md) for the browser checks.

Sources:

- [Alchemy 2.0.0-beta.88](https://alchemy.run/blog/2026-12-01-beta-88/), and the Alchemy
  docs it relies on: [frontends](https://alchemy.run/cloudflare/frontend/frontends/),
  [Vite](https://alchemy.run/cloudflare/frontend/vite/),
  [Astro](https://alchemy.run/cloudflare/frontend/astro/),
  [StaticSite](https://alchemy.run/cloudflare/frontend/static-site/),
  [Workers](https://alchemy.run/cloudflare/compute/workers/),
  [custom domains](https://alchemy.run/cloudflare/networking/custom-domains/),
  [Previews](https://alchemy.run/cloudflare/compute/previews/),
  [state store](https://alchemy.run/state-store/),
  [memoization](https://alchemy.run/command/memoization/),
  [setup](https://alchemy.run/cloudflare/setup/),
  [accounts and tokens](https://alchemy.run/cloudflare/accounts-and-tokens/),
  [stages](https://alchemy.run/environments/stages/), [CI](https://alchemy.run/environments/ci/).
- Alchemy's source at tag `v2.0.0-beta.88`: `packages/cloudflare/src/Website/{Vite,Astro,FrameworkWebsite}.ts`
  and `WorkspaceMemoOptions` in `packages/cloudflare/src/Workers/Worker.ts`.
- `opsydyn/fold-kit-experiments` at `main`: `infra/zloz`, `infra/tech-radar`,
  `apps/zloz-team/alchemy.run.ts`, `.github/workflows/deploy-{zloz,tech-radar,cf}.yml`,
  `docs/releases/alchemy-beta-{85,88}.md`, root `package.json` catalogs, `.moon/workspace.yml`.
- The npm registry entries for `alchemy`, `@alchemy.run/cloudflare` and
  `@alchemy.run/frontend-frameworks` at `2.0.0-beta.88` (the peer ranges).

## Decisions (2026-12-05)

| Question          | Decision                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------ |
| Production hosts  | `mleko.opsydyn.xyz` for Mleko, `effect-knobs.opsydyn.xyz` for the showcase, on fold-kit's `opsydyn.xyz` zone |
| Alchemy resources | The framework resources the docs recommend: `Website.Vite` for Mleko, `Website.Astro` for the showcase       |
| State store       | Widmo's own store, named `mleko-state-store`                                                                 |
| Naming            | New deploy names use mleko. The existing `@widmo/*` packages and the repo name stay as they are for now.     |
| Profile           | Reuse fold-kit's `tech-radar` profile (same Cloudflare account)                                              |
| Showcase 404      | Add `apps/showcase/src/pages/404.astro` and `notFoundHandling: "404-page"`                                   |
| Stacks            | Two, one per site                                                                                            |
| Production gate   | A scripted guard: a clean tree, on `main`, and `bun run check`, before a `prod` deploy                       |

Left at fold-kit's default: the store does not pin `accountId`. Pin it later if the
`tech-radar` profile comes to reach more than one account.

## Summary

|                 | Showcase                                                       | Mleko                                                                                   |
| --------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Source          | `apps/showcase` (Astro, `output: "static"`, 24 pages, ~0.7 MB) | `apps/playground` (Vite SPA, ~1.7 MB)                                                   |
| Alchemy folder  | `infra/showcase`                                               | `infra/mleko`                                                                           |
| Package         | `@mleko/showcase-infra`                                        | `@mleko/app-infra`                                                                      |
| moon project    | `showcase-infra`                                               | `app-infra`                                                                             |
| Stack           | `mleko-showcase`                                               | `mleko`                                                                                 |
| Resource        | `Cloudflare.Website.Astro("Showcase")`                         | `Cloudflare.Website.Vite("Mleko")`                                                      |
| Build           | Astro's programmatic build, with Alchemy's adapter injected    | `vite build` of `apps/playground/vite.config.ts`, plus Alchemy's Cloudflare Vite plugin |
| Worker          | static assets, plus Alchemy's small script (no server code)    | static assets, plus Alchemy's small script (no server code)                             |
| `prod` host     | `effect-knobs.opsydyn.xyz`                                     | `mleko.opsydyn.xyz`                                                                     |
| Other stages    | workers.dev                                                    | workers.dev                                                                             |
| Runtime secrets | none                                                           | none                                                                                    |
| State store     | `mleko-state-store`                                            | `mleko-state-store`                                                                     |

## Workers with static assets, not Pages

Alchemy 2's Cloudflare frontends are all one family, `Cloudflare.Website.*`. Each builds
the project and deploys it as a Worker with static assets. The v2 Cloudflare docs have no
Pages resource, and fold-kit deploys nothing to Pages through Alchemy. Its only Pages-like
target is GitHub Pages for the promo site. So both sites are Workers with static assets.

Neither site has server code. Mleko's build emits no server bundle, and the showcase is
`output: "static"`. Alchemy still uploads a small Worker script with each site (the
showcase's comes from the Astro Cloudflare adapter), but assets are matched first. On the
deployed stages, pages, assets and missing paths all carried the `_headers` headers, which
only Cloudflare's asset layer applies.

### What the framework resources change

- **The deployed build is not byte-for-byte the tested build.**
  - `Website.Vite` loads `apps/playground/vite.config.ts`, adds Alchemy's Cloudflare Vite
    plugin (`@alchemy.run/cloudflare-runtime/vite`) and runs `builder.buildApp()`.
  - `Website.Astro` runs Astro's programmatic build with a Cloudflare adapter injected, and
    by default prerenders the pages in workerd rather than Node.
  - `playground:gpu` and `showcase:build` keep testing the plain builds, so the deployed
    sites need their own check. The GPU suite runs against each deployed Mleko URL (Order
    of work, steps 7 and 8). The Mleko build includes an AudioWorklet (`?worker&url`), a
    module Worker and vanilla-extract, and that run shows whether Alchemy's plugin leaves
    them working.
- **`apps/showcase` gains a dev dependency.** `Website.Astro` loads
  `@alchemy.run/frontend-frameworks` from the app at build time, so the showcase needs
  `@alchemy.run/frontend-frameworks@2.0.0-beta.88` as a dev dependency. tech-radar does the
  same.
- **`astro.config.mjs` must not declare an adapter.** Alchemy injects its own. The showcase
  declares none, and keeps `output: "static"`.
- **Prerendering in workerd.** The showcase pages import effect-knobs and Pleat from
  source. If workerd can't prerender one of them, set `prerenderEnvironment: "node"`, which
  matches today's `astro build`.
- **How Vite is found.** Alchemy loads Vite "resolved from rootDir's package.json".
  `apps/playground/package.json` doesn't list `vite`; the root does, and bun hoists it. If
  the plan step can't find Vite, add `vite` (8.3.8) to the playground's dev dependencies.
- **Where the output goes.** Alchemy's build writes into the app's own `dist`. `bun run gpu`
  rebuilds `apps/playground/dist` before testing, so the two builds don't leak into each
  other's checks.

## Where the Alchemy config lives

The layout follows fold-kit: one folder per site under `infra/`, each its own bun workspace
and moon project, with its own stack.

```
infra/
  README.md           # how to plan, deploy and destroy; the stages; the gate
  deploy.ts           # the deploy wrapper both stacks use; gates the prod stage
  deploy.test.ts      # its tests, run by root:deploy-gate
  showcase/
    alchemy.run.ts
    package.json      # @mleko/showcase-infra, private
    tsconfig.json     # bun-types; includes alchemy.run.ts, ../deploy.ts and its test
    moon.yml          # typecheck (the moon id, showcase-infra, is set in .moon/workspace.yml)
  mleko/
    (the same four files; package @mleko/app-infra, moon id app-infra)
```

Changes outside `infra/` (made in step 2, uncommitted):

- **Root `package.json`.**
  - Add `"infra/*"` to `workspaces`.
  - Add a top-level `catalogs.infra` pinning `alchemy`, `@alchemy.run/cloudflare` and
    `@alchemy.run/frontend-frameworks` at `2.0.0-beta.88`, and
    `@cloudflare/workers-types` at `5.20261203.1`, like fold-kit's `catalog:infra`. Every
    place that deploys then upgrades together.
  - The infra packages list `effect` and `@effect/platform-{bun,node}` at `4.2.0`, plus
    `bun-types` and `typescript`, as fold-kit's do.
- **`apps/showcase/package.json`.** Add `@alchemy.run/frontend-frameworks: "catalog:infra"`
  to `devDependencies`.
- **`apps/showcase/src/pages/404.astro`.** A new page in the showcase layout.
- **`apps/playground/playwright.config.ts`.** Take `baseURL` from an environment variable
  such as `MLEKO_URL`, and start no `webServer` when it is set, so the GPU suite can drive a
  deployed URL.
- **`.moon/workspace.yml`.**
  - Add `showcase-infra: 'infra/showcase'` and `app-infra: 'infra/mleko'` under
    `projects.sources`. Widmo names its projects there explicitly, and this avoids an id
    clash between `infra/showcase` and `apps/showcase`.
  - Add `'**/.alchemy/**'` to `hasher.ignorePatterns`.
- **`.gitignore`.** Add `.alchemy/`.
- **Root `moon.yml` and scripts.**
  - Add `infra` to the `lint` and `format` paths.
  - Add `showcase-infra:typecheck` and `app-infra:typecheck` to `check`.
  - The root `tsconfig.json` stays as it is. Infra code has its own tsconfig, with
    `bun-types` rather than DOM and WebGPU types.
- **`.fallowrc.json`.** Add `infra/*` to `workspaces.patterns`. If fallow reports
  `infra/*/alchemy.run.ts` and `infra/deploy.ts` as unused, add them as entries.

`plan`, `deploy` and `destroy` stay package scripts in each infra folder,
not moon tasks, as in fold-kit. They need credentials and the network, so they shouldn't be
cached.

### Versions

The registry confirms that the beta.88 packages peer on `effect ~4.2.0`,
`@effect/platform-{bun,node} ~4.2.0`, `vite ^7 || ^8` and `astro ^7.4.0`. Widmo is on
Effect 4.2.0, Vite 8.3.8 and Astro 7.4.13, so nothing else moves. The beta.88 post says
`~4.1.7`, but the published packages say `~4.2.0`. fold-kit's release note found the same.

`@alchemy.run/cloudflare` requires `@cloudflare/workers-types ^5` as a peer, hence the
catalog pin. After the install, `bun pm ls effect` must show a single `effect@4.2.0`.
fold-kit checks this with `check-single-effect.ts`. Widmo has no such check, so do it by
hand once.

### The two stacks (drafts)

```ts
// infra/mleko/alchemy.run.ts
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import { Effect } from "effect";

const productionHost = "mleko.opsydyn.xyz";

export default Alchemy.Stack(
  "mleko",
  {
    providers: Cloudflare.providers(),
    // Widmo's own store, so its Alchemy upgrades never touch fold-kit's.
    state: Cloudflare.state({ workerName: "mleko-state-store" }),
  },
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage;
    const site = yield* Cloudflare.Website.Vite("Mleko", {
      rootDir: "../../apps/playground",
      domain: stage === "prod" ? productionHost : null,
      compatibility: { date: "2026-11-17" },
      // One page; state lives in the query string. No SPA fallback: unknown paths 404.
      memo: {
        // Everything under the app, plus the two files it imports from outside any
        // workspace. `workspaces: "auto"` (the default) already hashes the workspace
        // packages the build reaches: effect-knobs, audio, webgpu, ui-webgpu and widmo.
        include: [
          "**/*",
          "../../verification/fixtures/first-light.milk",
          "../../verification/reference/signals.f32",
        ],
        lockfile: true,
      },
    });
    return { url: site.url };
  }),
);
```

```ts
// infra/showcase/alchemy.run.ts (the same imports as infra/mleko)
export default Alchemy.Stack(
  "mleko-showcase",
  {
    providers: Cloudflare.providers(),
    state: Cloudflare.state({ workerName: "mleko-state-store" }),
  },
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage;
    const site = yield* Cloudflare.Website.Astro("Showcase", {
      rootDir: "../../apps/showcase",
      domain: stage === "prod" ? "effect-knobs.opsydyn.xyz" : null,
      compatibility: { date: "2026-11-17" },
      // Astro writes /knob/index.html, so /knob redirects to /knob/; unknown paths get 404.html.
      assets: { htmlHandling: "auto-trailing-slash", notFoundHandling: "404-page" },
      memo: {
        // astro.config.mjs imports the Pleat and effect-knobs aliases from here.
        include: ["**/*", "../playground/pleat.ts"],
        lockfile: true,
      },
    });
    return { url: site.url };
  }),
);
```

**Memo.** beta.88 made `memo.workspaces` work on every framework resource, and its default,
`"auto"`, hashes the workspace packages the build's module graph reached. Only files outside
any workspace need listing: the two `verification/` files and `pleat.ts`. The lockfile
covers the vendored Pleat tarballs, whose file names carry the commit hash. Engine and
verification commits from the other session redeploy nothing unless the page is built from
them.

**Side finding.** Mleko's build reads `verification/reference/signals.f32`
(`apps/playground/src/first-light.ts:52`), but the `playground:gpu` inputs in
`apps/playground/moon.yml` don't list it. A change to that file leaves the GPU run cached.

### The production gate

Both stacks deploy through one wrapper, `infra/deploy.ts`, run with `bun`. It reads the
stage from `--stage` or `ALCHEMY_STAGE`. For `prod` it refuses unless:

- `git status --porcelain` is empty;
- the branch is `main`;
- `bun run check` passes, run from the repository root. moon reuses cached results, so
  this is quick when nothing changed.

It then runs `alchemy deploy --stage <the stage it checked>` with the other arguments
unchanged, `--profile tech-radar` among them. Any other stage deploys straight away. A stage
named twice, or `--stage` with no name, is refused. Each infra package has:

```json
"plan": "alchemy plan --profile tech-radar",
"deploy": "bun ../deploy.ts --profile tech-radar",
"destroy": "alchemy destroy --profile tech-radar"
```

`bun run deploy` deploys your personal stage, and `bun run deploy --stage prod` runs the
gate first. Only calling `alchemy deploy` directly bypasses it.

The clean-tree check covers the whole checkout, so the other session's uncommitted work
also blocks a production deploy. That is intended: the build reads `packages/widmo` and
`verification/`.

## Headers and settings Mleko needs

Each app gets a `public/_headers` file. Vite and Astro copy `public/` into the client output,
and Alchemy applies a `_headers` file in the assets directory automatically (the Workers
docs, "Assets"). The first personal deploy confirms the framework resources pass it through
(`curl -sI`).

What the code needs, from reading `apps/playground/src` and `packages/*/src`:

| Need                                                                                                                     | What the hosting must do                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WebGPU (`navigator.gpu.requestAdapter`)                                                                                  | A secure context. workers.dev and custom domains are both HTTPS. No header needed.                                                                                                                        |
| AudioWorklet (`audioWorklet.addModule` on `platter-processor-*.js`) and the module Worker (`track-analysis-worker-*.js`) | A JavaScript MIME type. `.js` files get `text/javascript`. Same origin, so no CORS.                                                                                                                       |
| Line-in (`getUserMedia`), fullscreen                                                                                     | A secure context. Don't send a `Permissions-Policy` that removes `microphone` or `fullscreen`. Their default, `self`, is right.                                                                           |
| Web MIDI (showcase `deck` page)                                                                                          | The same: keep `midi` at its default, `self`.                                                                                                                                                             |
| Cross-origin isolation (COOP and COEP)                                                                                   | **Not needed.** There's no `SharedArrayBuffer`, `Atomics` or WebGPU timestamp queries. Leave it off. It can be added later, since every asset is same-origin.                                             |
| SPA fallback                                                                                                             | **Not needed.** One `index.html`. The only state is the query string (`?scene=triangle`), and nothing calls `history.pushState`. Leave `notFoundHandling` unset, so unknown paths 404.                    |
| `.mp3`                                                                                                                   | **Nothing served.** Tracks come from the user's disk through the slot or a drop, and are decoded with `decodeAudioData`. No `.mp3` is in `dist`.                                                          |
| `.milk`                                                                                                                  | One file, `assets/first-light-*.milk`, linked with `download="first-light.milk"`. Same-origin `download` works whatever the MIME type, so nothing is required. The other presets are inlined with `?raw`. |
| `.f32`, `.rgba`                                                                                                          | Fetched and read with `arrayBuffer()`, where the MIME type doesn't matter. They are served as unknown types. Check them once on a personal stage.                                                         |
| `cells.jpg`                                                                                                              | Served as `image/jpeg`, then decoded with `createImageBitmap`.                                                                                                                                            |
| Hashed assets                                                                                                            | Vite writes `/assets/*-<hash>.*` and Astro writes `/_astro/*`. These are safe to cache for a year. `index.html` keeps Cloudflare's default revalidation.                                                  |

Draft `apps/playground/public/_headers`:

```
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
/assets/*
  Cache-Control: public, max-age=31536000, immutable
```

Draft `apps/showcase/public/_headers`, a new `public/` folder:

```
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
/_astro/*
  Cache-Control: public, max-age=31536000, immutable
```

`vite preview` serves `_headers` as a plain file and doesn't apply it, so the local
Playwright suite doesn't exercise these headers.

A Content-Security-Policy is left out of the first deploy. Effect UI and vanilla-extract
need checking for inline styles first, so it's a later hardening step.

## Custom domains

fold-kit puts production on subdomains of `opsydyn.xyz`, in the same account as its state:
`techradar.opsydyn.xyz`, `zloz.opsydyn.xyz` and `teams-staging.opsydyn.xyz`. Only stage
`prod` sets `domain`, and every other stage keeps its workers.dev URL. Cloudflare creates the
DNS record and certificate, and that record outranks the zone's `*.opsydyn.xyz` wildcard.

Here: `mleko.opsydyn.xyz` and `effect-knobs.opsydyn.xyz`, on `prod` only, with workers.dev
left on. The showcase stays off any Mleko-branded host, since effect-knobs is brand-free.
Before the first production plan, check that neither name already has a record on the zone.

## Credentials and secrets (names only)

Neither site has runtime secrets, `VITE_` env or bindings. The stacks hold no `Redacted`
values, so beta.88's `StateEncryption` Layer isn't needed. The Cloudflare state store
encrypts its own data at rest.

- **Local deploys (the only kind while CI is paused).** Use fold-kit's `tech-radar` Alchemy
  profile, passed as `--profile tech-radar` in the package scripts. It lives in
  `~/.alchemy/profiles.json`, outside the repo.
- **The state store.**
  - The first non-CI `plan` or `deploy` against `mleko-state-store` bootstraps it: one
    Worker, plus `AlchemyStateStoreToken` and `StateStoreEncryptionKey` in the account's
    Secrets Store.
  - The CLI caches the store's URL and token under
    `~/.alchemy/profiles/tech-radar/state-stores/`.
  - fold-kit's default `alchemy-state-store` is not touched.
- **CI later, once `github.com/opsydyn/mleko` exists.**
  - Add repo secrets `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. With `CI=true`,
    Alchemy reads those.
  - The token needs Workers Scripts (edit) and Secrets Store (edit). The state store is read
    through a preview Worker that binds a Secrets Store secret.
  - On the `opsydyn.xyz` zone, it also needs Zone (read), DNS (edit) and Workers Routes
    (edit), for the custom domains. This is fold-kit's scope.
  - Mint it with `alchemy provider cloudflare token --name mleko-ci --account-id <id>`, and
    set it with `gh secret set CLOUDFLARE_API_TOKEN --repo opsydyn/mleko`.
  - CI must find `mleko-state-store` already bootstrapped: a CI run refuses to create one.
  - Never paste a token into chat or a commit.

## Stages

| Stage                                         | URL                                 | When                                                                        |
| --------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------- |
| `live_$USER` (Alchemy's default for `deploy`) | workers.dev                         | First deploy of each site, and checking a change before production          |
| `prod`                                        | the custom domain, plus workers.dev | Only through the deploy wrapper's gate: clean `main`, `bun run check` green |
| `pr-<number>` (later)                         | workers.dev                         | Only once `opsydyn/mleko` and CI exist. See below.                          |

Browser storage is per origin. Mleko's saved choices in `localStorage` don't carry between
localhost, workers.dev and the custom domain.

Preview options for later, once there is a remote:

- **fold-kit's way**: a separate `pr-<n>` stage per PR labelled `preview`, destroyed when
  the label is removed or the PR closes.
- **The current docs' way**: Worker Previews (`preview: { of: Worker.ref("Mleko",
  { stage: "prod" }) }`), described as "the branch and pull-request path". Each preview is a
  named copy under the production Worker with its own URL.

## What carries over from fold-kit-experiments

**Carries over:**

- `Alchemy.Stack(name, { providers: Cloudflare.providers(), state: Cloudflare.state() },
  Effect.gen(...))`, returning `{ url }`.
- A framework `Website.*` resource with `rootDir`, `domain` only on `prod` (tech-radar),
  a pinned `compatibility.date`, `assets` routing and `memo.include` plus `lockfile` (zloz).
- `infra/<site>/` as its own workspace and moon project, with `typecheck` as its only moon
  task, and package scripts for `plan`, `deploy` and `destroy`.
- `catalog:infra` pinning every Alchemy package to one version, with Effect from the
  workspace.
- `@alchemy.run/frontend-frameworks` as a dev dependency of the Astro app it builds
  (tech-radar).
- An infra tsconfig with `bun-types`.
- `.alchemy/` in `.gitignore` and in moon's hasher ignore list.
- Reusing the `tech-radar` profile across stacks, and always `plan` before `deploy` (zloz
  README: no `--adopt`).
- For later CI:
  - `bunx alchemy provider check-env --no-input` before deploying;
  - `deploy --stage prod --yes --no-input`;
  - `bun install --frozen-lockfile`;
  - a concurrency group per stage;
  - setup-bun from `packageManager`, and Node 24.

**Does not carry over:**

- `sessionKVBindingName: false`. tech-radar is server-rendered; a static Astro site gets no
  session namespace anyway.
- Sharing the account's default state store. Widmo gets `mleko-state-store`.
- zloz-team's stacks: `@alchemy.run/domain`, `DomainCloudflare.providers()`,
  `Secrets.ProcessEnv()`, `Alchemy.localState()` and the `.env.example`. They serve its
  Domain model, auth and qualification runs. Widmo has no Domain model and no app secrets.
- `observability` tuning (zloz sets traces). Requests are answered by the asset layer, so keep
  the default.
- The GitHub Actions workflows themselves (there is no remote and CI is paused), and the
  `TECH_RADAR_`-prefixed secret names.
- `deploy-cf.yml` (it deploys `apps/web` with wrangler-action, not Alchemy) and `pages.yml`
  (GitHub Pages). Neither is the model here.
- `check-single-effect.ts`. Widmo has no equivalent, so do a one-off manual check.

## Where beta.88 affects that setup

fold-kit is already on beta.88 (`docs/releases/alchemy-beta-88.md`), so its setup is
current. The points that matter here:

1. **Default compatibility date.** Workers that pin none move to `2026-11-17`. zloz pins
   `2026-11-08`. Pin `2026-11-17` here, so a later Alchemy upgrade can't move it silently.
2. **Effect peer.** The post says `~4.1.7`, but the published packages peer on `~4.2.0`,
   which matches Widmo.
3. **"Upgrade everyone who deploys a project together."** This is why Widmo gets its own
   `mleko-state-store`. fold-kit's v8 store warns that an older CLI "risks losing its
   encryption key". The `infra` catalog keeps Widmo's two stacks in step with each other.
4. **`memo.workspaces` works on every framework resource.** Its default, `"auto"`, hashes
   the workspace packages the build reaches, so the memo lists above stay short. Framework
   sites also hash root `.env*` files, and `Worker.URL` and other env values reach the
   build. Neither app uses them.
5. **`Website.Vite` takes a `mode`** (for `.env.<mode>`). Not used.
6. **`alchemy state read` masks secrets** (`--reveal` prints them). `alchemy drift` exit
   codes: 0 in sync, 1 check failed, 2 drifted, 3 a resource left unchecked. That is useful
   for a later scheduled drift check.
7. **`@cloudflare/workers-types` is now a declared peer** of `@alchemy.run/cloudflare`.
   fold-kit's infra packages don't list it, so pin it in the catalog here.
8. **Local dev.** `vite preview` of a large build starts in about 1 s, and `alchemy dev`
   runs Vite's own dev server with Alchemy's plugin. `bun run dev` and `bun run showcase`
   remain the everyday dev servers.
9. **Unchanged.** The Domain, AI, AWS, container and Rivet changes are irrelevant here.

## Order of work, each step on your go-ahead

1. ~~Settle the open questions.~~ Done (Decisions).
2. **Scaffolding, no install.** Done 2026-12-05. Beyond the list below, it also
   added `infra/**` to the scripts override in `oxlint.config.ts`, `infra/*.test.ts` to the
   vitest include in `apps/playground/vitest.config.ts`, and a `root:deploy-gate` moon task
   (in `bun run check`) for the wrapper's test.
   - Write `infra/deploy.ts`, `infra/showcase` and `infra/mleko`.
   - Write the two `public/_headers` files, `apps/showcase/src/pages/404.astro`, and the
     Playwright `baseURL` change.
   - Make the root `package.json`, `apps/showcase/package.json`, `.moon/workspace.yml`,
     `.gitignore`, `moon.yml` and `.fallowrc.json` edits.
   - Record the hosting decision as ADR 0010.
3. **Install.** Done 2026-12-05. `bun install` changed `bun.lock`; `bun pm ls effect` shows
   one Effect, 4.2.0, for Alchemy, both apps and both stacks; the two infra typechecks and
   `bun run check` pass.
4. **Commit.** Done 2026-12-05, staging only these files.
5. **Plan.** Done 2026-12-05: it bootstrapped `mleko-state-store`, then planned one Worker per
   stack with no domain. Run `bun run plan` in each infra folder on your `live_$USER`
   stage. Read the diff: the `mleko-state-store` bootstrap, two Workers, and no domains.
6. **Personal deploy.** Done 2026-12-05 on `live_alancurrie`: every check below passed, the GPU
   suite 153 of 153; the line-in and MIDI need permission prompts and were not checked. Run
   `bun run deploy` in each folder. Then:
   - `curl -sI` the headers and MIME types;
   - open both sites on workers.dev in Chrome: WebGPU, audio, line-in, MIDI on the deck
     page, and the showcase 404;
   - run `MLEKO_URL=<workers.dev url> bunx playwright test --config apps/playground/playwright.config.ts`,
     the GPU suite against the build Alchemy deployed.
   - If Alchemy's Vite plugin breaks the worklet, the Worker or the styles, stop and
     reconsider `StaticSite` for Mleko.
7. **Production plan.** Done 2026-12-05: one Worker per stack, each with its host. The zone
   has a wildcard record and neither host its own, so nothing was replaced. Run
   `bun run plan --stage prod --no-input` in each folder. Check the hosts, the zone and that
   no existing record is replaced.
8. **Production deploy.** Done 2026-12-06 from `main` at `e19df75`: the gate's `bun run check`
   passed (165 GPU tests), both domains attached, and the GPU suite passed 165 of 165 against
   production. Run `bun run deploy --stage prod` in each folder, then the GPU suite against
   `https://mleko.opsydyn.xyz/`.
9. **Later.** Create `github.com/opsydyn/mleko`, add the two repo secrets, and add
   workflows modelled on `deploy-zloz.yml` (prod) and `deploy-tech-radar.yml` (labelled
   previews).
