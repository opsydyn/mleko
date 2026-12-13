import * as Cloudflare from "@alchemy.run/cloudflare";
import { layerDurableObjects } from "@alchemy.run/domain/Cloudflare";
import { tagsIn } from "@widmo/audio/tags";
import { Context, Effect, Layer, Option, type Scope } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";

import {
  DescribeTrack,
  ImportTrack,
  Library,
  LibraryApi,
  LibraryHandlers,
  Track,
  TrackId,
  TrackSummary,
} from "./library.ts";
import { asked, contentRange } from "./range.ts";
import { D1TrackStore } from "./track-store-d1.ts";

// The server: a track goes in with PUT, the model records it and lists it, and GET sends
// its audio back, whole or by byte range, straight from the bucket. Nothing here checks
// who is asking; a real server authorises before any of it.
//
//   GET  /                            what this server is
//   GET  /tracks?search=<text>        its tracks by title, a page at a time (after, take)
//   PUT  /tracks/<id>?title=<title>   the file as the body; its tags are read, and name
//                                     it where no title is given
//   GET  /tracks/<id>                 what the library knows of the track
//   POST /tracks/<id>/tags            read its file's tags again, and record what they say
//   GET  /tracks/<id>/audio           its audio; HEAD and Range are answered

const Media = Cloudflare.R2.Bucket("Media");

// A page on another origin may read these, and send a Range header. Without the exposed
// names a browser hides Content-Range from the page, and a player cannot tell which
// bytes it was given.
const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, PUT, POST, OPTIONS",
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

const LibraryLive = Library.layer(LibraryHandlers).pipe(
  Layer.provide(D1TrackStore),
  Layer.provide(Layer.mergeAll(layerDurableObjects(), Cloudflare.D1.QueryDatabaseBinding)),
);

type Request = HttpServerRequest.HttpServerRequest;
type Hosted = Exclude<Effect.Services<typeof LibraryApi.clientInProcess>, Scope.Scope>;
/** What a request is answered from: the bucket, and the model's tracks and their summaries. */
type Shelf = {
  /** The model as this Worker hosts it, which a query across tracks is asked of. */
  readonly hosted: Context.Context<Hosted>;
  readonly media: Cloudflare.R2.ReadWriteBucketClient;
  readonly tracks: Effect.Success<typeof Track>;
  readonly summaries: Effect.Success<typeof TrackSummary>;
};

/** What a file's tags say of it, as the model records them: all but its picture. */
const described = (bytes: ArrayBuffer) => {
  const { picture: _, ...tags } = tagsIn(new Uint8Array(bytes));
  return tags;
};

/**
 * Stores the file under its content's hash, then records the track with what its tags
 * say. A title given with the request is used before the tags' own, and the id after it.
 */
const store = ({ media, tracks }: Shelf, id: TrackId, title: string | null, request: Request) =>
  Effect.gen(function* () {
    const bytes = yield* request.arrayBuffer;
    const digest = yield* Effect.promise(() => crypto.subtle.digest("SHA-256", bytes));
    const key = `sha256-${hex(digest)}`;
    const contentType = request.headers["content-type"] ?? "application/octet-stream";
    yield* media.put(key, bytes, { httpMetadata: { contentType } });
    const tags = described(bytes);
    const receipt = yield* tracks.send(
      new ImportTrack({
        ...tags,
        trackId: id,
        title: title ?? tags.title ?? id,
        media: key,
        contentType,
        bytes: bytes.byteLength,
      }),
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

/**
 * Reads a track's file from the bucket again and records what its tags say now: for a
 * track imported before its tags were read, or before the reader could read them.
 */
const retag = ({ media, tracks }: Shelf, id: TrackId, key: string) =>
  Effect.gen(function* () {
    const object = yield* media.get(key);
    if (object === null) return notFound;
    const tags = described(yield* object.arrayBuffer());
    const receipt = yield* tracks.send(new DescribeTrack({ ...tags, trackId: id }));
    return yield* HttpServerResponse.json({ tags, version: receipt.version }, { headers: cors });
  }).pipe(Effect.catchTag("NotImported", () => Effect.sync(() => notFound)));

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

/** A whole number a caller gave, or none where it gave nothing that reads as one. */
const count = (given: string | null) =>
  given !== null && /^\d+$/.test(given) ? Number(given) : undefined;

/** A page of the library's tracks, through the model's own query. */
const list = ({ hosted }: Shelf, url: URL) => {
  const take = count(url.searchParams.get("take"));
  const after = url.searchParams.get("after");
  return Effect.gen(function* () {
    const library = yield* LibraryApi.clientInProcess;
    const page = yield* library.FindTracks(
      { text: url.searchParams.get("search") ?? "" },
      { ...(take === undefined ? {} : { take }), ...(after === null ? {} : { after }) },
    );
    return yield* HttpServerResponse.json(page, { headers: cors });
  }).pipe(Effect.scoped, Effect.provide(hosted));
};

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
    if (root !== "tracks") return notFound;
    if (id === undefined || id === "")
      return request.method === "GET" ? yield* list(shelf, url) : notFound;
    const trackId = TrackId.make(decodeURIComponent(id));
    if (request.method === "PUT" && leaf === undefined)
      return yield* store(shelf, trackId, url.searchParams.get("title"), request);
    const summary = Option.getOrUndefined(yield* shelf.summaries.get(Track.ref(trackId)));
    if (summary === undefined || summary.media === null) return notFound;
    if (leaf === "tags")
      return request.method === "POST" ? yield* retag(shelf, trackId, summary.media) : notFound;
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
    hosted: Effect.context<Hosted>(),
    media: Cloudflare.R2.ReadWriteBucket(Media),
    tracks: Track,
    summaries: TrackSummary,
  }).pipe(
    Effect.map((shelf) => ({ fetch: answer(shelf) })),
    Effect.provide(Layer.mergeAll(LibraryLive, Cloudflare.R2.ReadWriteBucketBinding)),
  ),
) {}
