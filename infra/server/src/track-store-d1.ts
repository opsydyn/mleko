import * as Cloudflare from "@alchemy.run/cloudflare";
import { Effect, Layer, Option } from "effect";

import {
  pageOf,
  placeOf,
  searchOf,
  sortOf,
  TrackId,
  TrackStore,
  type TrackRow,
} from "./library.ts";

// The list of tracks in D1: one row a track, ordered and searched by title.

/** The database the list is kept in. Its table is made by the files in `migrations`. */
const Tracks = Cloudflare.D1.Database("Tracks", { migrations: "./migrations" });

type Stored = {
  readonly id: string;
  readonly title: string;
  readonly media: string;
  readonly content_type: string;
  readonly bytes: number;
  readonly artist: string | null;
  readonly album: string | null;
  readonly genre: string | null;
  readonly year: string | null;
  readonly musicbrainz: string | null;
};

const rowOf = (stored: Stored): TrackRow => ({
  id: TrackId.make(stored.id),
  title: stored.title,
  media: stored.media,
  contentType: stored.content_type,
  bytes: stored.bytes,
  ...(stored.artist === null ? {} : { artist: stored.artist }),
  ...(stored.album === null ? {} : { album: stored.album }),
  ...(stored.genre === null ? {} : { genre: stored.genre }),
  ...(stored.year === null ? {} : { year: stored.year }),
  ...(stored.musicbrainz === null ? {} : { musicBrainz: stored.musicbrainz }),
});

/** A row's values in the order `write` names its columns. */
const valuesOf = (row: TrackRow) => [
  row.id,
  row.title,
  sortOf(row.title),
  searchOf(row),
  row.media,
  row.contentType,
  row.bytes,
  row.artist ?? null,
  row.album ?? null,
  row.genre ?? null,
  row.year ?? null,
  row.musicBrainz ?? null,
];

/** `text` as a LIKE pattern that matches it anywhere, with its own wildcards made plain. */
export const holding = (text: string) => `%${sortOf(text).replaceAll(/[\\%_]/g, "\\$&")}%`;

const columns = [
  "id",
  "title",
  "sort",
  "search",
  "media",
  "content_type",
  "bytes",
  "artist",
  "album",
  "genre",
  "year",
  "musicbrainz",
];
const write =
  `INSERT INTO tracks (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")}) ` +
  `ON CONFLICT (id) DO UPDATE SET ${columns
    .slice(1)
    .map((column) => `${column} = excluded.${column}`)
    .join(", ")}`;
const read =
  "SELECT id, title, media, content_type, bytes, artist, album, genre, year, musicbrainz " +
  "FROM tracks WHERE search LIKE ? ESCAPE '\\' AND (sort, id) > (?, ?) ORDER BY sort, id LIMIT ?";

const drop = "DELETE FROM tracks WHERE id = ?";
const count = "SELECT COUNT(*) AS held FROM tracks WHERE media = ?";

/** The list as kept in `database`, whose table the files in `migrations` have made. */
export const trackStoreOver = (
  database: Cloudflare.D1.QueryDatabaseClient,
): TrackStore["Service"] => ({
  record: (rows) =>
    // Nothing is sent for an empty batch, which D1 refuses.
    rows.length === 0
      ? Effect.void
      : Effect.asVoid(
          database.batch(rows.map((row) => database.prepare(write).bind(...valuesOf(row)))),
        ),
  remove: (ids) =>
    ids.length === 0
      ? Effect.void
      : Effect.asVoid(database.batch(ids.map((id) => database.prepare(drop).bind(id)))),
  holding: (media) =>
    database
      .prepare(count)
      .bind(media)
      .all<{ readonly held: number }>()
      .pipe(Effect.map((found) => found.results[0]?.held ?? 0)),
  find: (text, page) => {
    // Every place comes after the empty one, so no cursor reads from the start.
    const [sort, id] = Option.getOrElse(placeOf(page.after), () => ["", ""] as const);
    return database
      .prepare(read)
      .bind(holding(text), sort, id, page.take + 1)
      .all<Stored>()
      .pipe(Effect.map((found) => pageOf(found.results.map(rowOf), page.take)));
  },
});

export const D1TrackStore = Layer.effect(
  TrackStore,
  Effect.map(Cloudflare.D1.QueryDatabase(Tracks), trackStoreOver),
);
