import * as Cloudflare from "@alchemy.run/cloudflare";
import { layerDurableObjects } from "@alchemy.run/domain/Cloudflare";
import { Effect, Layer, Option } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";

import { ImportTrack, Library, Track, TrackId, TrackSummary } from "./library.ts";
import { asked, contentRange } from "./range.ts";

// The spike's server: a track goes in with PUT, the model records it, and GET sends its
// audio back, whole or by byte range, straight from the bucket. Nothing here checks who
// is asking; a real server authorises before any of it.
//
//   GET  /                            what this server is
//   PUT  /tracks/<id>?title=<title>   the file as the body
//   GET  /tracks/<id>                 what the library knows of the track
//   GET  /tracks/<id>/audio           its audio; HEAD and Range are answered

const Media = Cloudflare.R2.Bucket("Media");

// A page on another origin may read these, and send a Range header. Without the exposed
// names a browser hides Content-Range from the page, and a player cannot tell which
// bytes it was given.
const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, PUT, OPTIONS",
  // Effect's HTTP client sends its trace with each request, which a browser asks leave for.
  "access-control-allow-headers": "range, content-type, traceparent, b3",
  "access-control-expose-headers": "content-range, content-length, accept-ranges, etag",
  "access-control-max-age": "3600",
};

const hex = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");

const notFound = HttpServerResponse.text("Not found", { status: 404, headers: cors });
const failed = HttpServerResponse.text("The server could not answer", {
  status: 500,
  headers: cors,
});

const LibraryLive = Library.layer(Layer.empty).pipe(Layer.provide(layerDurableObjects()));

type Request = HttpServerRequest.HttpServerRequest;
/** What a request is answered from: the bucket, and the model's tracks and their summaries. */
type Shelf = {
  readonly media: Cloudflare.R2.ReadWriteBucketClient;
  readonly tracks: Effect.Success<typeof Track>;
  readonly summaries: Effect.Success<typeof TrackSummary>;
};

/** Stores the file under its content's hash, then records the track. */
const store = ({ media, tracks }: Shelf, id: TrackId, title: string, request: Request) =>
  Effect.gen(function* () {
    const bytes = yield* request.arrayBuffer;
    const digest = yield* Effect.promise(() => crypto.subtle.digest("SHA-256", bytes));
    const key = `sha256-${hex(digest)}`;
    const contentType = request.headers["content-type"] ?? "application/octet-stream";
    yield* media.put(key, bytes, { httpMetadata: { contentType } });
    const receipt = yield* tracks.send(
      new ImportTrack({ trackId: id, title, media: key, contentType, bytes: bytes.byteLength }),
    );
    return yield* HttpServerResponse.json(
      { media: key, version: receipt.version },
      { status: 201, headers: cors },
    );
  }).pipe(
    // The file is in the bucket by now, with no track that names it: a real import
    // records the upload first, and clears away what was never committed.
    Effect.catchTag("AlreadyImported", (rejection) =>
      HttpServerResponse.json({ refused: rejection._tag }, { status: 409, headers: cors }),
    ),
  );

/** A track's audio from the bucket: all of it, or the part a Range header asks for. */
const audio = ({ media }: Shelf, key: string, contentType: string, request: Request) =>
  Effect.gen(function* () {
    const found = yield* media.head(key);
    if (found === null) return notFound;
    const headers = {
      ...cors,
      "accept-ranges": "bytes",
      "content-type": contentType,
      etag: found.httpEtag,
    };
    const range = asked(request.headers["range"], found.size);
    if (range._tag === "Unsatisfiable")
      return HttpServerResponse.empty({
        status: 416,
        headers: { ...headers, "content-range": `bytes */${found.size}` },
      });
    const part = range._tag === "Part" ? range : { offset: 0, length: found.size };
    const sent = {
      ...headers,
      "content-length": String(part.length),
      ...(range._tag === "Part" ? { "content-range": contentRange(part, found.size) } : {}),
    };
    const status = range._tag === "Part" ? 206 : 200;
    if (request.method === "HEAD") return HttpServerResponse.empty({ status, headers: sent });
    const object = yield* media.get(key, { range: part });
    if (object === null) return notFound;
    // The bucket's own stream where there is one, so no chunk passes through JavaScript.
    return object.readable === undefined
      ? HttpServerResponse.stream(object.body, { status, headers: sent })
      : HttpServerResponse.raw(object.readable, { status, headers: sent });
  });

/** Answers one request. */
const answer = (shelf: Shelf) =>
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const url = new URL(request.url, "http://localhost");
    const [, root, id, leaf] = url.pathname.split("/");
    if (request.method === "OPTIONS")
      return HttpServerResponse.empty({ status: 204, headers: cors });
    // What this is, for a player that has only an address.
    if (root === "" && request.method === "GET")
      return yield* HttpServerResponse.json(
        { mleko: { id: "spike", name: "mleko spike" } },
        { headers: cors },
      );
    if (root !== "tracks" || id === undefined || id === "") return notFound;
    const trackId = TrackId.make(decodeURIComponent(id));
    if (request.method === "PUT" && leaf === undefined)
      return yield* store(shelf, trackId, url.searchParams.get("title") ?? id, request);
    const summary = Option.getOrUndefined(yield* shelf.summaries.get(Track.ref(trackId)));
    if (summary === undefined || summary.media === null) return notFound;
    if (leaf === "audio") return yield* audio(shelf, summary.media, summary.contentType, request);
    return yield* HttpServerResponse.json(summary, { headers: cors });
  }).pipe(
    Effect.tapError((error) => Effect.logError("The server could not answer", error)),
    // The Worker's edge: whatever went wrong, the caller is told only that it did.
    Effect.match({ onFailure: () => failed, onSuccess: (response) => response }),
  );

export default class Server extends Cloudflare.Worker<Server>()(
  "Server",
  { main: import.meta.url },
  Effect.all({
    media: Cloudflare.R2.ReadWriteBucket(Media),
    tracks: Track,
    summaries: TrackSummary,
  }).pipe(
    Effect.map((shelf) => ({ fetch: answer(shelf) })),
    Effect.provide(Layer.mergeAll(LibraryLive, Cloudflare.R2.ReadWriteBucketBinding)),
  ),
) {}
