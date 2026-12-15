import { Effect, Layer, Option, type Redacted, Ref, Schema } from "effect";
import type { TrackTags } from "@mleko/audio";
import { FetchHttpClient, type HttpClient } from "effect/http";
import { Command } from "effect/ui";
import { ProtocolFailure } from "@opsydyn/opensubsonic-effect";
import { reached } from "./milestones";
import {
  arriving,
  sourceSorts,
  type Arranged,
  type Arriving,
  type MusicSource,
  type SourceTrack,
} from "./music-source";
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
});

const Facet = Schema.Struct({ value: Schema.String, tracks: Schema.Number });
/** Each genre, year and kind of file a library holds, with its tracks counted. */
export const LibraryFacets = Schema.Struct({
  genres: Schema.Array(Facet),
  years: Schema.Array(Facet),
  formats: Schema.Array(Facet),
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

export class FetchSong extends Command.Service<FetchSong>()("mleko/FetchSong", {
  args: { id: Schema.String },
  error: LibraryFailure,
  mode: "switch",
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
});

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
) => {
  // The source last connected to, which every search and fetch then goes to.
  const held = Ref.makeUnsafe(Option.none<MusicSource>());
  const source = Effect.flatMap(Ref.get(held), (current) =>
    Option.match(current, {
      onNone: () => Effect.fail({ _tag: "NotConnected" as const }),
      onSome: Effect.succeed,
    }),
  );
  return {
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
        const found = yield* sourceAt(serverAddress(url), username, password);
        yield* Ref.set(held, Option.some(found));
        return { name: found.name, arranges: found.arranges, facets: found.facets };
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
        return {
          rows: tracks.map(rowOf),
          next: Option.getOrNull(next),
          total: Option.getOrNull(total),
        };
      }).pipe(Effect.mapError(failed), Effect.withSpan("Library.search")),
    fetch: ({ id }: { readonly id: string }) =>
      Effect.gen(function* () {
        const from = yield* source;
        yield* reached("library asked", { id });
        const track = yield* from.track(id);
        // The audio and the cover are fetched side by side, and the deck gets them together.
        const [take, picture] = yield* Effect.all([arriving(from, track), from.cover(track)], {
          concurrency: 2,
        });
        yield* reached("library fetched", { bytes: take.bytes.length, total: take.total });
        yield* load(take, tagsFrom(track, picture));
      }).pipe(Effect.mapError(failed), Effect.withSpan("Library.fetch")),
  };
};

/** The library's Commands, for the Transport to issue. */
export const libraryLayer = (load: Load) => {
  const library = makeLibrary(load);
  return Layer.mergeAll(
    ConnectLibrary.toLayer(library.connect),
    SearchLibrary.toLayer(library.search),
    FetchSong.toLayer(library.fetch),
  );
};
