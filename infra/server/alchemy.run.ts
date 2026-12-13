/*
 * Mleko's own music server (docs/adr/0014-own-server-feasibility.md): one Worker that hosts the library model on Durable Objects, keeps its list of tracks in
 * D1 (docs/adr/0017-track-list.md) and streams a track from R2.
 *
 *   bun run dev        run it on this machine, in workerd, with nothing deployed
 *   bun run key        make the deployed server's owner key, in `.env.deploy`, if there is none
 *   bun run plan       what a deploy would change, for your live_$USER stage
 *   bun run deploy     deploy your live_$USER stage, on workers.dev; Alchemy asks before it does
 *   bun run destroy    remove your stage, and with it everything the library knows
 *
 * Every request must carry a key (docs/adr/0019-who-is-asking.md). The owner's is the
 * secret MLEKO_OWNER_KEY, at least 32 characters. `bun run dev` reads it from `.env` beside
 * this file; plan and deploy read it from `.env.deploy`, so the key that guards a deployed
 * library is never the one used on this machine. Git ignores both files. Never put a key
 * in a command line.
 *
 * A deploy creates a Worker with Durable Objects, an R2 bucket and a D1 database on the
 * Cloudflare account (docs/adr/0020-deploying-the-server.md).
 */
import * as Cloudflare from "@alchemy.run/cloudflare";
import { providers as domainProviders } from "@alchemy.run/domain/Cloudflare";
import * as Alchemy from "alchemy";
import { Boolean, Effect, Layer } from "effect";

import Server from "./src/worker.ts";

export default Alchemy.Stack(
  "mleko-server",
  {
    providers: Layer.mergeAll(Cloudflare.providers(), domainProviders()),
    // `bun run dev` keeps its state on this machine and needs no account. A deployed stage
    // keeps it in Mleko's own store, with the sites', so a lost checkout loses no record
    // of what was created.
    state: Layer.unwrap(
      Effect.map(Alchemy.AlchemyContext, ({ dev }): ReturnType<typeof Cloudflare.state> =>
        Boolean.match(dev, {
          onTrue: () => Alchemy.localState(),
          onFalse: () => Cloudflare.state({ workerName: "mleko-state-store" }),
        }),
      ),
    ),
  },
  Effect.map(Server, (server) => ({ url: server.url })),
);
