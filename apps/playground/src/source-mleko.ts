import { parseContentRange, rangeHeader, type ByteRange } from "@opsydyn/opensubsonic-effect";
import { Effect, Option, Schema, Stream } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import {
  SourceFailure,
  type MusicSource,
  type SourceAudio,
  type SourceTrack,
} from "./music-source";

// Mleko's own server as a source of music, as far as the server goes today
// (infra/server): its tracks are listed and searched by title, artist and album, and a
// track's audio comes whole or by range, with the part it sent readable from any origin. It has no login yet.

/** What the server says it is, at its root. */
const Server = Schema.Struct({
  mleko: Schema.Struct({ id: Schema.String, name: Schema.String }),
});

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
});

/** A page of the server's list of tracks. Only its first page is asked for here. */
const Listed = Schema.Struct({
  entries: Schema.Array(Schema.Struct({ id: Schema.String, ...Summary.fields })),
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

const trackOf = (source: string, id: string, summary: typeof Summary.Type): SourceTrack => {
  const suffix = suffixes[summary.contentType];
  return {
    ref: { source, id },
    title: summary.title,
    ...(summary.artist === undefined ? {} : { artist: summary.artist }),
    ...(summary.album === undefined ? {} : { album: summary.album }),
    ...(summary.genre === undefined ? {} : { genre: summary.genre }),
    ...(summary.year === undefined ? {} : { year: Number(summary.year) }),
    ...(suffix === undefined ? {} : { suffix }),
    // The server keeps a file under its content's hash, which names the recording
    // anywhere, as does the MusicBrainz id its tags gave.
    same: {
      ...(summary.media.startsWith("sha256-") ? { sha256: summary.media.slice(7) } : {}),
      ...(summary.musicBrainz === undefined ? {} : { musicBrainz: summary.musicBrainz }),
    },
  };
};

const sourceOver = (
  http: HttpClient.HttpClient,
  address: string,
  server: (typeof Server.Type)["mleko"],
): MusicSource => {
  const id = `mleko:${server.id}`;
  const at = (track: string) => `${address}/tracks/${encodeURIComponent(track)}`;
  const track = (wanted: string) =>
    http.get(at(wanted)).pipe(
      Effect.mapError(unreachable),
      Effect.filterOrFail((response) => response.status !== 404, missing),
      Effect.flatMap((response) =>
        Effect.mapError(HttpClientResponse.schemaBodyJson(Summary)(response), unreadable),
      ),
      Effect.map((summary) => trackOf(id, wanted, summary)),
    );
  const audio = (wanted: SourceTrack, range?: ByteRange) =>
    http
      .execute(
        HttpClientRequest.get(`${at(wanted.ref.id)}/audio`).pipe(
          range === undefined
            ? (request) => request
            : HttpClientRequest.setHeader("range", rangeHeader(range)),
        ),
      )
      .pipe(
        Effect.mapError(unreachable),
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
  return {
    id,
    name: server.name,
    ranges: true,
    // Tracks whose title, artist or album holds what was typed; every track where nothing was.
    search: (query) =>
      http.get(`${address}/tracks`, { urlParams: { search: query.trim() } }).pipe(
        Effect.mapError(unreachable),
        Effect.flatMap((response) =>
          Effect.mapError(HttpClientResponse.schemaBodyJson(Listed)(response), unreadable),
        ),
        Effect.map((listed) => listed.entries.map((entry) => trackOf(id, entry.id, entry))),
      ),
    track,
    cover: () => Effect.succeed(Option.none()),
    audio,
  };
};

/** One of Mleko's own servers at `address`, if that is what answers there. */
export const mlekoSource = (address: string) =>
  Effect.gen(function* () {
    const http = yield* HttpClient.HttpClient;
    const response = yield* http.get(`${address}/`);
    const { mleko } = yield* HttpClientResponse.schemaBodyJson(Server)(response);
    return sourceOver(http, address, mleko);
  }).pipe(Effect.withSpan("Mleko.connect"));
