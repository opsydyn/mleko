import { expect, it } from "@effect/vitest";
import { Effect, Layer, Option, Redacted, Schema } from "effect";
import { FetchHttpClient, HttpClient, UrlParams } from "effect/http";
import fc from "fast-check";

import artists from "../test/fixtures/getArtists.json" with { type: "json" };
import notFound from "../test/fixtures/not-found.json" with { type: "json" };
import wrongCredentials from "../test/fixtures/wrong-credentials.json" with { type: "json" };
import { ByteRange, parseContentRange, parseUnsatisfiedLength, rangeHeader } from "./byte-range.ts";
import { authenticated, connect } from "./client.ts";
import { authParams, Credentials } from "./credentials.ts";
import { unwrap } from "./envelope.ts";
import { GetArtistsResponse, GetSongResponse, SubsonicResponse } from "./generated/httpclient.ts";

const secret = "correct horse";
const password = Credentials.Password({ username: "ada", password: Redacted.make(secret) });

it("sends an API key alone, as the protocol requires", () => {
  const params = authParams(Credentials.ApiKey({ apiKey: Redacted.make("k") }));
  expect(Object.keys(params)).toEqual(["apiKey"]);
});

it("sends a token with its salt and the username", () => {
  const params = authParams(
    Credentials.Token({ username: "ada", token: Redacted.make("t"), salt: Redacted.make("s") }),
  );
  expect(Object.keys(params)).toEqual(["u", "t", "s"]);
});

it("sends a password hex-encoded behind the enc: prefix", () => {
  const params = authParams(
    Credentials.Password({ username: "ada", password: Redacted.make("sésame") }),
  );
  expect("p" in params && Redacted.value(params.p)).toBe("enc:73c3a973616d65");
});

it("keeps every secret out of what a request prints", () => {
  const params = UrlParams.fromInput({ ...authParams(password), f: "json" });
  expect(JSON.stringify(params)).not.toContain("636f7272656374");
  expect(String(params)).not.toContain("636f7272656374");
});

// Nothing listens on port 1, so the request fails and the error describes it.
it.effect("keeps the password out of a failed request's error", () =>
  Effect.gen(function* () {
    const client = yield* connect({
      url: "http://127.0.0.1:1",
      clientName: "test",
      credentials: password,
    });
    const error = yield* Effect.flip(client.api.ping(undefined));
    const printed = `${String(error)} ${JSON.stringify(error)} ${error.message}`;
    expect(printed).toContain("127.0.0.1:1");
    expect(printed).not.toContain(secret);
    expect(printed).not.toContain("636f7272656374");
  }).pipe(Effect.provide(FetchHttpClient.layer)),
);

it.effect("addresses the server and asks for JSON on every request", () =>
  Effect.gen(function* () {
    const seen: Array<string> = [];
    const http = HttpClient.make((request, url) => {
      seen.push(url.toString());
      return Effect.die("stop here");
    });
    const client = authenticated({
      url: "https://music.example/base",
      clientName: "test",
      credentials: Credentials.ApiKey({ apiKey: Redacted.make("k") }),
    })(http);
    yield* Effect.exit(client.get("/rest/ping"));
    expect(seen).toEqual(["https://music.example/base/rest/ping?apiKey=k&v=1.16.1&c=test&f=json"]);
  }).pipe(Effect.provide(Layer.empty)),
);

// The three fixtures are Navidrome 0.65.0's own answers, as captured.
it.effect("unwraps a real success to its body", () =>
  Effect.gen(function* () {
    const decoded: GetArtistsResponse =
      yield* Schema.decodeUnknownEffect(GetArtistsResponse)(artists);
    const body = yield* unwrap(decoded);
    expect(body.artists.index?.[0]?.artist?.[0]?.name).toBe("Fixture Artist");
  }),
);

it.effect("turns a real refusal, sent with status 200, into a failure with its code", () =>
  Effect.gen(function* () {
    const wrong = yield* Effect.flip(
      Effect.flatMap(Schema.decodeUnknownEffect(SubsonicResponse)(wrongCredentials), unwrap),
    );
    expect(wrong).toMatchObject({ _tag: "ProtocolFailure", code: 40 });
    const missing = yield* Effect.flip(
      Effect.flatMap(Schema.decodeUnknownEffect(GetSongResponse)(notFound), unwrap),
    );
    expect(missing).toMatchObject({ _tag: "ProtocolFailure", code: 70, message: "Song not found" });
  }),
);

it.effect("refuses JSON that has no subsonic-response in it", () =>
  Effect.gen(function* () {
    const error = yield* Effect.flip(unwrap({}));
    expect(error._tag).toBe("MissingEnvelope");
  }),
);

it("writes each kind of range as a Range header", () => {
  expect(rangeHeader(ByteRange.From({ first: 100 }))).toBe("bytes=100-");
  expect(rangeHeader(ByteRange.Span({ first: 100, last: 199 }))).toBe("bytes=100-199");
  expect(rangeHeader(ByteRange.Suffix({ length: 16 }))).toBe("bytes=-16");
});

it("reads back the range a server says it sent", () => {
  fc.assert(
    fc.property(
      fc.nat(),
      fc.nat(),
      fc.option(fc.nat(), { nil: undefined }),
      (first, extra, total) => {
        const last = first + extra;
        expect(parseContentRange(`bytes ${first}-${last}/${total ?? "*"}`)).toEqual(
          Option.some({ first, last, total: Option.fromUndefinedOr(total) }),
        );
      },
    ),
  );
});

it("reads a Content-Range in any other form as none", () => {
  for (const header of [
    "",
    "bytes */85812",
    "bytes 1-2",
    "items 1-2/3",
    "bytes 1-2/3 ",
    "bytes -1-2/3",
  ])
    expect(parseContentRange(header)).toEqual(Option.none());
});

it("reads a file's length from a 416", () => {
  expect(parseUnsatisfiedLength("bytes */85812")).toEqual(Option.some(85812));
  expect(parseUnsatisfiedLength("bytes 0-1/85812")).toEqual(Option.none());
});
