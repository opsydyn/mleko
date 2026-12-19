import { expect, it } from "@effect/vitest";
import { Effect, Layer, Option, Redacted, Stream } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

// The server's own reading of a Range header, so this stand-in answers as the server does.
import { asked, contentRange } from "../../../infra/server/src/range.ts";
import { makeLibrary } from "./library";
import { arriving, joined, SourceFailure, trackKey, type Arriving } from "./music-source";
import { mlekoSource, NotMleko } from "./source-mleko";

// One of Mleko's own servers, holding one track of four mebibytes, answered here as
// infra/server/src/worker.ts answers.
const audio = Uint8Array.from({ length: 4 * 1024 * 1024 }, (_, at) => at % 251);
const json = (body: object, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const partOf = (range: string | undefined) => {
  const part = asked(range, audio.length);
  if (part._tag === "Unsatisfiable")
    return new Response(null, {
      status: 416,
      headers: { "content-range": `bytes */${audio.length}` },
    });
  const { offset, length } = part._tag === "Part" ? part : { offset: 0, length: audio.length };
  return new Response(audio.slice(offset, offset + length), {
    status: part._tag === "Part" ? 206 : 200,
    headers: {
      "content-type": "audio/flac",
      "content-length": String(length),
      ...(part._tag === "Part" ? { "content-range": contentRange(part, audio.length) } : {}),
    },
  });
};
const summary = {
  title: "Long Tone",
  media: "sha256-abc",
  contentType: "audio/flac",
  bytes: audio.length,
};
// A key the stand-in's owner gave out, and what a request that carries it says.
const key = Redacted.make("mleko_fixture");
const withKey = "Bearer mleko_fixture";
type Seen = {
  path: string;
  range: string | undefined;
  authorization?: string | undefined;
  after?: string | null;
  /** All that was asked of the list, as it was written. */
  asked?: string;
  /** The file a track's audio was asked for by, if any. */
  media?: string | null;
};
const facets = {
  genres: [{ value: "Techno", tracks: 2 }],
  years: [{ value: "2001", tracks: 2 }],
  formats: [{ value: "flac", tracks: 1 }],
};
/** The whole file, as a read that breaks after its first mebibyte. */
const broken = () => {
  let sent = false;
  return new Response(
    new ReadableStream({
      // The first mebibyte is read before the read breaks.
      pull(controller) {
        if (controller.desiredSize === null) return;
        if (sent) return controller.error(new TypeError("network error"));
        sent = true;
        controller.enqueue(audio.slice(0, 1024 * 1024));
      },
    }),
    {
      status: 200,
      headers: { "content-type": "audio/flac", "content-length": String(audio.length) },
    },
  );
};
const server = (
  seen: Array<Seen>,
  // How many times the read breaks: the first read, then each ask for the rest, refused.
  refusals = 0,
  // How many requests are answered before the key is revoked.
  revokedAfter = Infinity,
  // Where the next page of the list starts, when the server holds more than it sent.
  cursor: string | null = null,
  // Whether the server orders, filters and counts its list, as one from before it could does not.
  arranges = false,
) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) => {
      const range = request.headers["range"];
      const authorization = request.headers["authorization"];
      seen.push({
        path: url.pathname,
        range,
        authorization,
        ...(url.searchParams.has("after") ? { after: url.searchParams.get("after") } : {}),
        ...(url.pathname === "/tracks" ? { asked: url.searchParams.toString() } : {}),
        ...(url.pathname.endsWith("/audio") ? { media: url.searchParams.get("media") } : {}),
      });
      const answer =
        // As the server's door does: nobody without a key it knows is told anything else.
        authorization !== withKey || seen.length > revokedAfter
          ? json({ mleko: { asks: "key" } }, 401)
          : url.pathname === "/"
            ? json({ mleko: { id: "srv-0123456789abcdef0123456789abcdef", name: "mleko spike" } })
            : url.pathname === "/tracks"
              ? json({
                  // The server matches a title whatever its case.
                  entries: summary.title
                    .toLowerCase()
                    .includes(url.searchParams.get("search") ?? "")
                    ? [{ id: "t-1", ...summary }]
                    : [],
                  cursor,
                  ...(arranges ? { total: 7 } : {}),
                })
              : url.pathname === "/facets" && arranges
                ? json(facets)
                : url.pathname === "/tracks/t-1"
                  ? json(summary)
                  : url.pathname === "/tracks/t-1/audio"
                    ? range === undefined && refusals > 0
                      ? broken()
                      : range !== undefined &&
                          seen.filter((ask) => ask.range === range).length < refusals
                        ? new Response("Busy", { status: 503 })
                        : partOf(range)
                    : // An OpenSubsonic client that tries this address gets nothing it can read.
                      new Response("Not found", { status: 404 });
      return Effect.succeed(HttpClientResponse.fromWeb(request, answer));
    }),
  );

it.effect("says there is more where the server's page ends on a place to go on from", () =>
  Effect.gen(function* () {
    const seen: Array<Seen> = [];
    const source = yield* mlekoSource("http://music.test", key).pipe(
      Effect.provide(server(seen, 0, Infinity, '["long tone","t-1"]')),
    );
    const { next } = yield* source.search("");
    expect(next).toEqual(Option.some('["long tone","t-1"]'));
    // The next page is asked for from where this one ended.
    yield* source.search("", Option.getOrThrow(next));
    expect(seen.at(-1)?.after).toBe('["long tone","t-1"]');
  }),
);

it.effect(
  "asks a server that arranges its list for an order and filters, and is told how many match",
  () =>
    Effect.gen(function* () {
      const seen: Array<Seen> = [];
      const source = yield* mlekoSource("http://music.test", key).pipe(
        Effect.provide(server(seen, 0, Infinity, null, true)),
      );
      expect([source.arranges, source.facets]).toEqual([true, facets]);
      const found = yield* source.search(" tone ", undefined, {
        order: { by: "year", descending: true },
        genre: "Techno",
        year: 2001,
        format: "flac",
      });
      expect(found.total).toEqual(Option.some(7));
      expect(seen.at(-1)?.asked).toBe(
        "search=tone&sort=year&order=desc&genre=Techno&year=2001&format=flac",
      );
      // Upward, and with nothing else asked for.
      yield* source.search("", undefined, { order: { by: "artist", descending: false } });
      expect(seen.at(-1)?.asked).toBe("search=&sort=artist&order=asc");
      yield* source.search("");
      expect(seen.at(-1)?.asked).toBe("search=");
    }),
);

it.effect(
  "asks a server from before it could order its list for no order, and says it cannot",
  () =>
    Effect.gen(function* () {
      const seen: Array<Seen> = [];
      const source = yield* mlekoSource("http://music.test", key).pipe(
        Effect.provide(server(seen)),
      );
      expect([source.arranges, source.facets]).toEqual([
        false,
        { genres: [], years: [], formats: [] },
      ]);
      // It would pass the order over and say nothing, so none is sent.
      yield* source.search("", undefined, { order: { by: "year", descending: true }, year: 2001 });
      expect(seen.at(-1)?.asked).toBe("search=");
    }),
);

it.effect("knows a track by its server and its id, and the recording by its file's hash", () =>
  Effect.gen(function* () {
    const source = yield* mlekoSource("http://music.test", key);
    const track = yield* source.track("t-1");
    expect(source.name).toBe("mleko spike");
    expect(trackKey(track.ref)).toBe("mleko:srv-0123456789abcdef0123456789abcdef#t-1");
    expect(track).toEqual({
      ref: { source: "mleko:srv-0123456789abcdef0123456789abcdef", id: "t-1" },
      title: "Long Tone",
      suffix: "flac",
      bytes: audio.length,
      same: { sha256: "abc" },
    });
    // What is typed is sent trimmed, and an empty search lists every track.
    const all = { tracks: [track], next: Option.none(), total: Option.none() };
    expect(yield* source.search(" tone ")).toEqual(all);
    expect(yield* source.search("")).toEqual(all);
    expect(yield* source.search("nothing")).toEqual({
      tracks: [],
      next: Option.none(),
      total: Option.none(),
    });
    expect((yield* Effect.flip(source.track("gone"))).reason).toBe("The library has no such track");
  }).pipe(Effect.provide(server([]))),
);

const theTrack = Effect.gen(function* () {
  const source = yield* mlekoSource("http://music.test", key);
  return yield* arriving(source, yield* source.track("t-1"));
});
const audioAsks = (seen: Array<Seen>) =>
  seen.filter((ask) => ask.path === "/tracks/t-1/audio").map((ask) => ask.range);
/** The file each ask for the track's audio named, or null where it named none. */
const filesAsked = (seen: Array<Seen>) =>
  seen.filter((ask) => ask.path === "/tracks/t-1/audio").map((ask) => ask.media);
const readAll = (take: Arriving) => Effect.map(Stream.runCollect(take.bytes), joined);

it.effect("reads a track as one request, as it comes, to its end", () =>
  Effect.gen(function* () {
    const seen: Array<Seen> = [];
    const take = yield* theTrack.pipe(Effect.provide(server(seen)));
    expect(take.name).toBe("Long Tone.flac");
    expect(take.total).toEqual(Option.some(audio.length));
    // Nothing is read until the deck reads it.
    expect(audioAsks(seen)).toEqual([undefined]);
    expect(yield* readAll(take)).toEqual(audio);
    expect(audioAsks(seen)).toEqual([undefined]);
  }),
);

// These wait out real pauses between tries, so they run on the real clock.
it.live("goes on from the last byte that came, where a read breaks", () =>
  Effect.gen(function* () {
    const seen: Array<Seen> = [];
    const take = yield* theTrack.pipe(Effect.provide(server(seen, 1)));
    expect(yield* readAll(take)).toEqual(audio);
    expect(audioAsks(seen)).toEqual([undefined, "bytes=1048576-"]);
  }),
);

// Asked by its file's hash, the server lets the browser keep the audio for good: the id
// alone can take another file once its track is removed
// (docs/adr/0032-listening-like-a-streaming-service.md).
it.live("asks for a track's audio by its file's hash, which the browser may keep", () =>
  Effect.gen(function* () {
    const seen: Array<Seen> = [];
    const take = yield* theTrack.pipe(Effect.provide(server(seen, 1)));
    expect(yield* readAll(take)).toEqual(audio);
    // The read that broke, and the one that went on from where it broke.
    expect(filesAsked(seen)).toEqual(["sha256-abc", "sha256-abc"]);
  }),
);

it.effect("asks for the audio of a track its server gave no hash for by its id alone", () => {
  const seen: Array<Seen> = [];
  return Effect.gen(function* () {
    const source = yield* mlekoSource("http://music.test", key);
    const track = yield* source.track("t-1");
    yield* source.audio({ ...track, same: {} });
    expect(filesAsked(seen)).toEqual([null]);
  }).pipe(Effect.provide(server(seen)));
});

it.live("asks again for the rest where it is refused, and gets it", () =>
  Effect.gen(function* () {
    const seen: Array<Seen> = [];
    const take = yield* theTrack.pipe(Effect.provide(server(seen, 2)));
    expect(yield* readAll(take)).toEqual(audio);
    expect(audioAsks(seen)).toEqual([undefined, "bytes=1048576-", "bytes=1048576-"]);
  }),
);

it.live("gives up on the rest refused three times, and says so", () =>
  Effect.gen(function* () {
    const seen: Array<Seen> = [];
    const take = yield* theTrack.pipe(Effect.provide(server(seen, 9)));
    const failure = yield* Effect.flip(readAll(take));
    expect(failure.reason).toBe("The library could not send the track");
    expect(audioAsks(seen)).toEqual([
      undefined,
      "bytes=1048576-",
      "bytes=1048576-",
      "bytes=1048576-",
    ]);
  }),
);

const tagged = {
  ...summary,
  artist: "The Tones",
  album: "First Light",
  genre: "Ambient",
  year: "2026",
  musicBrainz: "6b9a3f0c-1d2e-4f5a-8b7c-0123456789ab",
};
/** A server whose one track's file was tagged. */
const taggedServer = Layer.succeed(
  HttpClient.HttpClient,
  HttpClient.make((request, url) =>
    Effect.succeed(
      HttpClientResponse.fromWeb(
        request,
        url.pathname === "/" ? json({ mleko: { id: "spike", name: "mleko spike" } }) : json(tagged),
      ),
    ),
  ),
);

const hash = `sha256-${"ab".repeat(32)}`;
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 7, 7]);
/** A server whose one track's file had a picture, and said how long it ran. */
const picturedServer = (seen: Array<Seen>) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) => {
      const authorization = request.headers["authorization"];
      seen.push({ path: url.pathname, range: undefined, authorization });
      const answer =
        url.pathname === "/"
          ? json({ mleko: { id: "spike", name: "mleko" } })
          : url.pathname === `/pictures/${hash}` && authorization === withKey
            ? new Response(jpeg, { headers: { "content-type": "image/jpeg" } })
            : url.pathname === "/pictures/sha256-words"
              ? new Response("not a picture")
              : url.pathname === "/tracks/t-1"
                ? json({ ...summary, picture: hash, seconds: 215.25 })
                : new Response("Not found", { status: 404 });
      return Effect.succeed(HttpClientResponse.fromWeb(request, answer));
    }),
  );

it.effect("says how long a track runs, and fetches its picture by the hash the server gave", () => {
  const seen: Array<Seen> = [];
  return Effect.gen(function* () {
    const source = yield* mlekoSource("http://music.test", key);
    const track = yield* source.track("t-1");
    expect(track.seconds).toBe(215.25);
    expect(track.cover).toBe(hash);
    const picture = { type: "image/jpeg", bytes: jpeg };
    expect(yield* source.cover(track)).toEqual(Option.some(picture));
    expect(yield* source.thumb(hash)).toEqual(Option.some(picture));
    // The picture is asked for with the key, as everything is.
    expect(seen.filter((ask) => ask.path === `/pictures/${hash}`)).toEqual([
      { path: `/pictures/${hash}`, range: undefined, authorization: withKey },
      { path: `/pictures/${hash}`, range: undefined, authorization: withKey },
    ]);
    // One the server does not have, and an answer that is no picture, give none and fail nothing.
    expect(yield* source.thumb("sha256-none")).toEqual(Option.none());
    expect(yield* source.thumb("sha256-words")).toEqual(Option.none());
  }).pipe(Effect.provide(picturedServer(seen)));
});

it.effect("asks for no picture of a track that has none", () => {
  const seen: Array<Seen> = [];
  return Effect.gen(function* () {
    const source = yield* mlekoSource("http://music.test", key);
    const track = yield* source.track("t-1");
    expect(track.cover).toBeUndefined();
    expect(track.seconds).toBeUndefined();
    expect(yield* source.cover(track)).toEqual(Option.none());
    expect(seen.some((ask) => ask.path.startsWith("/pictures"))).toBe(false);
  }).pipe(Effect.provide(server(seen)));
});

it.effect("carries what a file's tags said, and both names that hold on any server", () =>
  Effect.gen(function* () {
    const source = yield* mlekoSource("http://music.test", key);
    expect(yield* source.track("t-1")).toEqual({
      ref: { source: "mleko:spike", id: "t-1" },
      title: "Long Tone",
      artist: "The Tones",
      album: "First Light",
      genre: "Ambient",
      year: 2026,
      suffix: "flac",
      bytes: audio.length,
      same: { sha256: "abc", musicBrainz: tagged.musicBrainz },
    });
  }).pipe(Effect.provide(taggedServer)),
);

it.effect("is found at an address where no OpenSubsonic server answers", () =>
  Effect.gen(function* () {
    const loaded: Array<Arriving> = [];
    const library = makeLibrary((take) => Effect.sync(() => void loaded.push(take)), server([]));
    const name = yield* library.connect({
      url: "music.test/",
      username: "",
      password: key,
    });
    // This server is from before it could order its list, and says so by having no facets.
    expect(name).toEqual({
      name: "mleko spike",
      arranges: false,
      facets: { genres: [], years: [], formats: [] },
      // Nor does it list its albums and artists.
      shelved: false,
    });
    expect(yield* library.search({ query: "long" })).toEqual({
      rows: [{ id: "t-1", title: "Long Tone", format: "flac" }],
      next: null,
      total: null,
    });
    yield* library.fetch({ id: "t-1" });
    expect(loaded.map((take) => [take.name, take.total])).toEqual([
      ["Long Tone.flac", Option.some(audio.length)],
    ]);
  }),
);

const refusal = (seen: Array<Seen>, sent: string) =>
  Effect.flip(mlekoSource("http://music.test", Redacted.make(sent))).pipe(
    Effect.provide(server(seen)),
  );

it.effect(
  "asks what the server is before it sends the key, and sends it with all that follows",
  () =>
    Effect.gen(function* () {
      const seen: Array<Seen> = [];
      const source = yield* mlekoSource("http://music.test", key).pipe(
        Effect.provide(server(seen)),
      );
      yield* source.search("");
      yield* arriving(source, yield* source.track("t-1"));
      expect(seen.map((ask) => [ask.path, ask.authorization])).toEqual([
        ["/", undefined],
        ["/", withKey],
        ["/facets", withKey],
        ["/albums", withKey],
        ["/tracks", withKey],
        ["/tracks/t-1", withKey],
        ["/tracks/t-1/audio", withKey],
      ]);
    }),
);

it.effect("says a key was refused, and that one is needed where none was typed", () =>
  Effect.gen(function* () {
    const seen: Array<Seen> = [];
    expect(yield* refusal(seen, "mleko_another")).toEqual(
      new SourceFailure({ reason: "The library did not accept that key" }),
    );
    expect(yield* refusal(seen, "")).toEqual(
      new SourceFailure({ reason: "This library asks for a key, where the password goes" }),
    );
    // Nothing was sent as a key that was not typed as one.
    expect(seen.map((ask) => ask.authorization)).toEqual([
      undefined,
      "Bearer mleko_another",
      undefined,
    ]);
  }),
);

/** Some other kind of server, which answers every path as a Mleko server never does. */
const elsewhere = (seen: Array<Seen>, answer: () => Response) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) => {
      seen.push({
        path: url.pathname,
        range: undefined,
        authorization: request.headers["authorization"],
      });
      return Effect.succeed(HttpClientResponse.fromWeb(request, answer()));
    }),
  );

it.effect("never sends what was typed to an address that does not say it is Mleko's", () =>
  Effect.gen(function* () {
    for (const answer of [
      () => new Response("Not found", { status: 404 }),
      () => new Response("Unauthorized", { status: 401 }),
      () => json({ status: "ok" }),
      () => json({ mleko: { asks: "password" } }, 401),
    ]) {
      const seen: Array<Seen> = [];
      const failure = yield* Effect.flip(
        mlekoSource("http://other.test", Redacted.make("a-password")),
      ).pipe(Effect.provide(elsewhere(seen, answer)));
      expect(failure).toEqual(new NotMleko());
      expect(seen).toEqual([{ path: "/", range: undefined, authorization: undefined }]);
    }
  }),
);

it.effect("says so when a key that worked is no longer accepted", () =>
  Effect.gen(function* () {
    // The two requests that connect are answered, and nothing after them.
    const source = yield* mlekoSource("http://music.test", key).pipe(
      Effect.provide(server([], 0, 2)),
    );
    const gone = new SourceFailure({ reason: "The library no longer accepts that key" });
    expect(yield* Effect.flip(source.search(""))).toEqual(gone);
    expect(yield* Effect.flip(source.track("t-1"))).toEqual(gone);
  }),
);

it.effect("tells a listener their key was refused, not that no server answered", () =>
  Effect.gen(function* () {
    const library = makeLibrary(() => Effect.void, server([]));
    const refused = (password: string) =>
      Effect.flip(
        library.connect({ url: "music.test", username: "", password: Redacted.make(password) }),
      );
    expect(yield* refused("mleko_another")).toEqual({
      reason: "The library did not accept that key",
    });
    expect(yield* refused("")).toEqual({
      reason: "This library asks for a key, where the password goes",
    });
  }),
);
