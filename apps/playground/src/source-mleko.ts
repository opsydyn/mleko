import { parseContentRange, rangeHeader, type ByteRange } from "@opsydyn/opensubsonic-effect";
import { pictureFrom } from "@mleko/audio";
import { Data, Effect, Option, Redacted, Schema, Stream } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import {
  noFacets,
  SourceFailure,
  type AlbumsAsked,
  type Arranged,
  type MusicSource,
  type Shelves,
  type SourceAudio,
  type SourceFacets,
  type SourceTrack,
  SourceId,
} from "./music-source";

// Mleko's own server as a source of music, as far as the server goes today
// (infra/server): its tracks are listed and searched by title, artist and album, and a
// track's audio comes whole or by range, with the part it sent readable from any origin.
// Every request carries a key the server's owner gave the listener (docs/adr/0019-who-is-asking.md).

/**
 * The id a Mleko server made for itself, once, and gives at its root. Its form is the
 * server's business; an older server gives `spike`.
 */
const ServerId = Schema.NonEmptyString.pipe(Schema.brand("ServerId"));

/** One of Mleko's own servers as a source: the same for as long as that server is. */
const mlekoSourceId = (server: typeof ServerId.Type) => SourceId.make(`mleko:${server}`);

/** What the server says it is, at its root. */
const Server = Schema.Struct({
  mleko: Schema.Struct({ id: ServerId, name: Schema.String }),
});

/** What the server says to a caller it does not know: that it is Mleko's, and wants a key. */
const Asks = Schema.Struct({ mleko: Schema.Struct({ asks: Schema.Literal("key") }) });

/** Nothing at the address answers as one of Mleko's own servers. */
export class NotMleko extends Data.TaggedError("NotMleko") {}

/** What the server knows of a track. */
const Summary = Schema.Struct({
  title: Schema.String,
  media: Schema.String,
  contentType: Schema.String,
  bytes: Schema.Number,
  // What the file's own tags said, where they said anything.
  artist: Schema.optional(Schema.String),
  album: Schema.optional(Schema.String),
  genre: Schema.optional(Schema.String),
  year: Schema.optional(Schema.String),
  musicBrainz: Schema.optional(Schema.String),
  // The file's picture, by the hash the server keeps it under, and how long it runs.
  picture: Schema.optional(Schema.String),
  seconds: Schema.optional(Schema.Number),
});

/** A page of the server's list of tracks. `cursor` is where the next starts, and is null on the last. */
const Listed = Schema.Struct({
  entries: Schema.Array(Schema.Struct({ id: Schema.String, ...Summary.fields })),
  cursor: Schema.NullOr(Schema.String),
  /** How many tracks match on every page together. A server from before it could count says nothing. */
  total: Schema.optional(Schema.Number),
});

const Facet = Schema.Struct({ value: Schema.String, tracks: Schema.Number });
/** What the server's list can be filtered by. */
const Facets = Schema.Struct({
  genres: Schema.Array(Facet),
  years: Schema.Array(Facet),
  formats: Schema.Array(Facet),
});

/** How a search is arranged, as the server's list takes it. */
const arrangedAs = ({ order, genre, year, format }: Arranged) => ({
  ...(order === undefined ? {} : { sort: order.by, order: order.descending ? "desc" : "asc" }),
  ...(genre === undefined ? {} : { genre }),
  ...(year === undefined ? {} : { year: String(year) }),
  ...(format === undefined ? {} : { format }),
});

/**
 * An album's id as the Player holds it: its name and who its tracks' tags say it is by, ""
 * for none, which the server tells it apart by and asks its tracks for by.
 */
const albumIdOf = (name: string, albumArtist: string) => `${name}\u0001${albumArtist}`;
const albumAsked = (id: string) => {
  const cut = id.lastIndexOf("\u0001");
  return { album: id.slice(0, cut), albumArtist: id.slice(cut + 1) };
};
/** The most tracks the server sends on one page. */
const mostTaken = 200;

/** An album as the server gives it. */
const Album = Schema.Struct({
  name: Schema.String,
  artist: Schema.optional(Schema.String),
  albumArtist: Schema.optional(Schema.String),
  year: Schema.optional(Schema.String),
  tracks: Schema.Number,
  seconds: Schema.Number,
  picture: Schema.optional(Schema.String),
});
const Artist = Schema.Struct({ name: Schema.String, albums: Schema.Number, tracks: Schema.Number });
/** A page of what the server lists, as `/tracks` gives one. */
const paged = <S extends Schema.Top>(entry: S) =>
  Schema.Struct({
    entries: Schema.Array(entry),
    cursor: Schema.NullOr(Schema.String),
    total: Schema.optional(Schema.Number),
  });
const Albums = paged(Album);
const Artists = paged(Artist);

/** How albums are asked for, as the server's list of them takes it. */
const albumsAs = ({ order, artist, genre, year }: AlbumsAsked) => ({
  ...(order === undefined ? {} : { sort: order.by, order: order.descending ? "desc" : "asc" }),
  ...(artist === undefined ? {} : { artist }),
  ...(genre === undefined ? {} : { genre }),
  ...(year === undefined ? {} : { year: String(year) }),
});

/** The extension a deck knows a file by, for the kinds the server may hold. */
const suffixes: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/flac": "flac",
  "audio/x-flac": "flac",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
};

const unreadable = () => new SourceFailure({ reason: "The library's answer could not be read" });
const unreachable = () =>
  new SourceFailure({ reason: "The library did not answer at that address" });
const missing = () => new SourceFailure({ reason: "The library has no such track" });
const refused = () => new SourceFailure({ reason: "The library could not send the track" });
const keyNeeded = () =>
  new SourceFailure({ reason: "This library asks for a key, where the password goes" });
const keyRefused = () => new SourceFailure({ reason: "The library did not accept that key" });
// A key that worked a moment ago and does not now has been revoked.
const keyGone = () => new SourceFailure({ reason: "The library no longer accepts that key" });
const unknownNow = <E, R>(asked: Effect.Effect<HttpClientResponse.HttpClientResponse, E, R>) =>
  Effect.filterOrFail(asked, (response) => response.status !== 401, keyGone);

const trackOf = (source: SourceId, id: string, summary: typeof Summary.Type): SourceTrack => {
  const suffix = suffixes[summary.contentType];
  return {
    ref: { source, id },
    title: summary.title,
    ...(summary.artist === undefined ? {} : { artist: summary.artist }),
    ...(summary.album === undefined ? {} : { album: summary.album }),
    ...(summary.genre === undefined ? {} : { genre: summary.genre }),
    ...(summary.year === undefined ? {} : { year: Number(summary.year) }),
    ...(suffix === undefined ? {} : { suffix }),
    ...(summary.seconds === undefined ? {} : { seconds: summary.seconds }),
    bytes: summary.bytes,
    ...(summary.picture === undefined ? {} : { cover: summary.picture }),
    // The server keeps a file under its content's hash, which names the recording
    // anywhere, as does the MusicBrainz id its tags gave.
    same: {
      ...(summary.media.startsWith("sha256-") ? { sha256: summary.media.slice(7) } : {}),
      ...(summary.musicBrainz === undefined ? {} : { musicBrainz: summary.musicBrainz }),
    },
  };
};

/** The albums and artists of the server at `address`, which lists them. */
const shelvesOver = (http: HttpClient.HttpClient, address: string, source: SourceId): Shelves => {
  const listed = <S extends Schema.Top & { readonly DecodingServices: never }>(
    path: string,
    schema: S,
    params: Record<string, string>,
  ) =>
    http.get(`${address}/${path}`, { urlParams: params }).pipe(
      Effect.mapError(unreachable),
      unknownNow,
      Effect.flatMap((response) =>
        Effect.mapError(HttpClientResponse.schemaBodyJson(schema)(response), unreadable),
      ),
    );
  const page = (query: string, from: string | undefined) => ({
    search: query.trim(),
    ...(from === undefined ? {} : { after: from }),
  });
  return {
    albums: (query, from, asked = {}) =>
      listed("albums", Albums, { ...page(query, from), ...albumsAs(asked) }).pipe(
        Effect.map((found) => ({
          entries: found.entries.map((album) => ({
            id: albumIdOf(album.name, album.albumArtist ?? ""),
            name: album.name,
            ...(album.artist === undefined ? {} : { artist: album.artist }),
            ...(album.year === undefined ? {} : { year: Number(album.year) }),
            tracks: album.tracks,
            seconds: album.seconds,
            ...(album.picture === undefined ? {} : { cover: album.picture }),
          })),
          next: Option.fromNullOr(found.cursor),
          total: Option.fromUndefinedOr(found.total),
        })),
      ),
    artists: (query, from) =>
      listed("artists", Artists, page(query, from)).pipe(
        Effect.map((found) => ({
          // An artist is asked for by their name.
          entries: found.entries.map((artist) => ({ id: artist.name, ...artist })),
          next: Option.fromNullOr(found.cursor),
          total: Option.fromUndefinedOr(found.total),
        })),
      ),
    // An album's tracks, together and in their order, a page at a time to the last.
    album: (id) =>
      Stream.paginate(Option.none<string>(), (after) =>
        listed("tracks", Listed, {
          ...page("", Option.getOrUndefined(after)),
          ...albumAsked(id),
          sort: "album",
          order: "asc",
          take: String(mostTaken),
        }).pipe(
          Effect.map(
            (found) =>
              [
                found.entries.map((entry) => trackOf(source, entry.id, entry)),
                Option.map(Option.fromNullOr(found.cursor), Option.some),
              ] as const,
          ),
        ),
      ).pipe(Stream.runCollect),
  };
};

const sourceOver = (
  http: HttpClient.HttpClient,
  address: string,
  server: (typeof Server.Type)["mleko"],
  // What the server's list can be filtered by, or none from a server that cannot arrange it.
  facets: Option.Option<SourceFacets>,
  // Whether the server lists its albums and artists.
  shelved: boolean,
): MusicSource => {
  const id = mlekoSourceId(server.id);
  const at = (track: string) => `${address}/tracks/${encodeURIComponent(track)}`;
  const track = (wanted: string) =>
    http.get(at(wanted)).pipe(
      Effect.mapError(unreachable),
      unknownNow,
      Effect.filterOrFail((response) => response.status !== 404, missing),
      Effect.flatMap((response) =>
        Effect.mapError(HttpClientResponse.schemaBodyJson(Summary)(response), unreadable),
      ),
      Effect.map((summary) => trackOf(id, wanted, summary)),
    );
  // Asked by its file's hash, the server lets the browser keep a track's audio for good,
  // and a track heard again comes from the browser's own cache. The id alone can take
  // another file once its track is removed, so nothing asked by it is kept
  // (docs/adr/0032-listening-like-a-streaming-service.md).
  const audio = (wanted: SourceTrack, range?: ByteRange) =>
    http
      .execute(
        HttpClientRequest.get(`${at(wanted.ref.id)}/audio`, {
          urlParams:
            wanted.same.sha256 === undefined ? {} : { media: `sha256-${wanted.same.sha256}` },
        }).pipe(
          range === undefined
            ? (request) => request
            : HttpClientRequest.setHeader("range", rangeHeader(range)),
        ),
      )
      .pipe(
        Effect.mapError(unreachable),
        unknownNow,
        Effect.filterOrFail((response) => response.status !== 404, missing),
        Effect.filterOrFail(
          (response) => response.status === 200 || response.status === 206,
          refused,
        ),
        Effect.map((response): SourceAudio => {
          const header = (name: string) => Option.fromNullishOr(response.headers[name]);
          const sent = Option.flatMap(header("content-range"), parseContentRange);
          return {
            contentType: Option.getOrElse(header("content-type"), () => ""),
            total: Option.orElse(
              Option.flatMap(sent, (part) => part.total),
              () => Option.map(header("content-length"), Number),
            ),
            bytes: Stream.mapError(response.stream, unreachable),
          };
        }),
      );
  // A picture is kept under its content's hash, so one address is one picture for good.
  // The server has no smaller copy to send: what it kept is what comes.
  const pictured = (hash: string) =>
    http.get(`${address}/pictures/${encodeURIComponent(hash)}`).pipe(
      Effect.filterOrFail((response) => response.status === 200, missing),
      Effect.flatMap((response) => response.arrayBuffer),
      Effect.map((bytes) => Option.fromUndefinedOr(pictureFrom(new Uint8Array(bytes)))),
      Effect.orElseSucceed(() => Option.none()),
      Effect.withSpan("Mleko.picture"),
    );
  return {
    id,
    name: server.name,
    ranges: true,
    // Tracks whose title, artist or album holds what was typed; every track where nothing was.
    // A server from before it could order its list would pass an order over and say
    // nothing, so it is asked for none.
    arranges: Option.isSome(facets),
    facets: Option.getOrElse(facets, () => noFacets),
    shelves: shelved ? Option.some(shelvesOver(http, address, id)) : Option.none(),
    search: (query, from, arranged = {}) =>
      http
        .get(`${address}/tracks`, {
          urlParams: {
            search: query.trim(),
            ...(from === undefined ? {} : { after: from }),
            ...(Option.isSome(facets) ? arrangedAs(arranged) : {}),
          },
        })
        .pipe(
          Effect.mapError(unreachable),
          unknownNow,
          Effect.flatMap((response) =>
            Effect.mapError(HttpClientResponse.schemaBodyJson(Listed)(response), unreadable),
          ),
          Effect.map((listed) => ({
            tracks: listed.entries.map((entry) => trackOf(id, entry.id, entry)),
            next: Option.fromNullOr(listed.cursor),
            total: Option.fromUndefinedOr(listed.total),
          })),
        ),
    track,
    cover: (wanted) =>
      wanted.cover === undefined ? Effect.succeed(Option.none()) : pictured(wanted.cover),
    thumb: pictured,
    audio,
  };
};

/**
 * One of Mleko's own servers at `address`, if that is what answers there, reached with
 * `key`. The address is asked what it is before the key is sent: what was typed may be
 * the password to some other kind of server, and goes only to one that says it is Mleko's.
 */
/** Whether the server lists its albums: one that does answers for them, one from before does not. */
const listsAlbums = (http: HttpClient.HttpClient, address: string) =>
  http
    .get(`${address}/albums`, { urlParams: { take: "1" } })
    .pipe(
      Effect.flatMap(HttpClientResponse.schemaBodyJson(Albums)),
      Effect.option,
      Effect.map(Option.isSome),
    );

export const mlekoSource = (address: string, key: Redacted.Redacted<string>) =>
  Effect.gen(function* () {
    const plain = yield* HttpClient.HttpClient;
    const stranger = yield* plain.get(`${address}/`);
    yield* HttpClientResponse.schemaBodyJson(Schema.Union([Asks, Server]))(stranger);
    if (Redacted.value(key) === "") return yield* keyNeeded();
    const http = HttpClient.mapRequest(plain, HttpClientRequest.bearerToken(key));
    const known = yield* http.get(`${address}/`);
    if (known.status === 401) return yield* keyRefused();
    const { mleko } = yield* HttpClientResponse.schemaBodyJson(Server)(known);
    // A server that lists what it can be filtered by is one that orders and filters.
    const facets = yield* http
      .get(`${address}/facets`)
      .pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(Facets)), Effect.option);
    const shelved = yield* listsAlbums(http, address);
    return sourceOver(http, address, mleko, facets, shelved);
  }).pipe(
    // Whatever else went wrong, the address did not answer as a Mleko server does.
    Effect.mapError((error) => (error instanceof SourceFailure ? error : new NotMleko())),
    Effect.withSpan("Mleko.connect"),
  );
