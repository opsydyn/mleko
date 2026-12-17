import * as Cloudflare from "@alchemy.run/cloudflare";
import { Effect, Schema } from "effect";

import { Tracks } from "./track-store-d1.ts";

// Which server this is, for as long as its library is (docs/adr/0031-a-track-on-any-source.md).

/** A Mleko server's own id: `srv-` and 32 hex digits, made once with its database. */
export const ServerId = Schema.String.check(Schema.isPattern(/^srv-[0-9a-f]{32}$/)).pipe(
  Schema.brand("ServerId"),
);

const read = "SELECT id FROM server";
const idOf = Schema.decodeUnknownEffect(ServerId);

/** The id `migrations/0008_server.sql` made. A database without one is not this server's. */
const idIn = (database: Cloudflare.D1.QueryDatabaseClient) =>
  database
    .prepare(read)
    .all<{ readonly id: string }>()
    .pipe(Effect.flatMap((found) => idOf(found.results[0]?.id)));

/** Asks this server's database which server it is. */
export const serverId = Cloudflare.D1.QueryDatabase(Tracks).pipe(Effect.map(idIn));
