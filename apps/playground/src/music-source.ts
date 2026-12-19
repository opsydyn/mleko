import { ByteRange } from "@opsydyn/opensubsonic-effect";
import type { TrackTags } from "@mleko/audio";
import { Data, Effect, Option, Result, Schema, Stream } from "effect";

// A place the Player gets music from: Mleko's own server, or any OpenSubsonic server such
// as Navidrome. The Player knows only this; which kind of server is behind it is the
// adapter's business (docs/adr/0016-music-source.md).

/**
 * Which library a track is from, as a star remembers it (docs/adr/0031-a-track-on-any-source.md).
 * Only an adapter makes one, from what names its library for good.
 */
export const SourceId = Schema.String.pipe(Schema.brand("SourceId"));
export type SourceId = typeof SourceId.Type;

/**
 * Which track, and where it is from. `id` means something only to the source that gave
 * it: two servers holding the same recording give it different ids.
 */
type TrackRef = { readonly source: SourceId; readonly id: string };

/** A track's key for anything that remembers it, such as a star: its source, then its id. */
export const trackKey = (ref: TrackRef) => `${ref.source}#${ref.id}`;

/** What a source says of a track before any of its audio is fetched. */
export type SourceTrack = {
  readonly ref: TrackRef;
  readonly title: string;
  readonly artist?: string;
  readonly album?: string;
  readonly genre?: string;
  readonly year?: number;
  /** A file extension without its dot, such as `flac`, where the source knows one. */
  readonly suffix?: string;
  /** How long the track runs, in seconds, where the source says. */
  readonly seconds?: number;
  /** How big its file is, in bytes, where the source says. */
  readonly bytes?: number;
  /** The source's id for the track's cover, where it has one. */
  readonly cover?: string;
  /**
   * Names for the recording that hold on any source, where this one knows them. Two
   * tracks that share one are the same recording, whatever their sources call them.
   */
  readonly same: { readonly musicBrainz?: string; readonly sha256?: string };
};

/** A track's audio as it arrives. */
export type SourceAudio = {
  readonly contentType: string;
  /** How long the whole file is, where the source said. */
  readonly total: Option.Option<number>;
  /** Nothing is read until this is run. */
  readonly bytes: Stream.Stream<Uint8Array, SourceFailure>;
};

/** Why a source could not do what was asked, in words a listener can be shown. */
export class SourceFailure extends Data.TaggedError("SourceFailure")<{
  readonly reason: string;
}> {}

type Picture = NonNullable<TrackTags["picture"]>;

/**
 * What a search found: a page of the tracks that match, and where the next page starts
 * where the source holds more. `next` means something only to the source that gave it.
 */
type Found = {
  readonly tracks: ReadonlyArray<SourceTrack>;
  readonly next: Option.Option<string>;
  /** How many tracks match on all the pages together, where the source says. */
  readonly total: Option.Option<number>;
};

/** What a source that arranges its library can order it by. */
export const sourceSorts = [
  "title",
  "artist",
  "album",
  "genre",
  "year",
  "format",
  "length",
] as const;

/**
 * How a search's tracks are asked for, of a source that arranges its library: in an
 * order, and only those of a genre, a year or a kind of file.
 */
export type Arranged = {
  readonly order?: { readonly by: (typeof sourceSorts)[number]; readonly descending: boolean };
  readonly genre?: string;
  readonly year?: number;
  readonly format?: string;
};

/** What a source says of an album, read off its tracks (docs/adr/0029-albums-and-artists.md). */
export type SourceAlbum = {
  /** The source's own name for it, which its tracks are asked for by. */
  readonly id: string;
  readonly name: string;
  /** Who it is by. Left out, it is by various artists. */
  readonly artist?: string;
  readonly year?: number;
  readonly tracks: number;
  readonly seconds: number;
  /** The source's id for its cover, where it has one. */
  readonly cover?: string;
};

/** What a source says of an artist. */
type SourceArtist = {
  /** The source's own name for them, which their albums are asked for by. */
  readonly id: string;
  readonly name: string;
  /** How many albums and tracks are theirs, where the source says. */
  readonly albums?: number;
  readonly tracks?: number;
};

/** What an album list can be ordered by. */
export const albumSorts = ["name", "artist", "year"] as const;

/** How albums are asked for: in an order, and only those of an artist, genre or year. */
export type AlbumsAsked = {
  readonly order?: { readonly by: (typeof albumSorts)[number]; readonly descending: boolean };
  /** The id of the artist whose albums are asked for. */
  readonly artist?: string;
  readonly genre?: string;
  readonly year?: number;
};

/** A page of something a source lists, where the next starts, and how many there are in all. */
type Page<A> = {
  readonly entries: ReadonlyArray<A>;
  readonly next: Option.Option<string>;
  readonly total: Option.Option<number>;
};

/** A source's albums and artists, for a source that has them. */
export type Shelves = {
  /** A page of the albums whose name or artist holds `query`. */
  readonly albums: (
    query: string,
    from?: string,
    asked?: AlbumsAsked,
  ) => Effect.Effect<Page<SourceAlbum>, SourceFailure>;
  /** A page of the artists whose name holds `query`, by name. */
  readonly artists: (
    query: string,
    from?: string,
  ) => Effect.Effect<Page<SourceArtist>, SourceFailure>;
  /** Every track of the album with this id, in the album's own order. */
  readonly album: (id: string) => Effect.Effect<ReadonlyArray<SourceTrack>, SourceFailure>;
};

type Facet = { readonly value: string; readonly tracks: number };
/** Each genre, year and kind of file a library holds, with the tracks that have it counted. */
export type SourceFacets = {
  readonly genres: ReadonlyArray<Facet>;
  readonly years: ReadonlyArray<Facet>;
  readonly formats: ReadonlyArray<Facet>;
};
/** What a source that does not arrange its library has to filter by: nothing. */
export const noFacets: SourceFacets = { genres: [], years: [], formats: [] };

export type MusicSource = {
  /** Which library this is. It is the `source` of every track it gives. */
  readonly id: SourceId;
  /** What the library calls itself, to show once connected. */
  readonly name: string;
  /**
   * Whether a page may ask for part of a track and be told which part it was given.
   * Without it a track is fetched whole before any of it can be decoded.
   */
  readonly ranges: boolean;
  /**
   * Whether the source orders and filters its whole library itself. One that does not
   * passes `arranged` over, and its pages come in its own order.
   */
  readonly arranges: boolean;
  /** What the library can be filtered by, as it stood when the source was connected to. */
  readonly facets: SourceFacets;
  /** Its albums and artists, where it has them. */
  readonly shelves: Option.Option<Shelves>;
  /** A page of what matches `query`: the first, or the one `from` an earlier page's `next`. */
  readonly search: (
    query: string,
    from?: string,
    arranged?: Arranged,
  ) => Effect.Effect<Found, SourceFailure>;
  readonly track: (id: string) => Effect.Effect<SourceTrack, SourceFailure>;
  /** A track's cover, or none: a track plays without one, so this never fails. */
  readonly cover: (track: SourceTrack) => Effect.Effect<Option.Option<Picture>>;
  /**
   * A cover by the source's id for it, no larger than a list of tracks shows it where
   * the source can make it smaller. As with `cover`, this never fails.
   */
  readonly thumb: (cover: string) => Effect.Effect<Option.Option<Picture>>;
  /** A track's audio as the source holds it, all of it or one range. */
  readonly audio: (
    track: SourceTrack,
    range?: ByteRange,
  ) => Effect.Effect<SourceAudio, SourceFailure>;
};

/** A file's bytes, as one array, from the chunks they arrived in. */
export const joined = (chunks: ReadonlyArray<Uint8Array>) => {
  const all = new Uint8Array(chunks.reduce((length, chunk) => length + chunk.length, 0));
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
};

/** What a track's file is called: its artist and title, and its extension. */
export const fileName = (track: SourceTrack) =>
  (track.artist ? `${track.artist} - ${track.title}` : track.title) +
  (track.suffix ? `.${track.suffix}` : "");

/**
 * A track's audio on its way to a deck, as one request read as it comes
 * (docs/adr/0032-listening-like-a-streaming-service.md, slice 4a). Nothing is read until
 * `bytes` is run, and it gives each piece once, in order, to the file's end.
 */
export type Arriving = {
  readonly name: string;
  readonly contentType: string;
  /** How long the whole file is, where the source said. */
  readonly total: Option.Option<number>;
  readonly bytes: Stream.Stream<Uint8Array, SourceFailure>;
};

/** How many times a read that broke is asked for again before it is given up. */
const tries = 3;

const notSent = new SourceFailure({ reason: "The library could not send the track" });

/**
 * A track's audio from `source`, as one request read as it comes. A read that breaks, or
 * ends short of the file's length, is asked for again, a little later each time, up to
 * three times: from the last byte that came, where the source gives ranges, and otherwise
 * from the start, with what came already left out.
 */
export const arriving = Effect.fn("MusicSource.arriving")(function* (
  source: MusicSource,
  track: SourceTrack,
): Effect.fn.Return<Arriving, SourceFailure> {
  const first = yield* source.audio(track);
  // How many of the file's bytes have been given on.
  let given = 0;
  const counted = (bytes: Stream.Stream<Uint8Array, SourceFailure>, skip: number) => {
    let skipped = 0;
    return bytes.pipe(
      Stream.map((chunk) => {
        const drop = Math.min(chunk.length, skip - skipped);
        skipped += drop;
        return drop === 0 ? chunk : chunk.subarray(drop);
      }),
      Stream.filter((chunk) => chunk.length > 0),
      Stream.tap((chunk) =>
        Effect.sync(() => {
          given += chunk.length;
        }),
      ),
      // A read that ends before the file's length broke on the way.
      Stream.concat(
        Stream.suspend(() =>
          Option.isSome(first.total) && given < first.total.value
            ? Stream.fail(notSent)
            : Stream.empty,
        ),
      ),
    );
  };
  /**
   * After a pause, the file asked for again from where the read got to, read on with one
   * try fewer. An ask that is refused is a read that broke at once.
   */
  const again = (left: number) =>
    Effect.gen(function* () {
      yield* Effect.sleep(`${300 * 2 ** (tries - left)} millis`);
      const asked = yield* Effect.result(
        source.audio(track, source.ranges ? ByteRange.From({ first: given }) : undefined),
      );
      return Result.isSuccess(asked)
        ? read(asked.success.bytes, source.ranges ? 0 : given, left - 1)
        : read(Stream.fail(asked.failure), 0, left - 1);
    });
  /** A read of the file, asked for again where it breaks, while it has tries left. */
  const read = (
    bytes: Stream.Stream<Uint8Array, SourceFailure>,
    skip: number,
    left: number,
  ): Stream.Stream<Uint8Array, SourceFailure> =>
    counted(bytes, skip).pipe(
      Stream.catch((failure) => (left === 0 ? Stream.fail(failure) : Stream.unwrap(again(left)))),
    );
  return {
    name: fileName(track),
    contentType: first.contentType,
    total: first.total,
    bytes: Stream.suspend(() => {
      given = 0;
      return read(first.bytes, 0, tries);
    }),
  };
});
