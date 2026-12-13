import { expect, it } from "@effect/vitest";
import { Effect, Layer, Option, Redacted } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

// The server's own reading of a Range header, so this stand-in answers as the server does.
import { asked, contentRange } from "../../../infra/server/src/range.ts";
import { makeLibrary } from "./library";
import { arriving, trackKey, type Arriving } from "./music-source";
import { mlekoSource } from "./source-mleko";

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
const server = (
  seen: Array<{ path: string; range: string | undefined }>,
  // How many times the rest of the track is refused before it is sent.
  refusals = 0,
) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) => {
      const range = request.headers["range"];
      seen.push({ path: url.pathname, range });
      const answer =
        url.pathname === "/"
          ? json({ mleko: { id: "spike", name: "mleko spike" } })
          : url.pathname === "/tracks"
            ? json({
                // The server matches a title whatever its case.
                entries: summary.title.toLowerCase().includes(url.searchParams.get("search") ?? "")
                  ? [{ id: "t-1", ...summary }]
                  : [],
                cursor: null,
              })
            : url.pathname === "/tracks/t-1"
              ? json(summary)
              : url.pathname === "/tracks/t-1/audio"
                ? range !== "bytes=0-1572863" &&
                  seen.filter((ask) => ask.range === range).length <= refusals
                  ? new Response("Busy", { status: 503 })
                  : partOf(range)
                : // An OpenSubsonic client that tries this address gets nothing it can read.
                  new Response("Not found", { status: 404 });
      return Effect.succeed(HttpClientResponse.fromWeb(request, answer));
    }),
  );

it.effect("knows a track by its server and its id, and the recording by its file's hash", () =>
  Effect.gen(function* () {
    const source = yield* mlekoSource("http://music.test");
    const track = yield* source.track("t-1");
    expect(source.name).toBe("mleko spike");
    expect(trackKey(track.ref)).toBe("mleko:spike#t-1");
    expect(track).toEqual({
      ref: { source: "mleko:spike", id: "t-1" },
      title: "Long Tone",
      suffix: "flac",
      same: { sha256: "abc" },
    });
    // What is typed is sent trimmed, and an empty search lists every track.
    expect(yield* source.search(" tone ")).toEqual([track]);
    expect(yield* source.search("")).toEqual([track]);
    expect(yield* source.search("nothing")).toEqual([]);
    expect((yield* Effect.flip(source.track("gone"))).reason).toBe("The library has no such track");
  }).pipe(Effect.provide(server([]))),
);

const headOfTheTrack = Effect.gen(function* () {
  const source = yield* mlekoSource("http://music.test");
  return yield* arriving(source, yield* source.track("t-1"));
});

it.effect("gives a deck the head of a track first, and the rest only when asked", () =>
  Effect.gen(function* () {
    const seen: Array<{ path: string; range: string | undefined }> = [];
    const take = yield* headOfTheTrack.pipe(Effect.provide(server(seen)));
    expect(take.name).toBe("Long Tone.flac");
    expect(take.total).toBe(audio.length);
    expect(take.bytes).toEqual(audio.slice(0, 1536 * 1024));
    const asks = () =>
      seen.filter((ask) => ask.path === "/tracks/t-1/audio").map((ask) => ask.range);
    expect(asks()).toEqual(["bytes=0-1572863"]);
    const whole = yield* Option.getOrThrow(take.whole);
    expect(asks()).toEqual(["bytes=0-1572863", "bytes=1572864-"]);
    expect(whole).toEqual(audio);
  }),
);

const restAsks = (seen: Array<{ path: string; range: string | undefined }>) =>
  seen.filter((ask) => ask.range === "bytes=1572864-").length;

// These wait out real pauses between tries, so they run on the real clock.
it.live("asks again for a rest that did not come, and gets it", () =>
  Effect.gen(function* () {
    const seen: Array<{ path: string; range: string | undefined }> = [];
    const take = yield* headOfTheTrack.pipe(Effect.provide(server(seen, 1)));
    expect(yield* Option.getOrThrow(take.whole)).toEqual(audio);
    expect(restAsks(seen)).toBe(2);
  }),
);

it.live("gives up on a rest refused three times, and says so", () =>
  Effect.gen(function* () {
    const seen: Array<{ path: string; range: string | undefined }> = [];
    const take = yield* headOfTheTrack.pipe(Effect.provide(server(seen, 9)));
    const failure = yield* Effect.flip(Option.getOrThrow(take.whole));
    expect(failure.reason).toBe("The library could not send the track");
    expect(restAsks(seen)).toBe(3);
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

it.effect("carries what a file's tags said, and both names that hold on any server", () =>
  Effect.gen(function* () {
    const source = yield* mlekoSource("http://music.test");
    expect(yield* source.track("t-1")).toEqual({
      ref: { source: "mleko:spike", id: "t-1" },
      title: "Long Tone",
      artist: "The Tones",
      album: "First Light",
      genre: "Ambient",
      year: 2026,
      suffix: "flac",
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
      password: Redacted.make(""),
    });
    expect(name).toBe("mleko spike");
    expect(yield* library.search({ query: "long" })).toEqual([{ id: "t-1", title: "Long Tone" }]);
    yield* library.fetch({ id: "t-1" });
    expect(loaded.map((take) => [take.name, take.bytes.length, take.total])).toEqual([
      ["Long Tone.flac", 1536 * 1024, audio.length],
    ]);
  }),
);
