import * as Cloudflare from "@alchemy.run/cloudflare";
import { Effect, Layer, Option } from "effect";

import { pageOf, placeOf, sortOf, TrackId, TrackStore, type TrackRow } from "./library.ts";

// The list of tracks in D1: one row a track, ordered and searched by title.

/** The database the list is kept in. Its table is made by the files in `migrations`. */
const Tracks = Cloudflare.D1.Database("Tracks", { migrations: "./migrations" });

type Stored = {
  readonly id: string;
  readonly title: string;
  readonly media: string;
  readonly content_type: string;
  readonly bytes: number;
};

const rowOf = (stored: Stored): TrackRow => ({
  id: TrackId.make(stored.id),
  title: stored.title,
  media: stored.media,
  contentType: stored.content_type,
  bytes: stored.bytes,
});

/** `text` as a LIKE pattern that matches it anywhere, with its own wildcards made plain. */
export const holding = (text: string) => `%${sortOf(text).replaceAll(/[\\%_]/g, "\\$&")}%`;

const write =
  "INSERT INTO tracks (id, title, sort, media, content_type, bytes) VALUES (?, ?, ?, ?, ?, ?) " +
  "ON CONFLICT (id) DO UPDATE SET title = excluded.title, sort = excluded.sort, " +
  "media = excluded.media, content_type = excluded.content_type, bytes = excluded.bytes";
const read =
  "SELECT id, title, media, content_type, bytes FROM tracks " +
  "WHERE sort LIKE ? ESCAPE '\\' AND (sort, id) > (?, ?) ORDER BY sort, id LIMIT ?";

export const D1TrackStore = Layer.effect(
  TrackStore,
  Effect.map(Cloudflare.D1.QueryDatabase(Tracks), (database) => ({
    record: (rows) =>
      // Nothing is sent for an empty batch, which D1 refuses.
      rows.length === 0
        ? Effect.void
        : Effect.asVoid(
            database.batch(
              rows.map((row) =>
                database
                  .prepare(write)
                  .bind(
                    row.id,
                    row.title,
                    sortOf(row.title),
                    row.media,
                    row.contentType,
                    row.bytes,
                  ),
              ),
            ),
          ),
    find: (text, page) => {
      // Every place comes after the empty one, so no cursor reads from the start.
      const [sort, id] = Option.getOrElse(placeOf(page.after), () => ["", ""] as const);
      return database
        .prepare(read)
        .bind(holding(text), sort, id, page.take + 1)
        .all<Stored>()
        .pipe(Effect.map((found) => pageOf(found.results.map(rowOf), page.take)));
    },
  })),
);
