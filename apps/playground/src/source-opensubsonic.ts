import {
  connect,
  ProtocolFailure,
  saltedToken,
  unwrap,
  type ByteRange,
  type Client,
} from "@opsydyn/opensubsonic-effect";
import { pictureFrom } from "@mleko/audio";
import { Effect, Match, Option, type Redacted, Stream } from "effect";
import {
  joined,
  noFacets,
  SourceFailure,
  type MusicSource,
  type SourceAudio,
  type SourceTrack,
} from "./music-source";

// An OpenSubsonic server, such as Navidrome, as a source of music. The password goes into
// a salted token at once and is kept nowhere.

/** What the Player calls itself to a server. */
const clientName = "mleko";

/** How many songs one page of a search lists. */
const listed = 50;

/** How many songs a page starts after: what an earlier page's `next` said, or none. */
const offsetOf = (from: string | undefined) => {
  const offset = Number(from ?? 0);
  return Number.isSafeInteger(offset) && offset > 0 ? offset : 0;
};

/** The largest the sleeve is drawn, so a server need send no bigger a cover than this. */
const coverSize = 600;
/** The largest a cover is drawn beside a list of tracks, on a screen of two dots to the point. */
const thumbSize = 320;

/** What to tell someone whose library did not answer as hoped. */
const refusal = (failure: ProtocolFailure) =>
  Match.value(failure.code).pipe(
    Match.when(40, () => "Wrong username or password"),
    Match.when(70, () => "The library has no such track"),
    Match.orElse(() => failure.message),
  );
export const reasonFor = (error: { readonly _tag: string }) =>
  Match.value(error).pipe(
    Match.when(Match.instanceOf(ProtocolFailure), refusal),
    Match.when(Match.instanceOf(SourceFailure), (failure) => failure.reason),
    Match.when({ _tag: "NotConnected" }, () => "Connect to a library first"),
    Match.when({ _tag: "NoShelves" }, () => "This library does not list its albums and artists"),
    Match.when({ _tag: "HttpClientError" }, () => "The library did not answer at that address"),
    Match.orElse(() => "The library's answer could not be read"),
  );
const failed = (error: { readonly _tag: string }) =>
  new SourceFailure({ reason: reasonFor(error) });

type Song = {
  readonly id: string;
  readonly title: string;
  readonly artist?: string | undefined;
  readonly album?: string | undefined;
  readonly genre?: string | undefined;
  readonly year?: number | undefined;
  readonly suffix?: string | undefined;
  readonly coverArt?: string | undefined;
  readonly duration?: number | undefined;
  readonly musicBrainzId?: string | undefined;
};

/** A server's song as the Player knows a track. A field the server left out, or left empty, is left out. */
const trackOf =
  (source: string) =>
  (song: Song): SourceTrack => ({
    ref: { source, id: song.id },
    title: song.title,
    ...(song.artist ? { artist: song.artist } : {}),
    ...(song.album ? { album: song.album } : {}),
    ...(song.genre ? { genre: song.genre } : {}),
    ...(song.year ? { year: song.year } : {}),
    ...(song.suffix ? { suffix: song.suffix } : {}),
    ...(song.duration ? { seconds: song.duration } : {}),
    ...(song.coverArt ? { cover: song.coverArt } : {}),
    same: song.musicBrainzId ? { musicBrainz: song.musicBrainzId } : {},
  });

const fetchCover = (client: Client, size: number) => (id: string) =>
  Effect.gen(function* () {
    const media = yield* client.coverArt({ id, size });
    const chunks = yield* Stream.runCollect(media.bytes);
    return Option.fromUndefinedOr(pictureFrom(joined(chunks)));
  }).pipe(
    Effect.tapError((error) => Effect.logWarning("Could not fetch the song's cover", error)),
    Effect.orElseSucceed(() => Option.none()),
    Effect.withSpan("Library.cover"),
  );

/** The file as the server holds it: no transcoding, so a lossless original stays lossless. */
const audioFrom = (client: Client) => (track: SourceTrack, range?: ByteRange) =>
  Effect.map(
    client.stream({ id: track.ref.id, format: "raw" }, Option.fromUndefinedOr(range)),
    (media): SourceAudio => ({
      contentType: media.contentType,
      total: Option.orElse(
        Option.flatMap(media.range, (sent) => sent.total),
        () => media.length,
      ),
      bytes: Stream.mapError(media.bytes, failed),
    }),
  ).pipe(Effect.mapError(failed));

const sourceOver = (address: string, name: string, client: Client): MusicSource => {
  const id = `opensubsonic:${address}`;
  const track = trackOf(id);
  const cover = (found: SourceTrack) =>
    Option.match(Option.fromUndefinedOr(found.cover), {
      onNone: () => Effect.succeed(Option.none()),
      onSome: fetchCover(client, coverSize),
    });
  return {
    id,
    name,
    // Navidrome answers a range, but does not let a page on another origin read which
    // part it sent (apps/playground/bench/README.md). Until a server says it does, none is asked for.
    ranges: false,
    // Its search takes no order and no filter, and does not say how many songs matched.
    arranges: false,
    facets: noFacets,
    // Navidrome has albums and artists of its own; they are not reached yet (docs/adr/0029).
    shelves: Option.none(),
    search: (query, from) =>
      Effect.flatMap(
        client.api.search3({
          // One more than is listed, which a server sends only where it has it: a search
          // is not told how many songs matched.
          params: {
            query: query.trim(),
            songCount: listed + 1,
            songOffset: offsetOf(from),
            artistCount: 0,
            albumCount: 0,
          },
        }),
        unwrap,
      ).pipe(
        Effect.map(({ searchResult3 }) => {
          const songs = searchResult3.song ?? [];
          return {
            tracks: songs.slice(0, listed).map(track),
            next:
              songs.length > listed ? Option.some(String(offsetOf(from) + listed)) : Option.none(),
            total: Option.none(),
          };
        }),
        Effect.mapError(failed),
      ),
    track: (song) =>
      Effect.flatMap(client.api.getSong({ params: { id: song } }), unwrap).pipe(
        Effect.map((found) => track(found.song)),
        Effect.mapError(failed),
      ),
    cover,
    thumb: fetchCover(client, thumbSize),
    audio: audioFrom(client),
  };
};

/**
 * Logs in to an OpenSubsonic server at `address`. It fails as the client does: with a
 * `ProtocolFailure` where a server of this kind refused, and otherwise with whatever kept
 * one from answering, so a caller can tell "wrong password" from "not this kind of server".
 */
export const openSubsonicSource = (
  address: string,
  username: string,
  password: Redacted.Redacted<string>,
) =>
  Effect.gen(function* () {
    const credentials = yield* saltedToken(username, password);
    const client = yield* connect({ url: address, clientName, credentials });
    const pong = yield* Effect.flatMap(client.api.ping(undefined), unwrap);
    return sourceOver(address, [pong.type, pong.serverVersion].filter(Boolean).join(" "), client);
  });
