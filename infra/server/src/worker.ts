import * as Cloudflare from "@alchemy.run/cloudflare";
import { layerDurableObjects } from "@alchemy.run/domain/Cloudflare";
import { pictureFrom, secondsIn, tagsIn } from "@mleko/audio/tags";
import {
  Config,
  Context,
  Effect,
  Layer,
  Option,
  Redacted,
  Result,
  Schema,
  type Scope,
} from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";

import { type Actor, CurrentActor, ListenerId, Session } from "./actor.ts";
import { type Asked, bearer, keyIdOf, newKey, ownerKeyLength, routeOf, ruling } from "./door.ts";
import { actorFor, IssueKey, KeyId, KeyRing, RevokeKey, ring } from "./keys.ts";
import {
  DescribeTrack,
  GiveTrackPicture,
  ImportTrack,
  Library,
  LibraryApi,
  LibraryHandlers,
  RemoveTrack,
  Track,
  TrackId,
  trackSorts,
  TrackSummary,
  WithdrawTrackPicture,
} from "./library.ts";
import { albumSorts } from "./albums.ts";
import { asked, contentRange } from "./range.ts";
import { serverId } from "./server-id.ts";
import { D1TrackStore } from "./track-store-d1.ts";

// The server: a track goes in with PUT, the model records it and lists it, and GET sends
// its audio back, whole or by byte range, straight from the bucket. Every request but a
// browser's preflight must carry a key, as `Authorization: Bearer <key>`: the owner's, or
// one the owner made for a listener (docs/adr/0019-who-is-asking.md). The door (door.ts)
// says which of these is whose.
//
//   GET    /                            what this server is, and who the key makes its sender
//   GET    /tracks?search=<text>        its tracks, a page at a time (after, take), in an
//                                       order (sort, order), of a genre, year or format,
//                                       with how many there are in all
//                                       on an album (album, albumArtist) or by an artist
//   GET    /facets                      each genre, year and format, with its tracks counted
//   GET    /albums?search=<text>        the albums the tracks make, a page at a time, in an
//                                       order (sort, order), by an artist, of a genre or
//                                       year, with how many there are in all
//   GET    /artists?search=<text>       the artists of the tracks and albums, by name
//   GET    /tracks/<id>                 what the library knows of the track
//   GET    /tracks/<id>/audio           its audio; HEAD and Range are answered. Asked with
//                                       ?media=<its file's hash>, it may be kept for good;
//                                       asked with a file the track has not, it is not found
//   GET    /pictures/<hash>             a picture a track names, which never changes
// and for the owner alone:
//   PUT    /tracks/<id>?title=<title>   the file as the body; its tags, picture and length
//                                       are read, and the tags name it where no title is given
//   POST   /tracks/<id>/tags            read its file again, and record what it says now
//   PUT    /tracks/<id>/picture         a picture as the body, shown in place of any the
//                                       file has, and left standing when it is read again
//   DELETE /tracks/<id>/picture         take that picture back, for the file's own or none
//   DELETE /tracks/<id>                 take it out of the library, and its file and its
//                                       picture where no other track has them
//   POST   /keys?listener=<name>        a new key for that listener, shown this once
//   GET    /keys                        every key's id, whose it is, and when it was revoked
//   DELETE /keys/<id>                   revoke a key

const Media = Cloudflare.R2.Bucket("Media");

// A page on another origin may read these, and send a Range header. Without the exposed
// names a browser hides Content-Range from the page, and a player cannot tell which
// bytes it was given.
const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, PUT, POST, DELETE, OPTIONS",
  // Effect's HTTP client sends its trace with each request, which a browser asks leave for.
  "access-control-allow-headers": "authorization, range, content-type, traceparent, b3",
  "access-control-expose-headers": "content-range, content-length, accept-ranges, etag",
  "access-control-max-age": "3600",
};

const hex = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");

const notFound = HttpServerResponse.text("Not found", { status: 404, headers: cors });
const preflight = HttpServerResponse.empty({ status: 204, headers: cors });
/** For a listener who asked for what is the owner's. */
const notTheirs = HttpServerResponse.jsonUnsafe(
  { refused: "NotOwner" },
  { status: 403, headers: cors },
);
/**
 * For a caller with no key, or one that is not known. It says what kind of server this
 * is, so a player can tell "wrong key" from "not a Mleko server", and nothing more.
 */
const unknown = HttpServerResponse.jsonUnsafe(
  { mleko: { asks: "key" } },
  { status: 401, headers: { ...cors, "www-authenticate": 'Bearer realm="mleko"' } },
);
const failed = HttpServerResponse.text("The server could not answer", {
  status: 500,
  headers: cors,
});

/** For a request that cannot be answered as it was made. */
const refusing = (refused: string) =>
  HttpServerResponse.json({ refused }, { status: 400, headers: cors });

const LibraryLive = Library.layer(LibraryHandlers).pipe(
  Layer.provide(D1TrackStore),
  Layer.provide(Layer.mergeAll(layerDurableObjects(), Cloudflare.D1.QueryDatabaseBinding)),
);

type Request = HttpServerRequest.HttpServerRequest;
// All a query of the model needs but its actor, whom each request brings.
type Hosted = Exclude<Effect.Services<typeof LibraryApi.clientInProcess>, Scope.Scope | Session>;
/** What a request is answered from: the bucket, and the model's tracks and their summaries. */
type Shelf = {
  /** The model as this Worker hosts it, which a query across tracks is asked of. */
  readonly hosted: Context.Context<Hosted>;
  readonly media: Cloudflare.R2.ReadWriteBucketClient;
  readonly tracks: Effect.Success<typeof Track>;
  readonly summaries: Effect.Success<typeof TrackSummary>;
  readonly keys: Effect.Success<typeof KeyRing>;
  /** The owner's key, from the deploy's secrets. */
  readonly ownerKey: Redacted.Redacted<string>;
  /** Asks the database which server this is. */
  readonly server: Effect.Success<typeof serverId>;
};

/** Where the bucket keeps a picture: beside the audio, under its own content's hash. */
const pictureAt = (hash: string) => `pictures/${hash}`;

/** Puts a picture in the bucket under its content's hash, as what it was found to be, and gives the hash. */
const shelved = (
  media: Shelf["media"],
  picture: { readonly type: string; readonly bytes: Uint8Array<ArrayBuffer> },
) =>
  Effect.gen(function* () {
    const digest = yield* Effect.promise(() => crypto.subtle.digest("SHA-256", picture.bytes));
    const hash = `sha256-${hex(digest)}`;
    yield* media.put(pictureAt(hash), picture.bytes, {
      httpMetadata: { contentType: picture.type },
    });
    return hash;
  });

/**
 * What a file says of itself, as the model records it: its tags, how long it runs, and
 * its picture by its hash. The picture's bytes go to the bucket and nowhere else, and
 * are there before any track names them.
 */
const described = ({ media }: Shelf, bytes: ArrayBuffer) =>
  Effect.gen(function* () {
    const whole = new Uint8Array(bytes);
    const { picture, ...tags } = tagsIn(whole);
    const seconds = secondsIn(whole);
    const timed: typeof tags & { readonly seconds?: number; readonly picture?: string } = {
      ...tags,
      ...(seconds === undefined ? {} : { seconds }),
    };
    if (picture === undefined) return timed;
    return { ...timed, picture: yield* shelved(media, picture) };
  });

/**
 * Clears a picture out of the bucket where no track has it any longer, asked once the
 * list has taken in what `receipt` recorded. One that could not be counted or cleared
 * is left for another day.
 */
const unpictured = (
  { hosted, media }: Shelf,
  picture: string | undefined,
  receipt: { readonly stream: string; readonly version: number },
) =>
  Effect.gen(function* () {
    if (picture === undefined) return;
    const library = yield* Effect.provide(
      LibraryApi.clientInProcess,
      trusting(yield* CurrentActor),
    );
    const others = yield* library.TracksShowing({ picture }, { atLeast: receipt });
    if (others === 0) yield* media.delete(pictureAt(picture));
  }).pipe(
    Effect.scoped,
    Effect.provide(hosted),
    Effect.catchTag("ConsistencyTimeout", () => Effect.void),
  );

/**
 * Stores the file under its content's hash, then records the track with what its tags
 * say. A title given with the request is used before the tags' own, and the id after it.
 */
const store = (shelf: Shelf, id: TrackId, title: string | null, request: Request) =>
  Effect.gen(function* () {
    const { media, tracks } = shelf;
    const bytes = yield* request.arrayBuffer;
    const digest = yield* Effect.promise(() => crypto.subtle.digest("SHA-256", bytes));
    const key = `sha256-${hex(digest)}`;
    const contentType = request.headers["content-type"] ?? "application/octet-stream";
    yield* media.put(key, bytes, { httpMetadata: { contentType } });
    const tags = yield* described(shelf, bytes);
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
    yield* readable(shelf, id, receipt);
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
    Effect.catchTag("NotOwner", () => Effect.sync(() => notTheirs)),
  );

/**
 * Reads a track's file from the bucket again and records what it says now: for a track
 * imported before its tags, picture or length were read, or before the reader could
 * read them. A picture the track had, and no track has now, is cleared away. A picture
 * the owner gave stands: the file's own is read, found unwanted, and cleared again.
 */
const retag = (shelf: Shelf, id: TrackId, key: string) =>
  Effect.gen(function* () {
    const { media, tracks } = shelf;
    const object = yield* media.get(key);
    if (object === null) return notFound;
    const before = yield* tracks.get(Track.ref(id));
    const tags = yield* described(shelf, yield* object.arrayBuffer());
    const receipt = yield* tracks.send(new DescribeTrack({ ...tags, trackId: id }));
    yield* readable(shelf, id, receipt);
    const had = before._tag === "Imported" ? before.picture : undefined;
    const stands = before._tag === "Imported" && before.given === true;
    const { picture: own, ...rest } = tags;
    const shown = stands ? had : own;
    if (had !== shown) yield* unpictured(shelf, had, receipt);
    if (own !== shown) yield* unpictured(shelf, own, receipt);
    return yield* HttpServerResponse.json(
      {
        tags: { ...rest, ...(shown === undefined ? {} : { picture: shown }) },
        version: receipt.version,
      },
      { headers: cors },
    );
  }).pipe(
    Effect.catchTag("NotImported", () => Effect.sync(() => notFound)),
    Effect.catchTag("NotOwner", () => Effect.sync(() => notTheirs)),
  );

/**
 * Gives a track the picture sent as the request's body, in place of any its file has.
 * What it is goes by its bytes, as with a picture in a tag. The picture it replaces is
 * cleared away where no track shows it.
 */
const give = (shelf: Shelf, id: TrackId, request: Request) =>
  Effect.gen(function* () {
    const { media, tracks } = shelf;
    const before = yield* tracks.get(Track.ref(id));
    if (before._tag === "Absent") return notFound;
    const sent = pictureFrom(new Uint8Array(yield* request.arrayBuffer));
    if (sent === undefined)
      return yield* refusing("A picture is a JPEG, PNG, GIF or WebP of up to 10 MB");
    const hash = yield* shelved(media, sent);
    const receipt = yield* tracks.send(new GiveTrackPicture({ trackId: id, picture: hash }));
    yield* readable(shelf, id, receipt);
    if (before.picture !== hash) yield* unpictured(shelf, before.picture, receipt);
    return yield* HttpServerResponse.json(
      { picture: hash, version: receipt.version },
      { headers: cors },
    );
  }).pipe(
    Effect.catchTag("NotImported", () => Effect.sync(() => notFound)),
    Effect.catchTag("NotOwner", () => Effect.sync(() => notTheirs)),
  );

/**
 * Takes back the picture a track was given. Its file is read again for its own, which
 * the track shows from then on, and the one taken back is cleared away where no track
 * shows it. A track given none is left as it is.
 */
const withdraw = (shelf: Shelf, id: TrackId) =>
  Effect.gen(function* () {
    const { media, tracks } = shelf;
    const before = yield* tracks.get(Track.ref(id));
    if (before._tag === "Absent") return notFound;
    const done = HttpServerResponse.empty({ status: 204, headers: cors });
    if (before.given !== true) return done;
    const object = yield* media.get(before.media);
    const own =
      object === null ? undefined : (yield* described(shelf, yield* object.arrayBuffer())).picture;
    const receipt = yield* tracks.send(
      new WithdrawTrackPicture({ trackId: id, ...(own === undefined ? {} : { picture: own }) }),
    );
    yield* readable(shelf, id, receipt);
    if (before.picture !== own) yield* unpictured(shelf, before.picture, receipt);
    return done;
  }).pipe(
    Effect.catchTag("NotImported", () => Effect.sync(() => notFound)),
    Effect.catchTag("NotOwner", () => Effect.sync(() => notTheirs)),
  );

/**
 * Takes a track out of the library, then its file and its picture out of the bucket
 * unless another track has the same. The track's own state is read, not its summary,
 * which can lag: a track just imported can be removed at once.
 */
const remove = (shelf: Shelf, id: TrackId) =>
  Effect.gen(function* () {
    const { media, tracks } = shelf;
    const track = yield* tracks.get(Track.ref(id));
    if (track._tag === "Absent") return notFound;
    const receipt = yield* tracks.send(new RemoveTrack({ trackId: id }));
    const library = yield* Effect.provide(
      LibraryApi.clientInProcess,
      trusting(yield* CurrentActor),
    );
    // Asked once the list has taken the removal in, so this track is not counted.
    const others = yield* library.TracksHolding({ media: track.media }, { atLeast: receipt });
    // A file that could not be cleared is left for another day: the track is gone already.
    if (others === 0) yield* media.delete(track.media);
    yield* unpictured(shelf, track.picture, receipt);
    return HttpServerResponse.empty({ status: 204, headers: cors });
  }).pipe(
    Effect.scoped,
    Effect.provide(shelf.hosted),
    Effect.catchTag("NotOwner", () => Effect.sync(() => notTheirs)),
  );

/**
 * What a browser is told of an address that names one file for good: it may keep what it
 * was sent, for a year, for this listener alone, and need not ask again.
 */
const keptForGood = "private, max-age=31536000, immutable";

/**
 * A track's audio from the bucket: all of it, or the part a Range header asks for. A
 * track's id can take another file once it is removed, so its address alone names no one
 * file. Asked with the file's hash as `named`, it does, and may be kept for good
 * (docs/adr/0032-listening-like-a-streaming-service.md); asked with a file the track has
 * not, that file is not to be had here.
 */
const audio = (
  { media }: Shelf,
  key: string,
  contentType: string,
  request: Request,
  named: string | null,
) =>
  Effect.gen(function* () {
    if (named !== null && named !== key) return notFound;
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
      ...(named === null ? {} : { "cache-control": keptForGood }),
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

/**
 * A picture from the bucket. Its address is its content's hash, so what is at it never
 * changes and a caller may keep it for good. It is sent as the kind of picture it was
 * found to be when it was stored, and a browser is told to take it as nothing else.
 */
const picture = ({ media }: Shelf, hash: string) =>
  Effect.gen(function* () {
    const object = yield* media.get(pictureAt(hash));
    if (object === null) return notFound;
    const headers = {
      ...cors,
      "content-type": object.httpMetadata?.contentType ?? "application/octet-stream",
      "content-length": String(object.size),
      "cache-control": keptForGood,
      "x-content-type-options": "nosniff",
      etag: object.httpEtag,
    };
    return object.readable === undefined
      ? HttpServerResponse.stream(object.body, { headers })
      : HttpServerResponse.raw(object.readable, { headers });
  });

/** A whole number a caller gave, or none where it gave nothing that reads as one. */
const count = (given: string | null) =>
  given !== null && /^\d+$/.test(given) ? Number(given) : undefined;

/** The door has found the actor already, so the model's own check is told to trust it. */
const trusting = (actor: Actor) =>
  Layer.succeed(Session, (effect) => Effect.provideService(effect, CurrentActor, actor));

/**
 * Holds an answer until what the command at `receipt` recorded can be read: by the
 * track's summary, which `GET /tracks/<id>` and its audio are answered from, and by the
 * list. Without it a caller told "created" could ask for the track at once and be told
 * there is none. A read that is still behind after the model's own wait is let go: the
 * command is recorded all the same, and saying otherwise would be the worse answer.
 */
const readable = (
  { hosted, summaries }: Shelf,
  id: TrackId,
  receipt: { readonly stream: string; readonly version: number },
) =>
  Effect.gen(function* () {
    yield* summaries.get(Track.ref(id), { atLeast: receipt });
    const library = yield* Effect.provide(
      LibraryApi.clientInProcess,
      trusting(yield* CurrentActor),
    );
    yield* library.FindTracks({ text: "" }, { take: 1, atLeast: receipt });
  }).pipe(
    Effect.scoped,
    Effect.provide(hosted),
    Effect.catchTag("ConsistencyTimeout", () => Effect.void),
  );

const orders: Record<string, boolean> = { asc: false, desc: true };

/**
 * Which things a request asks for and in what order, by the columns `sorts` names, or
 * why it cannot be answered. An order or a year the server does not know is refused,
 * never passed over: a list in another order than was asked for would be shown under a
 * heading that says otherwise.
 */
const listing = <S extends string>(given: URLSearchParams, sorts: ReadonlyArray<S>) => {
  const sortBy = Schema.decodeUnknownOption(Schema.Literals(sorts));
  const sort = Option.fromNullOr(given.get("sort")).pipe(Option.map(sortBy));
  const descending = Option.fromNullOr(given.get("order")).pipe(
    Option.map((order) => Option.fromUndefinedOr(orders[order])),
  );
  const year = Option.fromNullOr(given.get("year")).pipe(
    Option.map(Option.liftPredicate((digits: string) => /^\d{4}$/.test(digits))),
  );
  const unknown = (said: Option.Option<Option.Option<unknown>>) =>
    Option.isSome(said) && Option.isNone(said.value);
  if (unknown(sort)) return Result.fail(`The list is ordered by one of: ${sorts.join(", ")}`);
  if (unknown(descending)) return Result.fail("An order is asc or desc");
  if (unknown(year)) return Result.fail("A year is four digits");
  const [genre, format, album, artist, albumArtist] = [
    "genre",
    "format",
    "album",
    "artist",
    "albumArtist",
  ].map((name) => given.get(name));
  const inYear = Option.match(Option.flatten(year), {
    onNone: () => ({}),
    onSome: (digits) => ({ year: Number(digits) }),
  });
  const sortedBy = Option.match(Option.flatten(sort), {
    onNone: () => ({}),
    onSome: (by) => ({ sort: by }),
  });
  const running = Option.match(Option.flatten(descending), {
    onNone: () => ({}),
    onSome: (down) => ({ descending: down }),
  });
  const which = {
    text: given.get("search") ?? "",
    ...(genre === null ? {} : { genre }),
    ...(format === null ? {} : { format }),
    ...(album === null ? {} : { album }),
    ...(artist === null ? {} : { artist }),
    ...(albumArtist === null ? {} : { albumArtist }),
    ...inYear,
  };
  return Result.succeed({ which, ordered: { ...sortedBy, ...running } });
};

/**
 * A page of the library's tracks and how many there are on all its pages, through the
 * model's own queries.
 */
const list = ({ hosted }: Shelf, url: URL) => {
  const take = count(url.searchParams.get("take"));
  const after = url.searchParams.get("after");
  const wanted = listing(url.searchParams, trackSorts);
  if (Result.isFailure(wanted)) return refusing(wanted.failure);
  const { which, ordered } = wanted.success;
  return Effect.gen(function* () {
    const library = yield* Effect.provide(
      LibraryApi.clientInProcess,
      trusting(yield* CurrentActor),
    );
    const page = yield* library.FindTracks(
      { ...which, ...ordered },
      { ...(take === undefined ? {} : { take }), ...(after === null ? {} : { after }) },
    );
    const total = yield* library.CountTracks(which);
    return yield* HttpServerResponse.json({ ...page, total }, { headers: cors });
  }).pipe(Effect.scoped, Effect.provide(hosted));
};

/** Where a page starts and how long it is, as a caller gave them. */
const paging = (url: URL) => {
  const take = count(url.searchParams.get("take"));
  const after = url.searchParams.get("after");
  return { ...(take === undefined ? {} : { take }), ...(after === null ? {} : { after }) };
};

/**
 * A page of the albums the library's tracks make and how many there are on all its
 * pages. A track's format and album filter no album, and are refused.
 */
const albums = ({ hosted }: Shelf, url: URL) => {
  const wanted = listing(url.searchParams, albumSorts);
  if (Result.isFailure(wanted)) return refusing(wanted.failure);
  const { which, ordered } = wanted.success;
  if (which.format !== undefined || which.album !== undefined || which.albumArtist !== undefined)
    return refusing("Albums are asked for by search, artist, genre and year");
  const { text, artist, genre, year } = which;
  const asking = {
    text,
    ...(artist === undefined ? {} : { artist }),
    ...(genre === undefined ? {} : { genre }),
    ...(year === undefined ? {} : { year }),
  };
  return Effect.gen(function* () {
    const library = yield* Effect.provide(
      LibraryApi.clientInProcess,
      trusting(yield* CurrentActor),
    );
    const page = yield* library.FindAlbums({ ...asking, ...ordered }, paging(url));
    const total = yield* library.CountAlbums(asking);
    return yield* HttpServerResponse.json({ ...page, total }, { headers: cors });
  }).pipe(Effect.scoped, Effect.provide(hosted));
};

/** A page of the artists whose name holds the search, and how many there are in all. */
const artists = ({ hosted }: Shelf, url: URL) =>
  Effect.gen(function* () {
    const text = url.searchParams.get("search") ?? "";
    const library = yield* Effect.provide(
      LibraryApi.clientInProcess,
      trusting(yield* CurrentActor),
    );
    const page = yield* library.FindArtists({ text }, paging(url));
    const total = yield* library.CountArtists({ text });
    return yield* HttpServerResponse.json({ ...page, total }, { headers: cors });
  }).pipe(Effect.scoped, Effect.provide(hosted));

/** The values the list can be filtered by, through the model's own query. */
const facets = ({ hosted }: Shelf) =>
  Effect.gen(function* () {
    const library = yield* Effect.provide(
      LibraryApi.clientInProcess,
      trusting(yield* CurrentActor),
    );
    return yield* HttpServerResponse.json(yield* library.TrackFacets({}), { headers: cors });
  }).pipe(Effect.scoped, Effect.provide(hosted));

/** A name the owner may give a listener: short, and safe to put in a path or a log. */
const listenerName = /^[\w.-]{1,64}$/;

/** Makes a key for a listener and answers with it. It is not kept, so it cannot be shown again. */
const issue = ({ keys }: Shelf, url: URL) =>
  Effect.gen(function* () {
    const name = url.searchParams.get("listener") ?? "";
    if (!listenerName.test(name))
      return yield* HttpServerResponse.json(
        { refused: "A listener needs a name of letters, digits, dots and dashes" },
        { status: 400, headers: cors },
      );
    const key = yield* newKey;
    const id = yield* keyIdOf(key);
    yield* keys.send(new IssueKey({ keyId: KeyId.make(id), listener: ListenerId.make(name) }));
    return yield* HttpServerResponse.json(
      { key, id, listener: name },
      { status: 201, headers: { ...cors, "cache-control": "no-store" } },
    );
  }).pipe(
    Effect.catchTag("KeyTaken", (rejection) =>
      HttpServerResponse.json({ refused: rejection._tag }, { status: 409, headers: cors }),
    ),
    Effect.catchTag("NotOwner", () => Effect.sync(() => notTheirs)),
  );

/** Every key's id, whose it is and when it was made and revoked. Never a key. */
const issued = ({ keys }: Shelf) =>
  Effect.flatMap(keys.get(ring), (held) =>
    HttpServerResponse.json(
      { keys: Object.entries(held.keys).map(([id, key]) => ({ id, ...key })) },
      { headers: { ...cors, "cache-control": "no-store" } },
    ),
  );

const revoke = ({ keys }: Shelf, id: string) =>
  keys.send(new RevokeKey({ keyId: KeyId.make(id) })).pipe(
    Effect.map(() => HttpServerResponse.empty({ status: 204, headers: cors })),
    Effect.catchTag("NoSuchKey", () => Effect.sync(() => notFound)),
    Effect.catchTag("NotOwner", () => Effect.sync(() => notTheirs)),
  );

type Filed = { readonly media: string; readonly contentType: string };

/** A track that is in the library, answered with `found`; "Not found" for one that is not. */
const withTrack = <A, E, R>(
  shelf: Shelf,
  id: string,
  found: (trackId: TrackId, file: Filed, summary: object) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const trackId = TrackId.make(id);
    const summary = Option.getOrUndefined(yield* shelf.summaries.get(Track.ref(trackId)));
    if (summary === undefined || summary.media === null) return notFound;
    return yield* found(trackId, { ...summary, media: summary.media }, summary);
  });

/** Who the request's key makes its sender, if anyone. */
const asking = ({ keys, ownerKey }: Shelf, request: Request) =>
  Option.match(bearer(request.headers["authorization"]), {
    onNone: () => Effect.succeed(Option.none<Actor>()),
    onSome: (key) =>
      Effect.gen(function* () {
        const owner = Redacted.value(ownerKey);
        return actorFor(
          yield* keyIdOf(key),
          // An owner's key too short to be safe is no owner's key at all.
          owner.length < ownerKeyLength ? "" : yield* keyIdOf(owner),
          yield* keys.get(ring),
        );
      }),
  });

/** What the server answers once the door has let the request in. */
const answerTo = (shelf: Shelf, asked: Asked, request: Request, url: URL, actor: Actor) =>
  Effect.gen(function* () {
    switch (asked._tag) {
      case "Preflight":
        return preflight;
      // What this is, for a player that has an address and a key.
      case "Server":
        return yield* HttpServerResponse.json(
          { mleko: { id: yield* shelf.server, name: "mleko" }, actor: actor._tag },
          { headers: cors },
        );
      case "ListTracks":
        return yield* list(shelf, url);
      case "ListFacets":
        return yield* facets(shelf);
      case "ListAlbums":
        return yield* albums(shelf, url);
      case "ListArtists":
        return yield* artists(shelf, url);
      case "StoreTrack":
        return yield* store(shelf, TrackId.make(asked.id), url.searchParams.get("title"), request);
      case "ReadTrack":
        return yield* withTrack(shelf, asked.id, (_id, _file, summary) =>
          HttpServerResponse.json(summary, { headers: cors }),
        );
      case "RetagTrack":
        return yield* withTrack(shelf, asked.id, (trackId, file) =>
          retag(shelf, trackId, file.media),
        );
      case "GivePicture":
        return yield* give(shelf, TrackId.make(asked.id), request);
      case "WithdrawPicture":
        return yield* withdraw(shelf, TrackId.make(asked.id));
      case "RemoveTrack":
        return yield* remove(shelf, TrackId.make(asked.id));
      case "TrackAudio":
        return yield* withTrack(shelf, asked.id, (_id, file) =>
          audio(shelf, file.media, file.contentType, request, url.searchParams.get("media")),
        );
      case "ReadPicture":
        return yield* picture(shelf, asked.hash);
      case "IssueKey":
        return yield* issue(shelf, url);
      case "ListKeys":
        return yield* issued(shelf);
      case "RevokeKey":
        return yield* revoke(shelf, asked.id);
      case "Nothing":
        return notFound;
    }
  });

/** Answers one request: names what it asks for, finds who is asking, and only then answers. */
const answer = (shelf: Shelf) =>
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const url = new URL(request.url, "http://localhost");
    const asked = routeOf(request.method, url.pathname);
    // A preflight carries no key, and is told only what may be sent.
    if (asked._tag === "Preflight") return preflight;
    const actor = yield* asking(shelf, request);
    const ruled = ruling(asked, actor);
    if (Option.isNone(actor) || ruled === "Unknown") return unknown;
    if (ruled === "NotTheirs") return notTheirs;
    return yield* Effect.provideService(
      answerTo(shelf, asked, request, url, actor.value),
      CurrentActor,
      actor.value,
    );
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
    keys: KeyRing,
    ownerKey: Config.Redacted("MLEKO_OWNER_KEY"),
    server: serverId,
  }).pipe(
    Effect.map((shelf) => ({ fetch: answer(shelf) })),
    Effect.provide(
      Layer.mergeAll(
        LibraryLive,
        Cloudflare.R2.ReadWriteBucketBinding,
        Cloudflare.D1.QueryDatabaseBinding,
      ),
    ),
  ),
) {}
