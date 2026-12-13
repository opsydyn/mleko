/*
 * Mleko on Cloudflare: apps/playground built by Alchemy's Vite resource and served as an
 * assets-only Worker. The page has no server code, so no script is uploaded and Cloudflare's
 * asset layer answers every request.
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
const productionHost = "mleko.opsydyn.xyz";

export default Alchemy.Stack(
  "mleko",
  {
    providers: Cloudflare.providers(),
    // Mleko's own store, apart from the account's default one that fold-kit-experiments uses,
    // so the two repositories can each move to a new Alchemy when they choose.
    state: Cloudflare.state({ workerName: "mleko-state-store" }),
  },
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage;
    const domain = Match.value(stage).pipe(
      Match.when("prod", () => productionHost),
      Match.orElse(() => null),
    );
    const site = yield* Cloudflare.Website.Vite("Mleko", {
      rootDir: "../../apps/playground",
      domain,
      // Pinned, so a later Alchemy's default date cannot move it.
      compatibility: { date: "2026-11-17" },
      // One page, whose only state is its query string: no SPA fallback, and an unknown
      // path is a 404. Headers come from apps/playground/public/_headers.
      memo: {
        // The app, plus the presets and signals imported from outside the workspaces. The default
        // `workspaces: "auto"` hashes the workspace packages the build reaches.
        include: [
          "src/**",
          "public/**",
          "package.json",
          "index.html",
          "vite.config.ts",
          "pleat.ts",
          "../../vendor/pleat/*.tgz",
          "../../tsconfig.json",
          "../../package.json",
          "../../verification/fixtures/first-light.milk",
          "../../verification/fixtures/product-chain-order.milk",
          "../../verification/fixtures/textured-shape-rows.milk",
          "../../verification/fixtures/sampled-compound-product.milk",
          "../../verification/fixtures/init-clock.milk",
          "../../verification/fixtures/stored-product-offset.milk",
          "../../verification/fixtures/warp-angle.milk",
          "../../verification/fixtures/shape-outline-lines.milk",
          "../../verification/reference/signals.f32",
        ],
        exclude: ["**/*.test.ts"],
        lockfile: true,
      },
    });
    return { url: site.url };
  }),
);
