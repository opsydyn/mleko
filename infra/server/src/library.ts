import * as Domain from "@alchemy.run/domain";
import type { RuntimeContext } from "alchemy/RuntimeContext";
import { Context, Effect, Layer, Option, Schema } from "effect";

import { NotOwner, ownerOnly, Session } from "./actor.ts";
import { KeyRing } from "./keys.ts";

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
  Schema.TaggedStruct("Imported", stored),
]);

export class Track extends Domain.Aggregate("Track", {
  id: TrackId,
  state: TrackState,
  initial: { _tag: "Absent" },
  commands: [ImportTrack, DescribeTrack, RemoveTrack],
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
        title: track.title === trackId ? (title ?? track.title) : track.title,
        media: track.media,
        contentType: track.contentType,
        bytes: track.bytes,
      });
      return same(track, described) ? [] : [new TrackDescribed(described)];
    }),
    RemoveTrack: Effect.fn(function* (track) {
      yield* ownerOnly;
      return track._tag === "Absent" ? [] : [new TrackRemoved({})];
    }),
  },
  evolve: {
    TrackImported: (_, event) => ({ _tag: "Imported" as const, ...storedOf(event) }),
    TrackDescribed: (_, event) => ({ _tag: "Imported" as const, ...storedOf(event) }),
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
    TrackRemoved: () => unknownTrack,
  },
}) {}

/** One track as the list holds it. */
const TrackRow = Schema.Struct({ id: TrackId, ...stored });
export type TrackRow = typeof TrackRow.Type;

/** How a title is ordered, and text matched: without regard to case, or to space around it. */
export const sortOf = (title: string) => title.trim().toLowerCase();

/** What a search looks in: a track's title, artist and album, as text is matched. */
export const searchOf = (row: Pick<TrackRow, "title" | "artist" | "album">) =>
  sortOf([row.title, row.artist, row.album].filter((part) => part !== undefined).join("\n"));

/** A row's place in the list's order: by title, and by id where titles are the same. */
type Place = readonly [sort: string, id: string];
const Place = Schema.fromJsonString(Schema.Tuple([Schema.String, Schema.String]));

/** Where a page ended: the last row's place, which the next page starts after. */
const cursorOf = (row: TrackRow) => JSON.stringify([sortOf(row.title), row.id]);
/** The place a cursor names, or none where it is absent or cannot be read: the very start. */
export const placeOf = (cursor: string | undefined): Option.Option<Place> =>
  Option.flatMap(Option.fromNullishOr(cursor), Schema.decodeUnknownOption(Place));

type Page = { readonly after?: string | undefined; readonly take: number };
type Found = { readonly entries: ReadonlyArray<TrackRow>; readonly cursor: string | null };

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
    /** Tracks whose title, artist or album holds `text`, by title and then id, a page at a time. */
    readonly find: (text: string, page: Page) => Effect.Effect<Found, never, RuntimeContext>;
  }
>()("Library/TrackStore") {}

/**
 * A page of `rows`, which are in order and one more than `take` where more follow, with
 * the cursor to the next page where there is one.
 */
export const pageOf = (rows: ReadonlyArray<TrackRow>, take: number): Found => ({
  entries: rows.slice(0, take),
  cursor: rows.length > take ? cursorOf(rows[take - 1]!) : null,
});

const before = (a: Place, b: Place) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
const placeIn = (row: TrackRow): Place => [sortOf(row.title), row.id];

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
    find: (text, page) =>
      Effect.sync(() => {
        const after = placeOf(page.after);
        const rows = [...held.values()]
          .filter((row) => searchOf(row).includes(sortOf(text)))
          .filter((row) => Option.isNone(after) || before(after.value, placeIn(row)))
          .toSorted((a, b) => (before(placeIn(a), placeIn(b)) ? -1 : 1));
        return pageOf(rows.slice(0, page.take + 1), page.take);
      }),
  };
});

/**
 * Keeps the list of tracks: one row for each track, as it was last imported or described,
 * and none for a track that was removed.
 */
class TrackList extends Domain.Projection("TrackList", {
  from: [Track],
  key: Track,
  on: [TrackImported, TrackDescribed, TrackRemoved],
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

/**
 * The library's tracks whose title, artist or album holds `text`, in order of title; every
 * track where it is empty.
 */
export class FindTracks extends Domain.Query("FindTracks", {
  input: { text: Schema.String },
  success: TrackRow,
  paged: true,
  waitsFor: [TrackList],
  middleware: [Session],
}) {}

const FindTracksLive = FindTracks.toLayer(
  Effect.gen(function* () {
    const store = yield* TrackStore;
    return Effect.fn(function* ({ text }, page) {
      return yield* store.find(text, page);
    });
  }),
  { take: { default: 50, max: 200 } },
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

export class Library extends Domain.Model("Library", {
  aggregates: [Track, KeyRing],
  views: [TrackSummary],
  projections: [TrackList],
  queries: [FindTracks, TracksHolding],
}) {}

/** The list's writer and its readers, which all need a `TrackStore`. */
export const LibraryHandlers = Layer.mergeAll(TrackListLive, FindTracksLive, TracksHoldingLive);

/** What the Worker asks of the model across tracks, for an actor it has already found. */
export class LibraryApi extends Domain.Api("LibraryApi", {
  model: Library,
  commands: [],
  views: [],
  queries: ["FindTracks", "TracksHolding"],
}) {}
