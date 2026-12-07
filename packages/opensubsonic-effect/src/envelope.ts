import { Effect, Schema } from "effect";

import type { SubsonicFailureResponse } from "./generated/httpclient.ts";

/**
 * The server understood the request and refused it. The protocol reports this inside a
 * response whose HTTP status is 200, so it is not an HTTP error. `code` is the protocol's:
 * 40 is wrong credentials, 50 not authorised, 70 not found.
 */
export class ProtocolFailure extends Schema.TaggedError<ProtocolFailure>()("ProtocolFailure", {
  code: Schema.Number,
  message: Schema.String,
}) {}

/** The response was JSON with no `subsonic-response` in it, so not this protocol's. */
export class MissingEnvelope extends Schema.TaggedError<MissingEnvelope>()("MissingEnvelope", {}) {}

type Ok = { readonly status: "ok" };

const isFailure = (inner: Ok | SubsonicFailureResponse): inner is SubsonicFailureResponse =>
  inner.status === "failed";

/**
 * Takes a decoded response out of its `subsonic-response` wrapper: the success as the
 * value, a refusal as a `ProtocolFailure`.
 */
export const unwrap = <S extends Ok>(response: {
  readonly "subsonic-response"?: S | SubsonicFailureResponse;
}): Effect.Effect<S, ProtocolFailure | MissingEnvelope> =>
  Effect.gen(function* () {
    const inner = response["subsonic-response"];
    if (inner === undefined) return yield* new MissingEnvelope();
    if (isFailure(inner))
      return yield* new ProtocolFailure({
        code: inner.error.code,
        message: inner.error.message ?? "",
      });
    return inner;
  }).pipe(Effect.withSpan("OpenSubsonic.unwrap"));
