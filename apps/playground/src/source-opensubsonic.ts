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
  type AlbumsAsked,
  type MusicSource,
  type Shelves,
  type SourceAudio,
  type SourceTrack,
  SourceId,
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
  readonly size?: number | undefined;
  readonly musicBrainzId?: string | undefined;
};

/** A server's song as the Player knows a track. A field the server left out, or left empty, is left out. */
const trackOf =
  (source: SourceId) =>
  (song: Song): SourceTrack => ({
    ref: { source, id: song.id },
    title: song.title,
    ...(song.artist ? { artist: song.artist } : {}),
    ...(song.album ? { album: song.album } : {}),
    ...(song.genre ? { genre: song.genre } : {}),
    ...(song.year ? { year: song.year } : {}),
    ...(song.suffix ? { suffix: song.suffix } : {}),
    ...(song.duration ? { seconds: song.duration } : {}),
    ...(song.size ? { bytes: song.size } : {}),
    ...(song.coverArt ? { cover: song.coverArt } : {}),
    same: song.musicBrainzId ? { musicBrainz: song.musicBrainzId } : {},
  });

type Album = {
  readonly id: string;
  readonly name: string;
  readonly artist?: string | undefined;
  readonly year?: number | undefined;
  readonly songCount: number;
  readonly duration: number;
  readonly coverArt?: string | undefined;
};

/** A server's album as the Player knows one. An artist it leaves empty is left out. */
const albumOf = (album: Album) => ({
  id: album.id,
  name: album.name,
  ...(album.artist ? { artist: album.artist } : {}),
  ...(album.year ? { year: album.year } : {}),
  tracks: album.songCount,
  seconds: album.duration,
  ...(album.coverArt ? { cover: album.coverArt } : {}),
});

/**
 * A page of what was listed, where the server sends one more than a page where it has it:
 * the next page starts after this one if it did.
 */
const pageOf = <A>(entries: ReadonlyArray<A>, from: string | undefined) => ({
  entries: entries.slice(0, listed),
  next:
    entries.length > listed ? Option.some(String(offsetOf(from) + listed)) : Option.none<string>(),
  total: Option.none<number>(),
});

/** How the server lists albums in the order asked for: by name unless another is. */
const albumListOf = (asked: AlbumsAsked) =>
  Match.value(asked.order?.by ?? "name").pipe(
    Match.when("name", () => ({ type: "alphabeticalByName" as const })),
    Match.when("artist", () => ({ type: "alphabeticalByArtist" as const })),
    // A year's list runs from the first year given to the second.
    Match.when("year", () => ({ type: "byYear" as const, fromYear: 0, toYear: 9999 })),
    Match.exhaustive,
  );

/**
 * The server's own albums and artists, by its ids. Its albums are listed in an order, or
 * found by a search, or are an artist's; it filters none of them by genre or year here, and
 * does not say how many there are. Its artists come all at once, and are paged here.
 */
const shelvesOver = (client: Client, track: (song: Song) => SourceTrack): Shelves => ({
  albums: (query, from, asked = {}) => {
    const offset = offsetOf(from);
    // An artist's albums, all at once, which are paged here.
    const theirs = (artist: string) =>
      client.api.getArtist({ params: { id: artist } }).pipe(
        Effect.flatMap(unwrap),
        Effect.map((found) => found.artist.album.slice(offset, offset + listed + 1)),
      );
    // The albums whose name holds what was typed.
    const sought = client.api
      .search3({
        params: {
          query: query.trim(),
          albumCount: listed + 1,
          albumOffset: offset,
          songCount: 0,
          artistCount: 0,
        },
      })
      .pipe(
        Effect.flatMap(unwrap),
        Effect.map(({ searchResult3 }) => searchResult3.album ?? []),
      );
    // Every album, in the order asked for.
    const inOrder = client.api
      .getAlbumList2({ params: { ...albumListOf(asked), size: listed + 1, offset } })
      .pipe(
        Effect.flatMap(unwrap),
        Effect.map(({ albumList2 }) => albumList2.album ?? []),
      );
    const found =
      asked.artist !== undefined ? theirs(asked.artist) : query.trim() !== "" ? sought : inOrder;
    return found.pipe(
      Effect.map((albums) => pageOf(albums.map(albumOf), from)),
      Effect.mapError(failed),
    );
  },
  artists: (query, from) => {
    const offset = offsetOf(from);
    const sought = query.trim().toLowerCase();
    return Effect.flatMap(client.api.getArtists(undefined), unwrap).pipe(
      Effect.map(({ artists }) => {
        const named = (artists.index ?? [])
          .flatMap((index) => index.artist ?? [])
          .filter((artist) => artist.name.toLowerCase().includes(sought));
        const shown = named.slice(offset, offset + listed).map((artist) => ({
          id: artist.id,
          name: artist.name,
          ...(artist.albumCount === undefined ? {} : { albums: artist.albumCount }),
        }));
        return {
          entries: shown,
          next:
            offset + listed < named.length
              ? Option.some(String(offset + listed))
              : Option.none<string>(),
          total: Option.some(named.length),
        };
      }),
      Effect.mapError(failed),
    );
  },
  album: (id) =>
    Effect.flatMap(client.api.getAlbum({ params: { id } }), unwrap).pipe(
      Effect.map(({ album }) => album.song.map(track)),
      Effect.mapError(failed),
    ),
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

/**
 * An OpenSubsonic server as a source: its address, with the scheme and host in lower case
 * and no slash at the end, so one server typed two ways is one source. OpenSubsonic gives
 * a server no id of its own, so a server moved to another address is another source.
 */
export const openSubsonicSourceId = (address: string) =>
  SourceId.make(
    `opensubsonic:${Option.match(Option.fromNullOr(URL.parse(address.trim())), {
      onNone: () => address.trim(),
      onSome: (url) => `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, "")}`,
    })}`,
  );

const sourceOver = (address: string, name: string, client: Client): MusicSource => {
  const id = openSubsonicSourceId(address);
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
    // Its own albums and artists, by its own ids (docs/adr/0029-albums-and-artists.md).
    shelves: Option.some(shelvesOver(client, track)),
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
