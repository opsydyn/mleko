import { Option, Schema } from "effect";

import type { TrackRow } from "./library.ts";
import { level, type Place, sortOf, sorted, standing, yearOf } from "./ordering.ts";

// Albums and artists, read off the list of tracks and not kept apart from it
// (docs/adr/0029-albums-and-artists.md). An album is the tracks of one album name and one
// album artist, where they give one; with none, the tracks of one name are one album, by
// the artist they all share or by various artists. An artist is a name a track or an
// album is by, as written.

/** What an album or an artist is read from: the tracks that name either. */
export type Credited = Pick<
  TrackRow,
  | "id"
  | "title"
  | "artist"
  | "album"
  | "albumArtist"
  | "genre"
  | "year"
  | "seconds"
  | "picture"
  | "trackNumber"
  | "discNumber"
>;

/** Parts of a track's place in its album, apart: below any character a name has. */
const between = "\u0001";
const fours = (number: number) => String(number).padStart(4, "0");

/**
 * Where a track comes among all the albums' tracks: by album name, then album artist,
 * then disc, then track number. A track with no disc's number is on the first disc, and
 * one with no track number comes after those with one. Nothing for a track with no
 * album. The list's table keeps it as `album_place`, which migration 0007 writes alike.
 */
export const albumPlaceOf = (
  row: Pick<TrackRow, "album" | "albumArtist" | "discNumber" | "trackNumber">,
) =>
  row.album === undefined
    ? undefined
    : [
        sortOf(row.album),
        sortOf(row.albumArtist ?? ""),
        fours(row.discNumber ?? 1),
        row.trackNumber === undefined ? "~~~~" : fours(row.trackNumber),
      ].join(between);

/** What a client reads of an album. */
export const Album = Schema.Struct({
  /** The name as its tracks write it: the first as text is ordered, where they differ. */
  name: Schema.String,
  /** Who it is by. Left out, it is by various artists. */
  artist: Schema.optional(Schema.String),
  /** Who its tracks' tags say it is by, which its tracks are asked for by. */
  albumArtist: Schema.optional(Schema.String),
  /** The earliest year its tracks give. */
  year: Schema.optional(Schema.String),
  tracks: Schema.Int,
  /** How long its tracks that say run, together. */
  seconds: Schema.Number,
  /** The picture most of its tracks show, and the first track's where they tie. */
  picture: Schema.optional(Schema.String),
});

/** What a client reads of an artist: a name, with the albums and tracks that are theirs. */
export const Artist = Schema.Struct({
  name: Schema.String,
  albums: Schema.Int,
  tracks: Schema.Int,
});

/** An album, with what it is told apart, filtered and ordered by. */
type Gathered = {
  readonly album: typeof Album.Type;
  /** Its name and album artist as they are matched, "" for none. */
  readonly name: string;
  readonly by: string;
  /** Every genre and artist its tracks or it are of, as they are matched. */
  readonly genres: ReadonlySet<string>;
  readonly artists: ReadonlySet<string>;
};

/** Of two ways of writing one name, the one shown: the first as text is ordered. */
const shown = (a: string, b: string) => (b < a ? b : a);

const inAlbumOrder = (a: Credited, b: Credited) =>
  level(albumPlaceOf(a), albumPlaceOf(b)) ||
  level(sortOf(a.title), sortOf(b.title)) ||
  level(a.id, b.id);

/** The value most of `values` give, and of those the first given. */
const most = (values: ReadonlyArray<string | undefined>) => {
  const counted = new Map<string, number>();
  let best: string | undefined;
  for (const value of values) {
    if (value === undefined) continue;
    const times = (counted.get(value) ?? 0) + 1;
    counted.set(value, times);
    if (best === undefined || times > counted.get(best)!) best = value;
  }
  return best;
};

/** One album's tracks, which all have its name and album artist, gathered into it. */
const gather = (tracks: ReadonlyArray<Credited>): Gathered => {
  const ordered = tracks.toSorted(inAlbumOrder);
  const first = ordered[0]!;
  const name = ordered.map((track) => track.album!).reduce(shown);
  const albumArtist =
    first.albumArtist === undefined
      ? undefined
      : ordered.map((track) => track.albumArtist!).reduce(shown);
  const artists = new Set(ordered.map((track) => sorted(track.artist)));
  const shared =
    artists.size === 1 && first.artist !== undefined
      ? ordered.map((track) => track.artist!).reduce(shown)
      : undefined;
  const artist = albumArtist ?? shared;
  const years = ordered.flatMap((track) => yearOf(track.year) ?? []);
  const year = years.length === 0 ? undefined : String(Math.min(...years));
  const picture = most(ordered.map((track) => track.picture));
  return {
    album: {
      name,
      ...(artist === undefined ? {} : { artist }),
      ...(albumArtist === undefined ? {} : { albumArtist }),
      ...(year === undefined ? {} : { year }),
      tracks: ordered.length,
      seconds: ordered.reduce((total, track) => total + (track.seconds ?? 0), 0),
      ...(picture === undefined ? {} : { picture }),
    },
    name: sortOf(name),
    by: sortOf(albumArtist ?? ""),
    genres: new Set(ordered.flatMap((track) => sorted(track.genre) ?? [])),
    artists: new Set([
      ...ordered.flatMap((track) => sorted(track.artist) ?? []),
      ...(albumArtist === undefined ? [] : [sortOf(albumArtist)]),
    ]),
  };
};

/** The albums the tracks make: one for each album name and album artist. */
const albumsOf = (rows: ReadonlyArray<Credited>): ReadonlyArray<Gathered> => {
  const held = new Map<string, Array<Credited>>();
  for (const row of rows) {
    if (row.album === undefined) continue;
    const key = JSON.stringify([sortOf(row.album), sorted(row.albumArtist) ?? null]);
    const tracks = held.get(key) ?? [];
    tracks.push(row);
    held.set(key, tracks);
  }
  return [...held.values()].map(gather);
};

/** Which albums are asked for: those whose name or artist holds a text, of an artist, genre or year. */
type AlbumAsking = {
  readonly text: string;
  readonly artist?: string | undefined;
  readonly genre?: string | undefined;
  readonly year?: number | undefined;
};

/** The columns albums can be ordered by. */
export const albumSorts = ["name", "artist", "year"] as const;
type AlbumSortBy = (typeof albumSorts)[number];
type AlbumOrdering = { readonly sort: AlbumSortBy; readonly descending: boolean };
export const byName: AlbumOrdering = { sort: "name", descending: false };

/**
 * Whether an album is asked for. It is of an artist who it is by or any of its tracks
 * is by, and of a genre any of its tracks is of; its year is its earliest.
 */
const askedAlbum =
  ({ text, artist, genre, year }: AlbumAsking) =>
  ({ album, artists, genres }: Gathered) =>
    sortOf([album.name, album.artist ?? ""].join("\n")).includes(sortOf(text)) &&
    (artist === undefined || artists.has(sortOf(artist))) &&
    (genre === undefined || genres.has(sortOf(genre))) &&
    (year === undefined || yearOf(album.year) === year);

const keyIn = (gathered: Gathered, sort: AlbumSortBy) => {
  if (sort === "artist") return sorted(gathered.album.artist) ?? null;
  if (sort === "year") return yearOf(gathered.album.year) ?? null;
  return gathered.name;
};
const albumPlaceIn = (gathered: Gathered, { sort }: AlbumOrdering): Place => [
  keyIn(gathered, sort),
  gathered.name,
  gathered.by,
];

/** A place, with the order it is a place in, as a cursor carries it. */
const Marked = <S extends ReadonlyArray<string>>(sorts: S) =>
  Schema.fromJsonString(
    Schema.Tuple([
      Schema.Literals(sorts),
      Schema.Boolean,
      Schema.NullOr(Schema.Union([Schema.String, Schema.Number])),
      Schema.String,
      Schema.String,
    ]),
  );
const markedAlbum = Schema.decodeUnknownOption(Marked(albumSorts));
const markedArtist = Schema.decodeUnknownOption(Marked(["name"] as const));

/** A page of things in an order, from just after the place a cursor names. */
type Paged<A> = { readonly entries: ReadonlyArray<A>; readonly cursor: string | null };
type Page = { readonly after?: string | undefined; readonly take: number };

const paging = <A, B, S extends string>(
  all: ReadonlyArray<A>,
  placeIn: (each: A) => Place,
  ordering: { readonly sort: S; readonly descending: boolean },
  read: (cursor: string) => Option.Option<readonly [S, boolean, Place[0], string, string]>,
  page: Page,
  shownAs: (each: A) => B,
): Paged<B> => {
  const stand = standing(ordering);
  // A cursor that cannot be read, or was made under another order, reads from the start.
  const after = Option.fromNullishOr(page.after).pipe(
    Option.flatMap(read),
    Option.filter(
      ([sort, descending]) => sort === ordering.sort && descending === ordering.descending,
    ),
    Option.map(([, , key, first, second]): Place => [key, first, second]),
  );
  const rows = all
    .map((each) => [each, placeIn(each)] as const)
    .filter(([, place]) => Option.isNone(after) || stand(after.value, place) < 0)
    .toSorted(([, a], [, b]) => stand(a, b));
  const last = rows[page.take - 1];
  return {
    entries: rows.slice(0, page.take).map(([each]) => shownAs(each)),
    cursor:
      rows.length > page.take && last !== undefined
        ? JSON.stringify([ordering.sort, ordering.descending, ...last[1]])
        : null,
  };
};

/** A page of the albums asked for, in the order asked for. */
export const findAlbums = (
  rows: ReadonlyArray<Credited>,
  asking: AlbumAsking,
  ordering: AlbumOrdering,
  page: Page,
) =>
  paging(
    albumsOf(rows).filter(askedAlbum(asking)),
    (each) => albumPlaceIn(each, ordering),
    ordering,
    markedAlbum,
    page,
    (each): typeof Album.Type => each.album,
  );

/** How many albums are asked for, on all their pages together. */
export const countAlbums = (rows: ReadonlyArray<Credited>, asking: AlbumAsking) =>
  albumsOf(rows).filter(askedAlbum(asking)).length;

/**
 * Every artist, by each name a track or an album is written as being by. An artist's
 * tracks are those they or their album is by; their albums, those they or any of its
 * tracks is by: what the list of tracks and of albums give when asked for the artist.
 */
const artistsOf = (rows: ReadonlyArray<Credited>): ReadonlyArray<typeof Artist.Type> => {
  const held = new Map<string, { name: string; albums: number; tracks: number }>();
  for (const row of rows) {
    const names = [row.artist, row.albumArtist].filter((name) => name !== undefined);
    for (const name of names) {
      const before = held.get(sortOf(name));
      held.set(sortOf(name), {
        albums: 0,
        tracks: 0,
        ...before,
        name: shown(before?.name ?? name, name),
      });
    }
    // A track by an artist on their own album is one of their tracks, not two.
    for (const key of new Set(names.map(sortOf))) held.get(key)!.tracks += 1;
  }
  for (const { artists } of albumsOf(rows)) for (const key of artists) held.get(key)!.albums += 1;
  return [...held.values()];
};

/** A page of the artists whose name holds `text`, in order of name. */
export const findArtists = (rows: ReadonlyArray<Credited>, text: string, page: Page) =>
  paging(
    artistsOf(rows).filter((artist) => sortOf(artist.name).includes(sortOf(text))),
    (artist): Place => [sortOf(artist.name), "", ""],
    { sort: "name" as const, descending: false },
    markedArtist,
    page,
    (artist): typeof Artist.Type => artist,
  );

/** How many artists have a name that holds `text`. */
export const countArtists = (rows: ReadonlyArray<Credited>, text: string) =>
  artistsOf(rows).filter((artist) => sortOf(artist.name).includes(sortOf(text))).length;
