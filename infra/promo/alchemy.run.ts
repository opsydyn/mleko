/*
 * The Mleko promo site on Cloudflare: apps/promo built by Alchemy's Astro resource. The site
 * is `output: "static"`, so the Worker is assets-only and Cloudflare's asset layer answers
 * every request. Its islands are drawn at build time and start in the browser.
 *
 *   bun run plan                  what a deploy would change, for your live_$USER stage
 *   bun run deploy                deploy your live_$USER stage, on workers.dev
 *   bun run deploy --stage prod   the production gate (../deploy.ts), then production
 *   bun run deploy --dry-run      name the stage, run the gate for production, and stop
 *   bun run destroy               remove your stage
 *
 * See docs/plans/2026-12-06-mleko-promo-site.md and docs/adr/0011-mleko-promo-site.md.
 */
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import { Effect, Match } from "effect";

/**
 * Where production is served. The apex is the site; `www` answers with a permanent redirect
 * to it, from a rule Alchemy keeps in the zone's redirect phase, which it then owns. Other
 * stages keep their workers.dev address.
 */
const production = { name: "mleko.app", redirects: ["www.mleko.app"] };

export default Alchemy.Stack(
  "mleko-promo",
  {
    providers: Cloudflare.providers(),
    // The same store as infra/mleko and infra/showcase: the stacks move to a new Alchemy together.
    state: Cloudflare.state({ workerName: "mleko-state-store" }),
  },
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage;
    const domain = Match.value(stage).pipe(
      Match.when("prod", () => production),
      Match.orElse(() => null),
    );
    const site = yield* Cloudflare.Website.Astro("Promo", {
      rootDir: "../../apps/promo",
      domain,
      // Pinned, so a later Alchemy's default date cannot move it.
      compatibility: { date: "2026-11-17" },
      // Astro writes /404.html, which a path with no page gets. Headers come from
      // apps/promo/public/_headers.
      assets: { htmlHandling: "auto-trailing-slash", notFoundHandling: "404-page" },
      memo: {
        // astro.config.ts reads the Pleat and effect-knobs source aliases from pleat.ts. The
        // default `workspaces: "auto"` hashes effect-knobs itself.
        include: [
          "src/**",
          "public/**",
          "package.json",
          "astro.config.*",
          "../playground/pleat.ts",
          "../../vendor/pleat/*.tgz",
          "../../tsconfig.json",
          "../../package.json",
        ],
        exclude: ["**/*.test.ts"],
        lockfile: true,
      },
    });
    return { url: site.url };
  }),
);
