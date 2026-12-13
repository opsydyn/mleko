/*
 * The effect-knobs showcase on Cloudflare: apps/showcase built by Alchemy's Astro resource.
 * The site is `output: "static"`, so the Worker is assets-only and Cloudflare's asset layer
 * answers every request. effect-knobs is brand-free, so production has its own host.
 *
 *   bun run plan                  what a deploy would change, for your live_$USER stage
 *   bun run deploy                deploy your live_$USER stage, on workers.dev
 *   bun run deploy --stage prod   the production gate (../deploy.ts), then production
 *   bun run deploy --dry-run      name the stage, run the gate for production, and stop
 *   bun run destroy               remove your stage
 *
 * See docs/plans/2026-12-05-cloudflare-alchemy-deploy.md and docs/adr/0010-cloudflare-hosting.md.
 */
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import { Effect, Match } from "effect";

/** Where production is served. Other stages keep their workers.dev address. */
const productionHost = "effect-knobs.opsydyn.xyz";

export default Alchemy.Stack(
  "mleko-showcase",
  {
    providers: Cloudflare.providers(),
    // The same store as infra/mleko: both stacks move to a new Alchemy together.
    state: Cloudflare.state({ workerName: "mleko-state-store" }),
  },
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage;
    const domain = Match.value(stage).pipe(
      Match.when("prod", () => productionHost),
      Match.orElse(() => null),
    );
    const site = yield* Cloudflare.Website.Astro("Showcase", {
      rootDir: "../../apps/showcase",
      domain,
      // Pinned, so a later Alchemy's default date cannot move it.
      compatibility: { date: "2026-11-17" },
      // Astro writes /knob/index.html, so /knob redirects to /knob/, and a path with no page
      // gets the site's own 404.html. Headers come from apps/showcase/public/_headers.
      assets: { htmlHandling: "auto-trailing-slash", notFoundHandling: "404-page" },
      memo: {
        // astro.config.mjs reads the Pleat and effect-knobs source aliases from pleat.ts. The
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
