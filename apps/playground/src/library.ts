import { Effect, Layer, Option, type Redacted, Ref, Schema, Semaphore, Stream } from "effect";
import type { TrackTags } from "@mleko/audio";
import { FetchHttpClient, type HttpClient } from "effect/http";
import { Command } from "effect/ui";
import { ProtocolFailure } from "@opsydyn/opensubsonic-effect";
import { prepareDecoder } from "./audio-workers";
import { reached } from "./milestones";
import {
  albumSorts,
  arriving,
  sourceSorts,
  type AlbumsAsked,
  type Arranged,
  type Arriving,
  type MusicSource,
  type SourceAlbum,
  type SourceTrack,
} from "./music-source";
import { keptSizes, keptTracks, type KeptTracks } from "./kept-tracks";
import { mlekoSource } from "./source-mleko";
import { openSubsonicSource, reasonFor } from "./source-opensubsonic";

// A music library the Player can reach: Mleko's own server, or an OpenSubsonic one such
// as Navidrome. Log in, look for tracks, and fetch one onto deck A. The server's address
// and the user's name stay only while the page is open.

/** A track a search found, as the library's table shows it. */
export const LibraryRow = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  artist: Schema.optionalKey(Schema.String),
  album: Schema.optionalKey(Schema.String),
  genre: Schema.optionalKey(Schema.String),
  year: Schema.optionalKey(Schema.Number),
  /** The kind of file, such as `flac`. */
  format: Schema.optionalKey(Schema.String),
  /** How long it runs, in seconds. */
  seconds: Schema.optionalKey(Schema.Number),
  /** The library's name for its cover, which `FetchCover` gives an address for. */
  cover: Schema.optionalKey(Schema.String),
});

const Facet = Schema.Struct({ value: Schema.String, tracks: Schema.Number });
/** Each genre, year and kind of file a library holds, with its tracks counted. */
export const LibraryFacets = Schema.Struct({
  genres: Schema.Array(Facet),
  years: Schema.Array(Facet),
  formats: Schema.Array(Facet),
});

/** An album the library's albums show, as the tracks make it. */
export const LibraryAlbum = Schema.Struct({
  /** The library's own name for it, which its tracks are asked for by. */
  id: Schema.String,
  name: Schema.String,
  artist: Schema.optionalKey(Schema.String),
  year: Schema.optionalKey(Schema.Number),
  tracks: Schema.Number,
  seconds: Schema.Number,
  cover: Schema.optionalKey(Schema.String),
});

/** An artist the library's artists show. */
export const LibraryArtist = Schema.Struct({
  /** The library's own name for them, which their albums are asked for by. */
  id: Schema.String,
  name: Schema.String,
  // How many albums and tracks are theirs, where the library says.
  albums: Schema.optionalKey(Schema.Number),
  tracks: Schema.optionalKey(Schema.Number),
});

/** Why the library could not do what was asked, as the panel prints it. */
const LibraryFailure = Schema.Struct({ reason: Schema.String });

export class ConnectLibrary extends Command.Service<ConnectLibrary>()("mleko/ConnectLibrary", {
  args: {
    url: Schema.String,
    username: Schema.String,
    password: Schema.Redacted(Schema.String),
  },
  // The server's name and version, as it gives them; whether it orders and filters its
  // whole library itself; and what it can be filtered by.
  success: Schema.Struct({
    name: Schema.String,
    arranges: Schema.Boolean,
    facets: LibraryFacets,
    // Whether it lists its albums and artists.
    shelved: Schema.Boolean,
  }),
  error: LibraryFailure,
  mode: "switch",
}) {}

export class SearchLibrary extends Command.Service<SearchLibrary>()("mleko/SearchLibrary", {
  // What to look for, and where the page starts: an earlier page's `next`, or the start.
  // `settle` is for a search made as its words are typed: it waits a moment first, and
  // the next key typed takes its place before it is sent.
  args: {
    query: Schema.String,
    from: Schema.optionalKey(Schema.String),
    settle: Schema.optionalKey(Schema.Boolean),
    // Asked of a library that arranges itself: the order, and one genre, year or kind of file.
    order: Schema.optionalKey(
      Schema.Struct({ by: Schema.Literals(sourceSorts), descending: Schema.Boolean }),
    ),
    genre: Schema.optionalKey(Schema.String),
    year: Schema.optionalKey(Schema.Number),
    format: Schema.optionalKey(Schema.String),
  },
  // A page of the tracks that match; where the next starts, or null on the last; and how
  // many match on every page together, or null where the library does not say.
  success: Schema.Struct({
    rows: Schema.Array(LibraryRow),
    next: Schema.NullOr(Schema.String),
    total: Schema.NullOr(Schema.Number),
  }),
  error: LibraryFailure,
  mode: "switch",
}) {}

/** A page of the library's albums, as a search of its tracks is one of its tracks. */
export class BrowseAlbums extends Command.Service<BrowseAlbums>()("mleko/BrowseAlbums", {
  args: {
    query: Schema.String,
    from: Schema.optionalKey(Schema.String),
    settle: Schema.optionalKey(Schema.Boolean),
    order: Schema.optionalKey(
      Schema.Struct({ by: Schema.Literals(albumSorts), descending: Schema.Boolean }),
    ),
    artist: Schema.optionalKey(Schema.String),
    genre: Schema.optionalKey(Schema.String),
    year: Schema.optionalKey(Schema.Number),
  },
  success: Schema.Struct({
    albums: Schema.Array(LibraryAlbum),
    next: Schema.NullOr(Schema.String),
    total: Schema.NullOr(Schema.Number),
  }),
  error: LibraryFailure,
  mode: "switch",
}) {}

/** A page of the library's artists. */
export class BrowseArtists extends Command.Service<BrowseArtists>()("mleko/BrowseArtists", {
  args: {
    query: Schema.String,
    from: Schema.optionalKey(Schema.String),
    settle: Schema.optionalKey(Schema.Boolean),
  },
  success: Schema.Struct({
    artists: Schema.Array(LibraryArtist),
    next: Schema.NullOr(Schema.String),
    total: Schema.NullOr(Schema.Number),
  }),
  error: LibraryFailure,
  mode: "switch",
}) {}

/** Every track of one album, in its own order. */
export class OpenAlbum extends Command.Service<OpenAlbum>()("mleko/OpenAlbum", {
  args: { id: Schema.String },
  success: Schema.Struct({ rows: Schema.Array(LibraryRow) }),
  error: LibraryFailure,
  mode: "switch",
}) {}

export class FetchSong extends Command.Service<FetchSong>()("mleko/FetchSong", {
  args: { id: Schema.String },
  error: LibraryFailure,
  mode: "switch",
}) {}

/**
 * The tracks played on through, in order: the list a track was picked from
 * (docs/adr/0032-listening-like-a-streaming-service.md, slice 3).
 */
export class QueueTracks extends Command.Service<QueueTracks>()("mleko/QueueTracks", {
  args: { ids: Schema.Array(Schema.String) },
  mode: "switch",
}) {}

/**
 * Reads the next track whole into what is kept, once the track on the deck has come, so it
 * plays with no network when its turn comes (ADR 0032, slice 3b).
 */
export class ReadAhead extends Command.Service<ReadAhead>()("mleko/ReadAhead", {
  args: { id: Schema.String },
  mode: "switch",
}) {}

/** How much the Player keeps of the tracks it has played, of how much it may keep. */
const KeptUsage = Schema.Struct({
  used: Schema.Number,
  size: Schema.Number,
  tracks: Schema.Number,
});

/** How much is kept (docs/adr/0032-listening-like-a-streaming-service.md, slice 2). */
export class CountKept extends Command.Service<CountKept>()("mleko/CountKept", {
  success: KeptUsage,
  mode: "switch",
}) {}

/** Keeps no more than `size` bytes of played tracks, letting the least lately played go. */
export class ResizeKept extends Command.Service<ResizeKept>()("mleko/ResizeKept", {
  args: { size: Schema.Literals(keptSizes) },
  success: KeptUsage,
  mode: "switch",
}) {}

/** Lets every kept track go. */
export class ClearKept extends Command.Service<ClearKept>()("mleko/ClearKept", {
  success: KeptUsage,
  mode: "switch",
}) {}

/**
 * A cover, by the name a found track gave for it, as an address an `<img>` can load: an
 * object URL the library keeps while a page of tracks that has the cover is shown, or
 * null where there is no picture to be had. Many are asked for at once, and a few are
 * fetched at a time.
 */
export class FetchCover extends Command.Service<FetchCover>()("mleko/FetchCover", {
  args: { cover: Schema.String },
  success: Schema.Struct({ cover: Schema.String, address: Schema.NullOr(Schema.String) }),
  error: LibraryFailure,
  mode: "concurrent",
}) {}

const failed = (error: { readonly _tag: string }) => ({ reason: reasonFor(error) });

/** An address as typed, without a trailing slash, with a scheme if none was given. */
export const serverAddress = (typed: string) => {
  const trimmed = typed.trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
};

/** A track as the table shows it: its title, and whatever else the source knows of it. */
const rowOf = (track: SourceTrack): typeof LibraryRow.Type => ({
  id: track.ref.id,
  title: track.title,
  ...(track.artist ? { artist: track.artist } : {}),
  ...(track.album ? { album: track.album } : {}),
  ...(track.genre ? { genre: track.genre } : {}),
  ...(track.year ? { year: track.year } : {}),
  ...(track.suffix ? { format: track.suffix } : {}),
  ...(track.seconds ? { seconds: track.seconds } : {}),
  ...(track.cover ? { cover: track.cover } : {}),
});

/** An album as the library's albums show it. */
const albumOf = (album: SourceAlbum): typeof LibraryAlbum.Type => ({
  id: album.id,
  name: album.name,
  ...(album.artist === undefined ? {} : { artist: album.artist }),
  ...(album.year === undefined ? {} : { year: album.year }),
  tracks: album.tracks,
  seconds: album.seconds,
  ...(album.cover === undefined ? {} : { cover: album.cover }),
});

/** How many covers are fetched at once, so a page of them does not crowd out the audio. */
const coversAtOnce = 4;

/** How long a search made while typing waits for the next key, in milliseconds. */
const settling = 250;

type Picture = NonNullable<TrackTags["picture"]>;

/** What the source says of a track, as the tags a deck shows it with. */
const tagsFrom = (track: SourceTrack, picture: Option.Option<Picture>): TrackTags => ({
  title: track.title,
  ...(track.artist ? { artist: track.artist } : {}),
  ...(track.album ? { album: track.album } : {}),
  ...(track.genre ? { genre: track.genre } : {}),
  ...(track.year ? { year: String(track.year) } : {}),
  ...Option.match(picture, { onNone: () => ({}), onSome: (found) => ({ picture: found }) }),
});

/** How a deck takes a track from a library: its audio as it arrives, and what is known of it. */
type Load = (take: Arriving, tags: TrackTags) => Effect.Effect<void>;

/**
 * The library at `address`. An OpenSubsonic server is tried first. Where one is there and
 * refuses the login, that is the answer; where the address is no such server, it may be
 * one of Mleko's own, which takes what was typed as the password for its key, and the
 * first failure stands if it is not.
 */
const sourceAt = (address: string, username: string, password: Redacted.Redacted<string>) =>
  openSubsonicSource(address, username, password).pipe(
    Effect.catchIf(
      (error) => !(error instanceof ProtocolFailure),
      (error) =>
        // A Mleko server that refuses the key is the answer too.
        Effect.catchTag(mlekoSource(address, password), "NotMleko", () => Effect.fail(error)),
    ),
  );

/**
 * One page's library: connect to a server, then search it and fetch from it. `load` takes
 * a fetched track's audio as it arrives, so a deck can start before all of it is here.
 */
export const makeLibrary = (
  load: Load,
  // How requests are sent: the browser's fetch, unless a test answers them itself.
  http: Layer.Layer<HttpClient.HttpClient> = FetchHttpClient.layer,
  // Where played tracks are kept: the browser's own storage, unless a test gives its own.
  kept: KeptTracks = keptTracks(),
  // Where a track read ahead goes to be queued on the deck after the one playing.
  queueNext: Load = () => Effect.void,
) => {
  // The source last connected to, which every search and fetch then goes to.
  const held = Ref.makeUnsafe(Option.none<MusicSource>());
  const source = Effect.flatMap(Ref.get(held), (current) =>
    Option.match(current, {
      onNone: () => Effect.fail({ _tag: "NotConnected" as const }),
      onSome: Effect.succeed,
    }),
  );
  // Its albums and artists, which a library that has none is never asked for.
  const shelvesOf = Effect.flatMap(source, (from) =>
    Option.match(from.shelves, {
      onNone: () => Effect.fail({ _tag: "NoShelves" as const }),
      onSome: Effect.succeed,
    }),
  );
  // The covers of the page of tracks shown, each as the object URL made for it. A URL
  // holds its picture in memory until it is let go, so those of a page gone are let go.
  const covers = new Map<string, string>();
  const letGo = (kept: ReadonlySet<string>) => {
    for (const [cover, address] of covers) {
      if (kept.has(cover)) continue;
      URL.revokeObjectURL(address);
      covers.delete(cover);
    }
  };
  // The tracks the table shows, by id, as the source listed them. A pick takes its track
  // from here and asks the source again only for one it did not list: a track heard again
  // waits on no round trip before its audio (docs/adr/0032-listening-like-a-streaming-service.md).
  const listed = new Map<string, SourceTrack>();
  // The tracks the listener plays on through, as the list they were picked from gave
  // them: the listing may move on, and the next of them still needs no round trip.
  let queued = new Map<string, SourceTrack>();
  // Settles once the track on the deck has come whole, or stopped coming: the next is read
  // ahead after it, so the two never share the link.
  let arrivedWhole: Promise<void> = Promise.resolve();
  const shown = (tracks: ReadonlyArray<SourceTrack>, more: boolean) => {
    if (!more) listed.clear();
    for (const track of tracks) listed.set(track.ref.id, track);
  };
  const gate = Semaphore.makeUnsafe(coversAtOnce);
  /** The address made for a cover: the one it has, or a new one for `picture`. */
  const addressed = (cover: string, picture: Picture) => {
    const had = covers.get(cover);
    if (had !== undefined) return had;
    const address = URL.createObjectURL(new Blob([picture.bytes], { type: picture.type }));
    covers.set(cover, address);
    return address;
  };
  /** A cover's address: the one it has, or one made for what the library sends now. */
  const thumbnail = ({ cover }: { readonly cover: string }) =>
    Effect.gen(function* () {
      const had = covers.get(cover);
      if (had !== undefined) return { cover, address: had };
      const from = yield* source;
      const picture = yield* gate.withPermits(1)(from.thumb(cover));
      // Another library may have been connected to while this one was answering.
      const still = Option.contains(yield* Ref.get(held), from);
      const address = Option.match(
        Option.filter(picture, () => still),
        { onNone: () => null, onSome: (found) => addressed(cover, found) },
      );
      return { cover, address };
    }).pipe(
      Effect.orElseSucceed(() => ({ cover, address: null })),
      Effect.withSpan("Library.thumb"),
    );
  /**
   * A track's audio: a track kept whole plays from where it is kept, with no request for
   * it. Any other comes from its source, and is kept as it is read.
   */
  const audioOf = (from: MusicSource, track: SourceTrack) => {
    const fromSource = Effect.map(arriving(from, track), (take) => kept.keep(track, take));
    return kept.find(track).pipe(
      Effect.flatMap((found) => Effect.fromOption(found)),
      Effect.catchTag("NoSuchElementError", () => fromSource),
    );
  };
  /** Reads a track whole from its source into what is kept, with nothing played. */
  const readWhole = (from: MusicSource, track: SourceTrack) =>
    Effect.flatMap(arriving(from, track), (take) => Stream.runDrain(kept.keep(track, take).bytes));
  return {
    kept,
    /**
     * Reads a track whole into what is kept, after the track on the deck has come, unless
     * it is kept already or would not be kept at all. A read that fails is let go: the
     * track is asked for again when its turn comes.
     */
    readAhead: ({ id }: { readonly id: string }) =>
      Effect.gen(function* () {
        const from = yield* source;
        const known = listed.get(id) ?? queued.get(id);
        const track =
          known !== undefined && known.ref.source === from.id ? known : yield* from.track(id);
        const after = arrivedWhole;
        yield* Effect.promise(() => after);
        const wanted = kept.keeps(track) && !(yield* kept.holds(track));
        if (wanted) yield* readWhole(from, track);
        // Read, it is in the cache once its save has settled.
        yield* kept.saved;
        // Kept whole, it is queued on the deck to follow on the sample (slice 3c).
        const found = yield* kept.find(track);
        if (Option.isSome(found)) {
          const picture = yield* from.cover(track);
          yield* queueNext(found.value, tagsFrom(track, picture));
        }
      }).pipe(
        // A read that fails costs nothing but the read: the track is asked for again when
        // its turn comes, as any pick is.
        Effect.orElseSucceed(() => undefined),
        Effect.withSpan("Library.readAhead"),
      ),
    /** Holds what the list gave of the tracks to be played on through. */
    queue: (ids: ReadonlyArray<string>) =>
      Effect.sync(() => {
        const held = new Map<string, SourceTrack>();
        for (const id of ids) {
          const track = listed.get(id) ?? queued.get(id);
          if (track !== undefined) held.set(id, track);
        }
        queued = held;
      }),
    connect: ({
      url,
      username,
      password,
    }: {
      readonly url: string;
      readonly username: string;
      readonly password: Redacted.Redacted<string>;
    }) =>
      Effect.gen(function* () {
        // Until this server answers, nothing is connected: not it, nor the one before.
        yield* Ref.set(held, Option.none());
        // Its covers and tracks go with it: another library's names for them are its own.
        letGo(new Set());
        listed.clear();
        queued.clear();
        const found = yield* sourceAt(serverAddress(url), username, password);
        yield* Ref.set(held, Option.some(found));
        // Its tracks will stream: a decoding worker is made ready before one is picked.
        yield* prepareDecoder;
        return {
          name: found.name,
          arranges: found.arranges,
          facets: found.facets,
          shelved: Option.isSome(found.shelves),
        };
      }).pipe(Effect.provide(http), Effect.mapError(failed), Effect.withSpan("Library.connect")),
    search: ({
      query,
      from,
      settle,
      ...arranged
    }: Arranged & {
      readonly query: string;
      readonly from?: string;
      readonly settle?: boolean;
    }) =>
      Effect.gen(function* () {
        yield* Effect.sleep(settle === true ? settling : 0);
        const asked = yield* source;
        const { tracks, next, total } = yield* asked.search(query, from, arranged);
        shown(tracks, from !== undefined);
        const rows = tracks.map(rowOf);
        letGo(new Set(rows.flatMap((row) => (row.cover === undefined ? [] : [row.cover]))));
        return {
          rows,
          next: Option.getOrNull(next),
          total: Option.getOrNull(total),
        };
      }).pipe(Effect.mapError(failed), Effect.withSpan("Library.search")),
    albums: ({
      query,
      from,
      settle,
      ...asked
    }: AlbumsAsked & {
      readonly query: string;
      readonly from?: string;
      readonly settle?: boolean;
    }) =>
      Effect.gen(function* () {
        yield* Effect.sleep(settle === true ? settling : 0);
        const shelves = yield* shelvesOf;
        const { entries, next, total } = yield* shelves.albums(query, from, asked);
        const albums = entries.map(albumOf);
        letGo(new Set(albums.flatMap((album) => (album.cover === undefined ? [] : [album.cover]))));
        return { albums, next: Option.getOrNull(next), total: Option.getOrNull(total) };
      }).pipe(Effect.mapError(failed), Effect.withSpan("Library.albums")),
    artists: ({
      query,
      from,
      settle,
    }: {
      readonly query: string;
      readonly from?: string;
      readonly settle?: boolean;
    }) =>
      Effect.gen(function* () {
        yield* Effect.sleep(settle === true ? settling : 0);
        const shelves = yield* shelvesOf;
        const { entries, next, total } = yield* shelves.artists(query, from);
        return { artists: entries, next: Option.getOrNull(next), total: Option.getOrNull(total) };
      }).pipe(Effect.mapError(failed), Effect.withSpan("Library.artists")),
    album: ({ id }: { readonly id: string }) =>
      Effect.gen(function* () {
        const shelves = yield* shelvesOf;
        const tracks = yield* shelves.album(id);
        shown(tracks, false);
        const rows = tracks.map(rowOf);
        letGo(new Set(rows.flatMap((row) => (row.cover === undefined ? [] : [row.cover]))));
        return { rows };
      }).pipe(Effect.mapError(failed), Effect.withSpan("Library.album")),
    cover: thumbnail,
    fetch: ({ id }: { readonly id: string }) =>
      Effect.gen(function* () {
        const from = yield* source;
        yield* reached("library asked", { id });
        const known = listed.get(id) ?? queued.get(id);
        const track =
          known !== undefined && known.ref.source === from.id ? known : yield* from.track(id);
        // The audio and the cover are fetched side by side, and the deck gets them together.
        const [take, picture] = yield* Effect.all([audioOf(from, track), from.cover(track)], {
          concurrency: 2,
        });
        // The response has begun: its bytes are read as the deck takes them.
        yield* reached("library fetched", { total: Option.getOrElse(take.total, () => 0) });
        let whole = () => {};
        arrivedWhole = new Promise<void>((settle) => {
          whole = settle;
        });
        const watched = {
          ...take,
          bytes: take.bytes.pipe(Stream.onExit(() => Effect.sync(() => whole()))),
        };
        yield* load(watched, tagsFrom(track, picture));
      }).pipe(Effect.mapError(failed), Effect.withSpan("Library.fetch")),
  };
};

/** The library's Commands, for the Transport to issue. */
export const libraryLayer = (load: Load, queueNext?: Load) => {
  const library = makeLibrary(load, FetchHttpClient.layer, keptTracks(), queueNext);
  return Layer.mergeAll(
    ConnectLibrary.toLayer(library.connect),
    SearchLibrary.toLayer(library.search),
    BrowseAlbums.toLayer(library.albums),
    BrowseArtists.toLayer(library.artists),
    OpenAlbum.toLayer(library.album),
    FetchCover.toLayer(library.cover),
    FetchSong.toLayer(library.fetch),
    ReadAhead.toLayer(library.readAhead),
    QueueTracks.toLayer(({ ids }) => library.queue(ids)),
    CountKept.toLayer(() => library.kept.usage),
    ResizeKept.toLayer(({ size }) => library.kept.resize(size)),
    ClearKept.toLayer(() => library.kept.clear),
  );
};
