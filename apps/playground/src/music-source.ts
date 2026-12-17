import { ByteRange } from "@opsydyn/opensubsonic-effect";
import type { TrackTags } from "@mleko/audio";
import { Data, Effect, Option, Schedule, Schema, Stream } from "effect";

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
const fileName = (track: SourceTrack) =>
  (track.artist ? `${track.artist} - ${track.title}` : track.title) +
  (track.suffix ? `.${track.suffix}` : "");

/**
 * A track's audio on its way to a deck. `bytes` is what has arrived: all of the file, or
 * only its head, which a deck can start on. `whole` is then how to get all of it, and
 * nothing more is asked of the source until it is run.
 */
export type Arriving = {
  readonly name: string;
  readonly contentType: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
  /** How long the whole file is. */
  readonly total: number;
  /** Absent where `bytes` is already the whole file. */
  readonly whole: Option.Option<Effect.Effect<Uint8Array<ArrayBuffer>, SourceFailure>>;
};

/** How much of a track to ask for first: enough for a deck to cut an opening from. */
const headBytes = 1536 * 1024;

const collected = (audio: SourceAudio) => Effect.map(Stream.runCollect(audio.bytes), joined);

/**
 * The rest of a file after its `head`, joined to it. A deck is already playing the head by
 * now, so a rest that does not come is asked for twice more, a little later each time,
 * before it is given up.
 */
const wholeAfter = (source: MusicSource, track: SourceTrack, head: Uint8Array<ArrayBuffer>) =>
  source.audio(track, ByteRange.From({ first: head.length })).pipe(
    Effect.flatMap(collected),
    Effect.retry({ times: 2, schedule: Schedule.exponential("300 millis") }),
    Effect.map((tail) => joined([head, tail])),
  );

/**
 * A track's audio from `source`. Where the source gives ranges, the file's head comes
 * first and the rest waits to be asked for; otherwise all of it is fetched here.
 */
export const arriving = Effect.fn("MusicSource.arriving")(function* (
  source: MusicSource,
  track: SourceTrack,
): Effect.fn.Return<Arriving, SourceFailure> {
  const first = yield* source.audio(
    track,
    source.ranges ? ByteRange.Span({ first: 0, last: headBytes - 1 }) : undefined,
  );
  const bytes = yield* collected(first);
  const total = Math.max(
    bytes.length,
    Option.getOrElse(first.total, () => bytes.length),
  );
  return {
    name: fileName(track),
    contentType: first.contentType,
    bytes,
    total,
    // A short file came whole, and so did one from a source that sent no part after all.
    whole: bytes.length < total ? Option.some(wholeAfter(source, track, bytes)) : Option.none(),
  };
});
