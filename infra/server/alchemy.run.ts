/*
 * A feasibility spike for Mleko's own music server (docs/adr/0014-own-server-feasibility.md):
 * one Worker that hosts the library model on Durable Objects, keeps its list of tracks in
 * D1 (docs/adr/0017-track-list.md) and streams a track from R2.
 *
 *   bun run dev    run it on this machine, in workerd, with nothing deployed
 *
 * Every request must carry a key (docs/adr/0019-who-is-asking.md). The owner's is the
 * secret MLEKO_OWNER_KEY, at least 32 characters, which `bun run dev` reads from a `.env`
 * file beside this one. Git ignores that file. Never put the key in a command line.
 *
 * It has no deploy script on purpose. Deploying it would create a bucket, a database and
 * Durable Objects on the Cloudflare account, which waits for its own decision.
 */
import * as Cloudflare from "@alchemy.run/cloudflare";
import { providers as domainProviders } from "@alchemy.run/domain/Cloudflare";
import * as Alchemy from "alchemy";
import { Effect, Layer } from "effect";

import Server from "./src/worker.ts";

export default Alchemy.Stack(
  "mleko-server",
  {
    providers: Layer.mergeAll(Cloudflare.providers(), domainProviders()),
    // Kept on this machine: the spike is never deployed, so it needs no shared store.
    state: Alchemy.localState(),
  },
  Effect.map(Server, (server) => ({ url: server.url })),
);
