import { Effect, flow } from "effect";
import { HttpClient, HttpClientRequest } from "effect/http";

import { authParams, type Credentials } from "./credentials.ts";
import { make as makeGenerated } from "./generated/httpclient.ts";
import { coverArt, trackStream } from "./stream.ts";

/** The protocol version this client speaks, sent as `v` with every request. */
export const protocolVersion = "1.16.1";

export type Connection = {
  /** The server's address, up to but not including `/rest`. */
  readonly url: string;
  /** What this client calls itself to the server, sent as `c`. */
  readonly clientName: string;
  readonly credentials: Credentials;
};

/**
 * Makes every request go to `connection.url` as `connection.credentials`, asking for JSON.
 * The specification describes these parameters as security schemes, so the generated
 * client leaves them out and they are added here, once.
 */
export const authenticated = (connection: Connection) =>
  HttpClient.mapRequest(
    flow(
      HttpClientRequest.prependUrl(connection.url),
      HttpClientRequest.appendUrlParams({
        ...authParams(connection.credentials),
        v: protocolVersion,
        c: connection.clientName,
        f: "json",
      }),
    ),
  );

/**
 * A client for one server: `api` is the generated operations, whose JSON results still
 * need `unwrap`; `stream` fetches a track's bytes and `coverArt` an image.
 */
export const connect = (connection: Connection) =>
  Effect.map(HttpClient.HttpClient, (http) => {
    const client = authenticated(connection)(http);
    return { api: makeGenerated(client), stream: trackStream(client), coverArt: coverArt(client) };
  });
