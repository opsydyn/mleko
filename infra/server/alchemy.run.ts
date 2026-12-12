/*
 * A feasibility spike for Mleko's own music server (docs/adr/0014-own-server-feasibility.md):
 * one Worker that hosts the library model on Durable Objects, keeps its list of tracks in
 * D1 (docs/adr/0017-track-list.md) and streams a track from R2.
 *
 *   bun run dev    run it on this machine, in workerd, with nothing deployed
 *
 * It has no deploy script on purpose. Deploying it would create a bucket, a database and
 * Durable Objects on the Cloudflare account, and nothing here checks who is asking for a track.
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
