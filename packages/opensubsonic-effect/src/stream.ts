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
import { MissingEnvelope, type ProtocolFailure, unwrap } from "./envelope.ts";
import { type StreamParams, SubsonicResponse } from "./generated/httpclient.ts";

/** The range asked for starts past the end of the file, which is `length` bytes if known. */
export class RangeNotSatisfiable extends Schema.TaggedError<RangeNotSatisfiable>()(
  "RangeNotSatisfiable",
  { length: Schema.Option(Schema.Number) },
) {}

/** The server answered with something that is neither audio nor a protocol refusal. */
export class UnexpectedResponse extends Schema.TaggedError<UnexpectedResponse>()(
  "UnexpectedResponse",
  { status: Schema.Number, contentType: Schema.String },
) {}

/** A file's bytes as they arrive, with what the server said about them. */
export type AudioStream = {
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

export type StreamFailure =
  | ProtocolFailure
  | MissingEnvelope
  | RangeNotSatisfiable
  | UnexpectedResponse
  | HttpClientError.HttpClientError
  | Schema.SchemaError;

const decodeEnvelope = HttpClientResponse.schemaBodyJson(SubsonicResponse);

/**
 * Asks for a track's bytes, all of them or one range. The generated client's `stream`
 * cannot send a `Range` header or show the response's headers, so this does both. A
 * refusal arrives as JSON with status 200, and is told from audio by its content type.
 */
export const trackStream =
  (client: HttpClient.HttpClient) =>
  (
    params: StreamParams,
    range: Option.Option<ByteRange> = Option.none(),
  ): Effect.Effect<AudioStream, StreamFailure> =>
    Effect.gen(function* () {
      const response = yield* client.execute(
        HttpClientRequest.get("/rest/stream").pipe(
          HttpClientRequest.setUrlParams(params),
          Option.match(range, {
            onNone: () => (request: HttpClientRequest.HttpClientRequest) => request,
            onSome: (wanted) => HttpClientRequest.setHeader("range", rangeHeader(wanted)),
          }),
        ),
      );
      const header = (name: string) => Option.fromNullishOr(response.headers[name]);
      const contentType = Option.getOrElse(header("content-type"), () => "");
      if (response.status === 416)
        return yield* new RangeNotSatisfiable({
          length: Option.flatMap(header("content-range"), parseUnsatisfiedLength),
        });
      if (contentType.startsWith("application/json")) {
        yield* Effect.flatMap(decodeEnvelope(response), unwrap);
        return yield* new MissingEnvelope();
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
