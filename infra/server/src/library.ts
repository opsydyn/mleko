import * as Domain from "@alchemy.run/domain";
import type { RuntimeContext } from "alchemy/RuntimeContext";
import { Context, Effect, Layer, Option, Schema } from "effect";

// Mleko's library as a model: a track is imported once, a view says what a client may
// know of one track, and a list of every track is kept in a store that can be searched.
// The audio itself never passes through here: the model records where a track's bytes
// are, not the bytes.

export const TrackId = Schema.String.pipe(Schema.brand("TrackId"));
export type TrackId = typeof TrackId.Type;

/** What is recorded of a track when its file has been stored. */
const stored = {
  title: Schema.String,
  /** The file's key in the bucket: its content's hash, so the same file is stored once. */
  media: Schema.String,
  contentType: Schema.String,
  bytes: Schema.Int,
};

export class TrackImported extends Domain.Event("TrackImported", stored) {}

/** The track is already in the library, with another file. */
export class AlreadyImported extends Domain.Rejection("AlreadyImported") {}

/** Add a stored file to the library as a track. Sending it again for the same file changes nothing. */
export class ImportTrack extends Domain.Command("ImportTrack", {
  input: { trackId: TrackId, ...stored },
  events: [TrackImported],
  rejects: [AlreadyImported],
}) {}

const TrackState = Schema.Union([
  Schema.TaggedStruct("Absent", {}),
  Schema.TaggedStruct("Imported", stored),
]);

export class Track extends Domain.Aggregate("Track", {
  id: TrackId,
  state: TrackState,
  initial: { _tag: "Absent" },
  commands: [ImportTrack],
  keyOf: (command) => command.trackId,
  decide: {
    ImportTrack: (track, file) =>
      track._tag === "Absent"
        ? [
            new TrackImported({
              title: file.title,
              media: file.media,
              contentType: file.contentType,
              bytes: file.bytes,
            }),
          ]
        : track.media === file.media
          ? []
          : new AlreadyImported(),
  },
  evolve: {
    TrackImported: (_, event) => ({
      _tag: "Imported" as const,
      title: event.title,
      media: event.media,
      contentType: event.contentType,
      bytes: event.bytes,
    }),
  },
}) {}

/** What a client may read of a track: enough to list it and to fetch its audio. */
export class TrackSummary extends Domain.View("TrackSummary", {
  from: [Track],
  key: Track,
  state: Schema.Struct({
    title: Schema.String,
    media: Schema.NullOr(Schema.String),
    contentType: Schema.String,
    bytes: Schema.Int,
  }),
  initial: { title: "", media: null, contentType: "", bytes: 0 },
  evolve: {
    TrackImported: (_, event) => ({
      title: event.title,
      media: event.media,
      contentType: event.contentType,
      bytes: event.bytes,
    }),
  },
}) {}

/** One track as the list holds it. */
const TrackRow = Schema.Struct({ id: TrackId, ...stored });
export type TrackRow = typeof TrackRow.Type;

/** How a title is ordered and matched: without regard to case, or to space around it. */
export const sortOf = (title: string) => title.trim().toLowerCase();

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
    /** Tracks whose title holds `text`, by title and then id, a page at a time. */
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
    find: (text, page) =>
      Effect.sync(() => {
        const after = placeOf(page.after);
        const rows = [...held.values()]
          .filter((row) => sortOf(row.title).includes(sortOf(text)))
          .filter((row) => Option.isNone(after) || before(after.value, placeIn(row)))
          .toSorted((a, b) => (before(placeIn(a), placeIn(b)) ? -1 : 1));
        return pageOf(rows.slice(0, page.take + 1), page.take);
      }),
  };
});

/** Keeps the list of tracks: one row for each track imported. */
class TrackList extends Domain.Projection("TrackList", {
  from: [Track],
  key: Track,
  on: [TrackImported],
}) {}

const TrackListLive = TrackList.toLayer(
  Effect.gen(function* () {
    const store = yield* TrackStore;
    return Effect.fn(function* (batch) {
      yield* store.record(
        batch.map(({ key, event }) => ({
          id: key.id,
          title: event.title,
          media: event.media,
          contentType: event.contentType,
          bytes: event.bytes,
        })),
      );
    });
  }),
);

/** The library's tracks whose title holds `text`, in order of title; every track where it is empty. */
export class FindTracks extends Domain.Query("FindTracks", {
  input: { text: Schema.String },
  success: TrackRow,
  paged: true,
  waitsFor: [TrackList],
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

export class Library extends Domain.Model("Library", {
  aggregates: [Track],
  views: [TrackSummary],
  projections: [TrackList],
  queries: [FindTracks],
}) {}

/** The list's writer and its reader, which both need a `TrackStore`. */
export const LibraryHandlers = Layer.mergeAll(TrackListLive, FindTracksLive);

/** What the Worker asks of the model across tracks. Nothing here checks who is asking. */
export class LibraryApi extends Domain.Api("LibraryApi", {
  model: Library,
  commands: [],
  views: [],
  queries: ["FindTracks"],
}) {}
