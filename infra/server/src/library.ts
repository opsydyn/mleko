import * as Domain from "@alchemy.run/domain";
import type { RuntimeContext } from "alchemy/RuntimeContext";
import { Context, Effect, Layer, Option, Schema } from "effect";

import { NotOwner, ownerOnly, Session } from "./actor.ts";
import {
  Album,
  albumPlaceOf,
  albumSorts,
  Artist,
  byName,
  countAlbums,
  countArtists,
  findAlbums,
  findArtists,
} from "./albums.ts";
import { KeyRing } from "./keys.ts";
import { level, type Place, sortOf, sorted, standing, yearOf } from "./ordering.ts";

export { sortOf };

// Mleko's library as a model: a track is imported once, a view says what a client may
// know of one track, and a list of every track is kept in a store that can be searched.
// The audio itself never passes through here: the model records where a track's bytes
// are, not the bytes. Only the owner may change it, and only a known actor may read it
// (actor.ts).

export const TrackId = Schema.String.pipe(Schema.brand("TrackId"));
export type TrackId = typeof TrackId.Type;

// What a file's own tags may say of it, beside its title.
const tagged = {
  artist: Schema.optional(Schema.String),
  album: Schema.optional(Schema.String),
  genre: Schema.optional(Schema.String),
  /** Four digits. */
  year: Schema.optional(Schema.String),
  /** The recording's id at MusicBrainz, which names it on any server. */
  musicBrainz: Schema.optional(Schema.String),
  /**
   * The file's picture, by its content's hash: the bucket keeps the picture under it, so
   * tracks with the same picture have it stored once, and no event holds a picture.
   */
  picture: Schema.optional(Schema.String),
  /** How long the file runs, where the file says. */
  seconds: Schema.optional(Schema.Number),
  /** Who the album is by, where the tags say it apart from the track's artist. */
  albumArtist: Schema.optional(Schema.String),
  /** Where the track comes on its disc, from one. */
  trackNumber: Schema.optional(Schema.Int),
  /** Which of its album's discs the track is on, from one. */
  discNumber: Schema.optional(Schema.Int),
};

/** What is recorded of a track when its file has been stored. */
const stored = {
  title: Schema.String,
  /** The file's key in the bucket: its content's hash, so the same file is stored once. */
  media: Schema.String,
  contentType: Schema.String,
  bytes: Schema.Int,
  ...tagged,
};
type Stored = Schema.Struct.Type<typeof stored>;

/** Just what is recorded of a track, from anything that holds it; a tag not there stays left out. */
const storedOf = (from: Stored): Stored => ({
  title: from.title,
  media: from.media,
  contentType: from.contentType,
  bytes: from.bytes,
  ...(from.artist === undefined ? {} : { artist: from.artist }),
  ...(from.album === undefined ? {} : { album: from.album }),
  ...(from.genre === undefined ? {} : { genre: from.genre }),
  ...(from.year === undefined ? {} : { year: from.year }),
  ...(from.musicBrainz === undefined ? {} : { musicBrainz: from.musicBrainz }),
  ...(from.picture === undefined ? {} : { picture: from.picture }),
  ...(from.seconds === undefined ? {} : { seconds: from.seconds }),
  ...(from.albumArtist === undefined ? {} : { albumArtist: from.albumArtist }),
  ...(from.trackNumber === undefined ? {} : { trackNumber: from.trackNumber }),
  ...(from.discNumber === undefined ? {} : { discNumber: from.discNumber }),
});

export class TrackImported extends Domain.Event("TrackImported", stored) {}

/** The track is already in the library, with another file. */
export class AlreadyImported extends Domain.Rejection("AlreadyImported") {}

/** Add a stored file to the library as a track. Sending it again for the same file changes nothing. */
export class ImportTrack extends Domain.Command("ImportTrack", {
  input: { trackId: TrackId, ...stored },
  events: [TrackImported],
  rejects: [AlreadyImported, NotOwner],
  middleware: [Session],
}) {}

/** A track's file has been read again, and this is all that is now recorded of the track. */
export class TrackDescribed extends Domain.Event("TrackDescribed", stored) {}

/** There is no such track to describe. */
export class NotImported extends Domain.Rejection("NotImported") {}

/**
 * Record what a track's file says of it now, in place of what was read when it was
 * imported: its tags as a newer reader finds them. A tag the file no longer gives is
 * dropped. The title is left alone unless it is still the track's id, which is what a
 * track was called when nothing named it. Sending the same tags again changes nothing.
 */
export class DescribeTrack extends Domain.Command("DescribeTrack", {
  input: { trackId: TrackId, title: Schema.optional(Schema.String), ...tagged },
  events: [TrackDescribed],
  rejects: [NotImported, NotOwner],
  middleware: [Session],
}) {}

/**
 * The owner has given the track a picture, and this is all that is now recorded of the
 * track. The picture stands in place of any its file has until it is taken back.
 */
export class TrackPictureGiven extends Domain.Event("TrackPictureGiven", stored) {}

/**
 * Give a track a picture, by the hash the bucket keeps it under, in place of any its file
 * has. Reading the file's tags again leaves it standing. Giving the picture it was last
 * given changes nothing.
 */
export class GiveTrackPicture extends Domain.Command("GiveTrackPicture", {
  input: { trackId: TrackId, picture: Schema.String },
  events: [TrackPictureGiven],
  rejects: [NotImported, NotOwner],
  middleware: [Session],
}) {}

/**
 * The owner has taken back the picture they gave, and this is all that is now recorded of
 * the track: its file's own picture, or none.
 */
export class TrackPictureWithdrawn extends Domain.Event("TrackPictureWithdrawn", stored) {}

/**
 * Take back the picture a track was given. `picture` is what its file has, which the
 * track shows from now on; left out, it shows none. A track given no picture is left as
 * it is.
 */
export class WithdrawTrackPicture extends Domain.Command("WithdrawTrackPicture", {
  input: { trackId: TrackId, picture: Schema.optional(Schema.String) },
  events: [TrackPictureWithdrawn],
  rejects: [NotImported, NotOwner],
  middleware: [Session],
}) {}

/** The track is no longer in the library. Its id is free to be imported again. */
export class TrackRemoved extends Domain.Event("TrackRemoved", {}) {}

/**
 * Take a track out of the library. Its file is the Worker's to clear away, since the
 * model holds no bytes. Removing a track that is not there changes nothing.
 */
export class RemoveTrack extends Domain.Command("RemoveTrack", {
  input: { trackId: TrackId },
  events: [TrackRemoved],
  rejects: [NotOwner],
  middleware: [Session],
}) {}

/** Whether two records of a track say the same. */
const same = (a: Stored, b: Stored) => JSON.stringify(storedOf(a)) === JSON.stringify(storedOf(b));

const TrackState = Schema.Union([
  Schema.TaggedStruct("Absent", {}),
  Schema.TaggedStruct("Imported", {
    ...stored,
    /** Whether the owner gave the track its picture, which its file's tags then leave alone. */
    given: Schema.optional(Schema.Boolean),
  }),
]);
type TrackState = typeof TrackState.Type;

/** A track as an event records it, with a picture the owner gave still marked as given. */
const kept = (track: TrackState, event: Stored) => ({
  _tag: "Imported" as const,
  ...storedOf(event),
  ...(track._tag === "Imported" && track.given === true ? { given: true } : {}),
});

export class Track extends Domain.Aggregate("Track", {
  id: TrackId,
  state: TrackState,
  initial: { _tag: "Absent" },
  commands: [ImportTrack, DescribeTrack, GiveTrackPicture, WithdrawTrackPicture, RemoveTrack],
  keyOf: (command) => command.trackId,
  decide: {
    ImportTrack: Effect.fn(function* (track, file) {
      yield* ownerOnly;
      if (track._tag === "Absent") return [new TrackImported(storedOf(file))];
      return track.media === file.media ? [] : yield* new AlreadyImported();
    }),
    DescribeTrack: Effect.fn(function* (track, { trackId, title, ...tags }) {
      yield* ownerOnly;
      if (track._tag === "Absent") return yield* new NotImported();
      const described = storedOf({
        ...tags,
        // A picture the owner gave stands, whatever the file has.
        picture: track.given === true ? track.picture : tags.picture,
        title: track.title === trackId ? (title ?? track.title) : track.title,
        media: track.media,
        contentType: track.contentType,
        bytes: track.bytes,
      });
      return same(track, described) ? [] : [new TrackDescribed(described)];
    }),
    GiveTrackPicture: Effect.fn(function* (track, { picture }) {
      yield* ownerOnly;
      if (track._tag === "Absent") return yield* new NotImported();
      return track.given === true && track.picture === picture
        ? []
        : [new TrackPictureGiven(storedOf({ ...track, picture }))];
    }),
    WithdrawTrackPicture: Effect.fn(function* (track, { picture }) {
      yield* ownerOnly;
      if (track._tag === "Absent") return yield* new NotImported();
      return track.given === true
        ? [new TrackPictureWithdrawn(storedOf({ ...track, picture }))]
        : [];
    }),
    RemoveTrack: Effect.fn(function* (track) {
      yield* ownerOnly;
      return track._tag === "Absent" ? [] : [new TrackRemoved({})];
    }),
  },
  evolve: {
    TrackImported: (_, event) => ({ _tag: "Imported" as const, ...storedOf(event) }),
    TrackDescribed: kept,
    TrackPictureGiven: (_, event) => ({
      _tag: "Imported" as const,
      ...storedOf(event),
      given: true,
    }),
    TrackPictureWithdrawn: (_, event) => ({ _tag: "Imported" as const, ...storedOf(event) }),
    TrackRemoved: () => ({ _tag: "Absent" as const }),
  },
}) {}

/** What a client reads of a track that is not in the library. */
const unknownTrack = { title: "", media: null, contentType: "", bytes: 0 };

/** What a client may read of a track: enough to list it and to fetch its audio. */
export class TrackSummary extends Domain.View("TrackSummary", {
  from: [Track],
  key: Track,
  state: Schema.Struct({ ...stored, media: Schema.NullOr(Schema.String) }),
  initial: unknownTrack,
  evolve: {
    TrackImported: (_, event) => storedOf(event),
    TrackDescribed: (_, event) => storedOf(event),
    TrackPictureGiven: (_, event) => storedOf(event),
    TrackPictureWithdrawn: (_, event) => storedOf(event),
    TrackRemoved: () => unknownTrack,
  },
}) {}

/** One track as the list holds it. */
const TrackRow = Schema.Struct({ id: TrackId, ...stored });
export type TrackRow = typeof TrackRow.Type;

/** What a search looks in: a track's title, artist and album, as text is matched. */
export const searchOf = (row: Pick<TrackRow, "title" | "artist" | "album">) =>
  sortOf([row.title, row.artist, row.album].filter((part) => part !== undefined).join("\n"));

/** The columns the list can be ordered by. */
export const trackSorts = [
  "title",
  "artist",
  "album",
  "genre",
  "year",
  "format",
  "length",
] as const;
export type TrackSortBy = (typeof trackSorts)[number];

/** The short name of each kind of file, by the content type it is stored with. */
const formats: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/flac": "flac",
  "audio/x-flac": "flac",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/ogg": "ogg",
  "audio/opus": "opus",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
};
/** The kind of file a content type names, or nothing where the list has no name for it. */
const formatOf = (contentType: string): string | undefined =>
  formats[sortOf(contentType.split(";")[0]!)];

/**
 * What a row is ordered by in each column, and matched by in a filter: text without
 * regard to case, a year and a length as numbers. Nothing where the track does not say.
 * By album, an album's tracks come together and in their order on it.
 */
export const keysOf = (
  row: Pick<
    TrackRow,
    | "title"
    | "artist"
    | "album"
    | "genre"
    | "year"
    | "contentType"
    | "seconds"
    | "albumArtist"
    | "discNumber"
    | "trackNumber"
  >,
): Record<TrackSortBy, string | number | undefined> => ({
  title: sortOf(row.title),
  artist: sorted(row.artist),
  album: albumPlaceOf(row),
  genre: sorted(row.genre),
  year: yearOf(row.year),
  format: formatOf(row.contentType),
  length: row.seconds,
});

/**
 * Which tracks are asked for: those a text is in, of one genre, year or kind of file, on
 * an album, or by an artist, who is the track's or its album's. An album artist of ""
 * asks for the tracks whose tags name none, which is how an album with none is asked for.
 */
export type Asking = {
  readonly text: string;
  readonly genre?: string | undefined;
  readonly year?: number | undefined;
  readonly format?: string | undefined;
  readonly album?: string | undefined;
  readonly artist?: string | undefined;
  readonly albumArtist?: string | undefined;
};
/** The order they are asked for in. */
export type Ordering = { readonly sort: TrackSortBy; readonly descending: boolean };
/** The list's own order: by title, upward. */
export const byTitle: Ordering = { sort: "title", descending: false };

// A row's place in an order: what it says in the order's column, or null where it says
// nothing, then its title and its id, which settle rows the column leaves level.
/** A place, with the order it is a place in. */
const Marked = Schema.fromJsonString(
  Schema.Tuple([
    Schema.Literals(trackSorts),
    Schema.Boolean,
    Schema.NullOr(Schema.Union([Schema.String, Schema.Number])),
    Schema.String,
    Schema.String,
  ]),
);

const placeIn = (row: TrackRow, { sort }: Ordering): Place => [
  keysOf(row)[sort] ?? null,
  sortOf(row.title),
  row.id,
];
/** Where a page ended: its order, and the last row's place in it, which the next page starts after. */
const cursorOf = (row: TrackRow, ordering: Ordering) =>
  JSON.stringify([ordering.sort, ordering.descending, ...placeIn(row, ordering)]);
/**
 * The place a cursor names, or none where it is absent, cannot be read, or was made
 * under another order: the very start.
 */
export const placeOf = (cursor: string | undefined, ordering: Ordering): Option.Option<Place> =>
  Option.fromNullishOr(cursor).pipe(
    Option.flatMap(Schema.decodeUnknownOption(Marked)),
    Option.filter(
      ([sort, descending]) => sort === ordering.sort && descending === ordering.descending,
    ),
    Option.map(([, , key, title, id]): Place => [key, title, id]),
  );

type Page = { readonly after?: string | undefined; readonly take: number };
type Found = { readonly entries: ReadonlyArray<TrackRow>; readonly cursor: string | null };

/** One value a filter can take, and how many tracks have it. */
const Facet = Schema.Struct({ value: Schema.String, tracks: Schema.Int });
/** Every value each filter can take in this library. */
const Facets = Schema.Struct({
  genres: Schema.Array(Facet),
  years: Schema.Array(Facet),
  formats: Schema.Array(Facet),
});
type Facets = typeof Facets.Type;

/** Where the list of tracks is kept: a database on the server, and memory in a story. */
export class TrackStore extends Context.Service<
  TrackStore,
  {
    /** Writes each row over any with its id, so the same track recorded twice is one row. */
    readonly record: (rows: ReadonlyArray<TrackRow>) => Effect.Effect<void, never, RuntimeContext>;
    /** Takes the rows with these ids out. An id with no row is passed over. */
    readonly remove: (ids: ReadonlyArray<TrackId>) => Effect.Effect<void, never, RuntimeContext>;
    /** How many tracks have this file. */
    readonly holding: (media: string) => Effect.Effect<number, never, RuntimeContext>;
    /** How many tracks have this picture. */
    readonly showing: (picture: string) => Effect.Effect<number, never, RuntimeContext>;
    /**
     * The tracks asked for, a page at a time, in the order asked for. A track that says
     * nothing in the order's column comes last whichever way it runs, and tracks level in
     * it stand by title and then id.
     */
    readonly find: (
      asking: Asking,
      ordering: Ordering,
      page: Page,
    ) => Effect.Effect<Found, never, RuntimeContext>;
    /** How many tracks are asked for, on every page of them together. */
    readonly count: (asking: Asking) => Effect.Effect<number, never, RuntimeContext>;
    /** Each genre, year and kind of file in the library, in order, with its tracks counted. */
    readonly facets: Effect.Effect<Facets, never, RuntimeContext>;
    /** Every track that names an album or an artist, which albums and artists are read from. */
    readonly credited: Effect.Effect<ReadonlyArray<TrackRow>, never, RuntimeContext>;
  }
>()("Library/TrackStore") {}

/**
 * A page of `rows`, which are in order and one more than `take` where more follow, with
 * the cursor to the next page where there is one.
 */
export const pageOf = (rows: ReadonlyArray<TrackRow>, take: number, ordering: Ordering): Found => ({
  entries: rows.slice(0, take),
  cursor: rows.length > take ? cursorOf(rows[take - 1]!, ordering) : null,
});

/** Whether a row is one of those asked for. */
const asked =
  ({ text, genre, year, format, album, artist, albumArtist }: Asking) =>
  (row: TrackRow) => {
    const keys = keysOf(row);
    return (
      searchOf(row).includes(sortOf(text)) &&
      (genre === undefined || keys.genre === sortOf(genre)) &&
      (year === undefined || keys.year === year) &&
      (format === undefined || keys.format === sortOf(format)) &&
      (album === undefined || sorted(row.album) === sortOf(album)) &&
      (artist === undefined ||
        sorted(row.artist) === sortOf(artist) ||
        sorted(row.albumArtist) === sortOf(artist)) &&
      (albumArtist === undefined || (sorted(row.albumArtist) ?? "") === sortOf(albumArtist))
    );
  };

/** The values `said` gives across `rows`, in order, with the rows that give each counted. */
const tally = <K extends string | number>(
  rows: ReadonlyArray<TrackRow>,
  said: (row: TrackRow) => readonly [key: K, value: string] | undefined,
) => {
  const held = new Map<K, { value: string; tracks: number }>();
  for (const row of rows) {
    const each = said(row);
    if (each === undefined) continue;
    const [key, value] = each;
    const before = held.get(key);
    // Where a value is written more than one way, the first as text is ordered is shown.
    held.set(key, {
      value: before === undefined || value < before.value ? value : before.value,
      tracks: (before?.tracks ?? 0) + 1,
    });
  }
  return [...held.entries()].toSorted(([a], [b]) => level(a, b)).map(([, facet]) => facet);
};

/** The list held in memory, for stories and tests. */
export const MemoryTrackStore = Layer.sync(TrackStore, () => {
  const held = new Map<string, TrackRow>();
  return {
    record: (rows) =>
      Effect.sync(() => {
        for (const row of rows) held.set(row.id, row);
      }),
    remove: (ids) =>
      Effect.sync(() => {
        for (const id of ids) held.delete(id);
      }),
    holding: (media) =>
      Effect.sync(() => [...held.values()].filter((row) => row.media === media).length),
    showing: (picture) =>
      Effect.sync(() => [...held.values()].filter((row) => row.picture === picture).length),
    find: (asking, ordering, page) =>
      Effect.sync(() => {
        const after = placeOf(page.after, ordering);
        const stand = standing(ordering);
        const rows = [...held.values()]
          .filter(asked(asking))
          .filter((row) => Option.isNone(after) || stand(after.value, placeIn(row, ordering)) < 0)
          .toSorted((a, b) => stand(placeIn(a, ordering), placeIn(b, ordering)));
        return pageOf(rows.slice(0, page.take + 1), page.take, ordering);
      }),
    count: (asking) => Effect.sync(() => [...held.values()].filter(asked(asking)).length),
    credited: Effect.sync(() =>
      [...held.values()].filter(
        (row) =>
          row.album !== undefined || row.artist !== undefined || row.albumArtist !== undefined,
      ),
    ),
    facets: Effect.sync(() => {
      const rows = [...held.values()];
      return {
        genres: tally(rows, (row) =>
          row.genre === undefined ? undefined : ([sortOf(row.genre), row.genre] as const),
        ),
        years: tally(rows, (row) => {
          const year = yearOf(row.year);
          return year === undefined ? undefined : ([year, String(year)] as const);
        }),
        formats: tally(rows, (row) => {
          const format = formatOf(row.contentType);
          return format === undefined ? undefined : ([format, format] as const);
        }),
      };
    }),
  };
});

/**
 * Keeps the list of tracks: one row for each track, as its last event records it, and
 * none for a track that was removed.
 */
class TrackList extends Domain.Projection("TrackList", {
  from: [Track],
  key: Track,
  on: [TrackImported, TrackDescribed, TrackPictureGiven, TrackPictureWithdrawn, TrackRemoved],
}) {}

const TrackListLive = TrackList.toLayer(
  Effect.gen(function* () {
    const store = yield* TrackStore;
    return Effect.fn(function* (batch) {
      // A batch may hold several events of one track. Only its last says how it ends up.
      const last = new Map(batch.map((each) => [each.key.id, each.event] as const));
      const rows: Array<TrackRow> = [];
      const gone: Array<TrackId> = [];
      for (const [id, event] of last)
        if (event._tag === "TrackRemoved") gone.push(id);
        else rows.push({ id, ...storedOf(event) });
      yield* store.record(rows);
      yield* store.remove(gone);
    });
  }),
);

/** Which tracks a query is asked for: see `Asking`. */
const asking = {
  text: Schema.String,
  genre: Schema.optional(Schema.String),
  year: Schema.optional(Schema.Int),
  format: Schema.optional(Schema.String),
  album: Schema.optional(Schema.String),
  artist: Schema.optional(Schema.String),
  albumArtist: Schema.optional(Schema.String),
};

/**
 * The library's tracks whose title, artist or album holds `text`, every track where it is
 * empty, and of those only the ones of a genre, year or kind of file where one is given.
 * They come in order of title unless another column is asked for.
 */
export class FindTracks extends Domain.Query("FindTracks", {
  input: {
    ...asking,
    sort: Schema.optional(Schema.Literals(trackSorts)),
    descending: Schema.optional(Schema.Boolean),
  },
  success: TrackRow,
  paged: true,
  waitsFor: [TrackList],
  middleware: [Session],
}) {}

const FindTracksLive = FindTracks.toLayer(
  Effect.gen(function* () {
    const store = yield* TrackStore;
    return Effect.fn(function* ({ sort, descending, ...which }, page) {
      return yield* store.find(
        which,
        { sort: sort ?? byTitle.sort, descending: descending ?? byTitle.descending },
        page,
      );
    });
  }),
  { take: { default: 50, max: 200 } },
);

/** How many tracks `FindTracks` would give for the same asking, on all its pages together. */
export class CountTracks extends Domain.Query("CountTracks", {
  input: asking,
  success: Schema.Int,
  waitsFor: [TrackList],
  middleware: [Session],
}) {}

const CountTracksLive = CountTracks.toLayer(
  Effect.gen(function* () {
    const store = yield* TrackStore;
    return Effect.fn(function* (which) {
      return yield* store.count(which);
    });
  }),
);

/** Each genre, year and kind of file in the library, with the tracks that have it counted. */
export class TrackFacets extends Domain.Query("TrackFacets", {
  input: {},
  success: Facets,
  waitsFor: [TrackList],
  middleware: [Session],
}) {}

const TrackFacetsLive = TrackFacets.toLayer(
  Effect.gen(function* () {
    const store = yield* TrackStore;
    return Effect.fn(function* () {
      return yield* store.facets;
    });
  }),
);

/** Which albums a query is asked for: see `AlbumAsking`. */
const albumAsking = {
  text: Schema.String,
  artist: Schema.optional(Schema.String),
  genre: Schema.optional(Schema.String),
  year: Schema.optional(Schema.Int),
};

/**
 * The albums the library's tracks make (albums.ts) whose name or artist holds `text`,
 * and of those only the ones of an artist, genre or year where one is given. They come
 * in order of name unless another column is asked for.
 */
export class FindAlbums extends Domain.Query("FindAlbums", {
  input: {
    ...albumAsking,
    sort: Schema.optional(Schema.Literals(albumSorts)),
    descending: Schema.optional(Schema.Boolean),
  },
  success: Album,
  paged: true,
  waitsFor: [TrackList],
  middleware: [Session],
}) {}

const FindAlbumsLive = FindAlbums.toLayer(
  Effect.gen(function* () {
    const store = yield* TrackStore;
    return Effect.fn(function* ({ sort, descending, ...which }, page) {
      const ordering = { sort: sort ?? byName.sort, descending: descending ?? byName.descending };
      return findAlbums(yield* store.credited, which, ordering, page);
    });
  }),
  { take: { default: 50, max: 200 } },
);

/** How many albums `FindAlbums` would give for the same asking, on all its pages together. */
export class CountAlbums extends Domain.Query("CountAlbums", {
  input: albumAsking,
  success: Schema.Int,
  waitsFor: [TrackList],
  middleware: [Session],
}) {}

const CountAlbumsLive = CountAlbums.toLayer(
  Effect.gen(function* () {
    const store = yield* TrackStore;
    return Effect.fn(function* (which) {
      return countAlbums(yield* store.credited, which);
    });
  }),
);

/** The artists of the library's tracks and albums whose name holds `text`, in order of name. */
export class FindArtists extends Domain.Query("FindArtists", {
  input: { text: Schema.String },
  success: Artist,
  paged: true,
  waitsFor: [TrackList],
  middleware: [Session],
}) {}

const FindArtistsLive = FindArtists.toLayer(
  Effect.gen(function* () {
    const store = yield* TrackStore;
    return Effect.fn(function* ({ text }, page) {
      return findArtists(yield* store.credited, text, page);
    });
  }),
  { take: { default: 50, max: 200 } },
);

/** How many artists `FindArtists` would give for the same text, on all its pages together. */
export class CountArtists extends Domain.Query("CountArtists", {
  input: { text: Schema.String },
  success: Schema.Int,
  waitsFor: [TrackList],
  middleware: [Session],
}) {}

const CountArtistsLive = CountArtists.toLayer(
  Effect.gen(function* () {
    const store = yield* TrackStore;
    return Effect.fn(function* ({ text }) {
      return countArtists(yield* store.credited, text);
    });
  }),
);

/**
 * How many tracks in the library have this file. A file is kept once however many tracks
 * have it, so it may be cleared away only when this is none.
 */
export class TracksHolding extends Domain.Query("TracksHolding", {
  input: { media: Schema.String },
  success: Schema.Int,
  waitsFor: [TrackList],
  middleware: [Session],
}) {}

const TracksHoldingLive = TracksHolding.toLayer(
  Effect.gen(function* () {
    const store = yield* TrackStore;
    return Effect.fn(function* ({ media }) {
      return yield* store.holding(media);
    });
  }),
);

/**
 * How many tracks in the library have this picture. As with a file, a picture is kept
 * once however many tracks have it, and may be cleared away only when this is none.
 */
export class TracksShowing extends Domain.Query("TracksShowing", {
  input: { picture: Schema.String },
  success: Schema.Int,
  waitsFor: [TrackList],
  middleware: [Session],
}) {}

const TracksShowingLive = TracksShowing.toLayer(
  Effect.gen(function* () {
    const store = yield* TrackStore;
    return Effect.fn(function* ({ picture }) {
      return yield* store.showing(picture);
    });
  }),
);

export class Library extends Domain.Model("Library", {
  aggregates: [Track, KeyRing],
  views: [TrackSummary],
  projections: [TrackList],
  queries: [
    FindTracks,
    CountTracks,
    TrackFacets,
    FindAlbums,
    CountAlbums,
    FindArtists,
    CountArtists,
    TracksHolding,
    TracksShowing,
  ],
}) {}

/** The list's writer and its readers, which all need a `TrackStore`. */
export const LibraryHandlers = Layer.mergeAll(
  TrackListLive,
  FindTracksLive,
  CountTracksLive,
  TrackFacetsLive,
  FindAlbumsLive,
  CountAlbumsLive,
  FindArtistsLive,
  CountArtistsLive,
  TracksHoldingLive,
  TracksShowingLive,
);

/** What the Worker asks of the model across tracks, for an actor it has already found. */
export class LibraryApi extends Domain.Api("LibraryApi", {
  model: Library,
  commands: [],
  views: [],
  queries: [
    "FindTracks",
    "CountTracks",
    "TrackFacets",
    "FindAlbums",
    "CountAlbums",
    "FindArtists",
    "CountArtists",
    "TracksHolding",
    "TracksShowing",
  ],
}) {}
