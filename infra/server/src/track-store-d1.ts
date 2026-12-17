import * as Cloudflare from "@alchemy.run/cloudflare";
import { Effect, Layer, Option } from "effect";

import {
  keysOf,
  pageOf,
  placeOf,
  searchOf,
  sortOf,
  TrackId,
  TrackStore,
  type Asking,
  type Ordering,
  type TrackRow,
  type TrackSortBy,
} from "./library.ts";
import { sorted } from "./ordering.ts";

// The list of tracks in D1: one row a track, with what it is searched, ordered and
// filtered by kept ready beside what it says.

/** The database the list is kept in. Its table is made by the files in `migrations`. */
export const Tracks = Cloudflare.D1.Database("Tracks", { migrations: "./migrations" });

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
  readonly picture: string | null;
  readonly seconds: number | null;
  readonly album_artist: string | null;
  readonly track_number: number | null;
  readonly disc_number: number | null;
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
  ...(stored.picture === null ? {} : { picture: stored.picture }),
  ...(stored.seconds === null ? {} : { seconds: stored.seconds }),
  ...(stored.album_artist === null ? {} : { albumArtist: stored.album_artist }),
  ...(stored.track_number === null ? {} : { trackNumber: stored.track_number }),
  ...(stored.disc_number === null ? {} : { discNumber: stored.disc_number }),
});

/** A row's values in the order `write` names its columns. */
const valuesOf = (row: TrackRow) => {
  const keys = keysOf(row);
  return [
    row.id,
    row.title,
    keys.title,
    searchOf(row),
    row.media,
    row.contentType,
    row.bytes,
    row.artist ?? null,
    row.album ?? null,
    row.genre ?? null,
    row.year ?? null,
    row.musicBrainz ?? null,
    keys.artist ?? null,
    sorted(row.album) ?? null,
    keys.genre ?? null,
    keys.year ?? null,
    keys.format ?? null,
    row.picture ?? null,
    row.seconds ?? null,
    row.albumArtist ?? null,
    row.trackNumber ?? null,
    row.discNumber ?? null,
    sorted(row.albumArtist) ?? null,
    keys.album ?? null,
  ];
};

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
  "artist_sort",
  "album_sort",
  "genre_sort",
  "year_number",
  "format",
  "picture",
  "seconds",
  "album_artist",
  "track_number",
  "disc_number",
  "album_artist_sort",
  "album_place",
];
const write =
  `INSERT INTO tracks (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")}) ` +
  `ON CONFLICT (id) DO UPDATE SET ${columns
    .slice(1)
    .map((column) => `${column} = excluded.${column}`)
    .join(", ")}`;
const read =
  "SELECT id, title, media, content_type, bytes, artist, album, genre, year, musicbrainz, " +
  "picture, seconds, album_artist, track_number, disc_number FROM tracks";

/** The column each order goes by. None of these is ever what a caller wrote. */
const columnOf: Record<TrackSortBy, string> = {
  title: "sort",
  artist: "artist_sort",
  album: "album_place",
  genre: "genre_sort",
  year: "year_number",
  format: "format",
  length: "seconds",
};

type Clause = readonly [sql: string, values: ReadonlyArray<string | number>];
const all = (clauses: ReadonlyArray<Clause>) => ({
  sql: clauses.map(([sql]) => sql).join(" AND "),
  values: clauses.flatMap(([, values]) => values),
});

/** Which rows are asked for. */
const asked = ({
  text,
  genre,
  year,
  format,
  album,
  artist,
  albumArtist,
}: Asking): ReadonlyArray<Clause> => [
  ["search LIKE ? ESCAPE '\\'", [holding(text)]],
  ...(genre === undefined ? [] : [["genre_sort = ?", [sortOf(genre)]] as const]),
  ...(year === undefined ? [] : [["year_number = ?", [year]] as const]),
  ...(format === undefined ? [] : [["format = ?", [sortOf(format)]] as const]),
  ...(album === undefined ? [] : [["album_sort = ?", [sortOf(album)]] as const]),
  ...(artist === undefined
    ? []
    : [["(artist_sort = ? OR album_artist_sort = ?)", [sortOf(artist), sortOf(artist)]] as const]),
  ...(albumArtist === undefined
    ? []
    : [["coalesce(album_artist_sort, '') = ?", [sortOf(albumArtist)]] as const]),
];

/**
 * The rows after a place in an order. Rows that say nothing in the column are last, so
 * after one that says something come the rest that do and then all that do not, and
 * after one that says nothing only others that say nothing.
 */
const following = (
  { sort, descending }: Ordering,
  [key, title, id]: readonly [string | number | null, string, string],
): Clause => {
  const column = columnOf[sort];
  return key === null
    ? [`${column} IS NULL AND (sort, id) > (?, ?)`, [title, id]]
    : [
        `(${column} ${descending ? "<" : ">"} ? OR (${column} = ? AND (sort, id) > (?, ?)) OR ${column} IS NULL)`,
        [key, key, title, id],
      ];
};
const inOrder = ({ sort, descending }: Ordering) => {
  const column = columnOf[sort];
  return `ORDER BY ${column} IS NULL, ${column} ${descending ? "DESC" : "ASC"}, sort, id`;
};

const tallies = {
  genres:
    "SELECT MIN(genre) AS value, COUNT(*) AS tracks FROM tracks " +
    "WHERE genre_sort IS NOT NULL GROUP BY genre_sort ORDER BY genre_sort",
  years:
    "SELECT CAST(year_number AS TEXT) AS value, COUNT(*) AS tracks FROM tracks " +
    "WHERE year_number IS NOT NULL GROUP BY year_number ORDER BY year_number",
  formats:
    "SELECT format AS value, COUNT(*) AS tracks FROM tracks " +
    "WHERE format IS NOT NULL GROUP BY format ORDER BY format",
};
type Tally = { readonly value: string; readonly tracks: number };

const credited = `${read} WHERE album IS NOT NULL OR artist IS NOT NULL OR album_artist IS NOT NULL`;

const drop = "DELETE FROM tracks WHERE id = ?";
const count = "SELECT COUNT(*) AS held FROM tracks WHERE media = ?";
const shown = "SELECT COUNT(*) AS held FROM tracks WHERE picture = ?";

/** The clauses for a page: which rows are asked for, and where the page starts. */
const paged = (asking: Asking, ordering: Ordering, after: string | undefined) => {
  // No cursor, or one that cannot be read, reads from the start.
  const from = Option.match(placeOf(after, ordering), {
    onNone: () => [],
    onSome: (place) => [following(ordering, place)],
  });
  return all([...asked(asking), ...from]);
};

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
  showing: (picture) =>
    database
      .prepare(shown)
      .bind(picture)
      .all<{ readonly held: number }>()
      .pipe(Effect.map((found) => found.results[0]?.held ?? 0)),
  find: (asking, ordering, page) => {
    const which = paged(asking, ordering, page.after);
    return database
      .prepare(`${read} WHERE ${which.sql} ${inOrder(ordering)} LIMIT ?`)
      .bind(...which.values, page.take + 1)
      .all<Stored>()
      .pipe(Effect.map((found) => pageOf(found.results.map(rowOf), page.take, ordering)));
  },
  count: (asking) => {
    const which = all(asked(asking));
    return database
      .prepare(`SELECT COUNT(*) AS held FROM tracks WHERE ${which.sql}`)
      .bind(...which.values)
      .all<{ readonly held: number }>()
      .pipe(Effect.map((found) => found.results[0]?.held ?? 0));
  },
  credited: database
    .prepare(credited)
    .all<Stored>()
    .pipe(Effect.map((found) => found.results.map(rowOf))),
  facets: Effect.all({
    genres: database.prepare(tallies.genres).all<Tally>(),
    years: database.prepare(tallies.years).all<Tally>(),
    formats: database.prepare(tallies.formats).all<Tally>(),
  }).pipe(
    Effect.map(({ genres, years, formats }) => ({
      genres: genres.results,
      years: years.results,
      formats: formats.results,
    })),
  ),
});

export const D1TrackStore = Layer.effect(
  TrackStore,
  Effect.map(Cloudflare.D1.QueryDatabase(Tracks), trackStoreOver),
);
