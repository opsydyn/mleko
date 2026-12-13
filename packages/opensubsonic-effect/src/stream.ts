import { Effect, Option, Schema, type Stream } from "effect";
import {
  type HttpClient,
  type HttpClientError,
  HttpClientRequest,
  HttpClientResponse,
} from "effect/http";

import {
  type ByteRange,
  type ContentRange,
  parseContentRange,
  parseUnsatisfiedLength,
  rangeHeader,
} from "./byte-range.ts";
import { type MissingEnvelope, type ProtocolFailure, unwrap } from "./envelope.ts";
import {
  type GetCoverArtParams,
  type StreamParams,
  SubsonicResponse,
} from "./generated/httpclient.ts";

/** The range asked for starts past the end of the file, which is `length` bytes if known. */
export class RangeNotSatisfiable extends Schema.TaggedError<RangeNotSatisfiable>()(
  "RangeNotSatisfiable",
  { length: Schema.Option(Schema.Number) },
) {}

/** The server answered with something that is neither the file nor a protocol refusal. */
export class UnexpectedResponse extends Schema.TaggedError<UnexpectedResponse>()(
  "UnexpectedResponse",
  { status: Schema.Number, contentType: Schema.String },
) {}

/** A file's bytes as they arrive, with what the server said about them. */
export type MediaResponse = {
  readonly contentType: string;
  /** The bytes this response carries, when the server said. */
  readonly length: Option.Option<number>;
  /** Present when the server sent part of the file, absent when it sent all of it. */
  readonly range: Option.Option<ContentRange>;
  readonly etag: Option.Option<string>;
  readonly lastModified: Option.Option<string>;
  /** Nothing is read until this is run, and interrupting it drops the connection. */
  readonly bytes: Stream.Stream<Uint8Array, HttpClientError.HttpClientError>;
};

export type MediaFailure =
  | ProtocolFailure
  | MissingEnvelope
  | RangeNotSatisfiable
  | UnexpectedResponse
  | HttpClientError.HttpClientError
  | Schema.SchemaError;

const decodeEnvelope = HttpClientResponse.schemaBodyJson(SubsonicResponse);

/**
 * Sends a request for a file and reads what comes back. The generated client cannot send
 * a `Range` header or show a binary response's headers, so this does both. A refusal
 * arrives as JSON with status 200, and is told from the file by its content type.
 */
const media =
  (client: HttpClient.HttpClient) =>
  (request: HttpClientRequest.HttpClientRequest): Effect.Effect<MediaResponse, MediaFailure> =>
    Effect.gen(function* () {
      const response = yield* client.execute(request);
      const header = (name: string) => Option.fromNullishOr(response.headers[name]);
      const contentType = Option.getOrElse(header("content-type"), () => "");
      if (response.status === 416)
        return yield* new RangeNotSatisfiable({
          length: Option.flatMap(header("content-range"), parseUnsatisfiedLength),
        });
      if (contentType.startsWith("application/json")) {
        // A refusal fails here. A JSON success is not a file, so it is unexpected.
        yield* Effect.flatMap(decodeEnvelope(response), unwrap);
        return yield* new UnexpectedResponse({ status: response.status, contentType });
      }
      if (response.status !== 200 && response.status !== 206)
        return yield* new UnexpectedResponse({ status: response.status, contentType });
      return {
        contentType,
        length: Option.map(header("content-length"), Number),
        range: Option.flatMap(header("content-range"), parseContentRange),
        etag: header("etag"),
        lastModified: header("last-modified"),
        bytes: response.stream,
      };
    });

/** Asks for a track's bytes, all of them or one range. */
export const trackStream =
  (client: HttpClient.HttpClient) =>
  (params: StreamParams, range: Option.Option<ByteRange> = Option.none()) =>
    media(client)(
      HttpClientRequest.get("/rest/stream").pipe(
        HttpClientRequest.setUrlParams(params),
        Option.match(range, {
          onNone: () => (request: HttpClientRequest.HttpClientRequest) => request,
          onSome: (wanted) => HttpClientRequest.setHeader("range", rangeHeader(wanted)),
        }),
      ),
    ).pipe(Effect.withSpan("OpenSubsonic.stream"));

/**
 * Asks for a cover image by the `coverArt` id an album, track or artist carries. With
 * `size` the server scales it to fit that many pixels square; without, it sends what it has.
 */
export const coverArt = (client: HttpClient.HttpClient) => (params: GetCoverArtParams) =>
  media(client)(
    HttpClientRequest.get("/rest/getCoverArt").pipe(HttpClientRequest.setUrlParams(params)),
  ).pipe(Effect.withSpan("OpenSubsonic.coverArt"));
