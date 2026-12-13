// The client against a real Navidrome serving the generated tones (navidrome/compose.yaml).
// These run only when OPENSUBSONIC_NAVIDROME_URL names that server, and are skipped, not
// passed, when it does not: `bun run test:navidrome` in this package starts it and runs them.
import { join } from "node:path";

import { NodeFileSystem } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Fiber, FileSystem, Layer, Option, Redacted, Stream } from "effect";
import { FetchHttpClient } from "effect/http";

import { ByteRange } from "./byte-range.ts";
import { connect } from "./client.ts";
import { Credentials, saltedToken } from "./credentials.ts";
import { unwrap } from "./envelope.ts";
import { songFile } from "./song-file.ts";

const url = process.env["OPENSUBSONIC_NAVIDROME_URL"];
// The account compose.yaml creates in the container. It exists nowhere else.
const username = "admin";
const fixturePassword = "fixture-password";
const password = Credentials.Password({ username, password: Redacted.make(fixturePassword) });

/** A fixture file as it is on disk, to compare with what the server sends. */
const fixture = (name: string) =>
  Effect.gen(function* () {
    const files = yield* FileSystem.FileSystem;
    // fixture.sh generates these files at test time, outside the module graph.
    const path = join(import.meta.dirname, "../navidrome/music/Fixture Artist/Fixture Album", name);
    return Uint8Array.from(yield* files.readFile(path));
  });

const toneFile = fixture("01 - Tone 440.flac");

const live = Layer.merge(FetchHttpClient.layer, NodeFileSystem.layer);

const client = (credentials: Credentials = password) =>
  connect({ url: url ?? "", clientName: "opensubsonic-effect-test", credentials });

const collect = (bytes: Stream.Stream<Uint8Array, unknown>) =>
  Effect.map(Stream.runCollect(bytes), (chunks) => Uint8Array.from(Buffer.concat(chunks)));

/** The fixture album, found the way a player would: from the artist list. */
const fixtureAlbum = Effect.gen(function* () {
  const { api } = yield* client();
  const { artists } = yield* Effect.flatMap(api.getArtists(undefined), unwrap);
  const artist = artists.index?.[0]?.artist?.[0];
  const found = yield* Effect.flatMap(api.getArtist({ params: { id: artist?.id ?? "" } }), unwrap);
  const album = found.artist.album?.[0];
  expect(album?.name).toBe("Fixture Album");
  return album;
});

/** The FLAC tone's id, found the way a player would: artist, then album, then track. */
const toneId = Effect.gen(function* () {
  const { api } = yield* client();
  const { artists } = yield* Effect.flatMap(api.getArtists(undefined), unwrap);
  const artist = artists.index?.[0]?.artist?.[0];
  expect(artist?.name).toBe("Fixture Artist");
  const found = yield* Effect.flatMap(api.getArtist({ params: { id: artist?.id ?? "" } }), unwrap);
  const album = found.artist.album?.[0];
  expect(album?.name).toBe("Fixture Album");
  const tracks = yield* Effect.flatMap(api.getAlbum({ params: { id: album?.id ?? "" } }), unwrap);
  expect(tracks.album.song?.map((song) => song.title)).toEqual(["Tone 440", "Tone 880"]);
  return tracks.album.song?.[0]?.id ?? "";
});

describe.skipIf(url === undefined)("against Navidrome 0.65.0", () => {
  it.effect("pings with a password", () =>
    Effect.gen(function* () {
      const { api } = yield* client();
      const pong = yield* Effect.flatMap(api.ping(undefined), unwrap);
      expect(pong).toMatchObject({ status: "ok", type: "navidrome", openSubsonic: true });
    }).pipe(Effect.provide(live)),
  );

  it.effect("pings with a salted token made by this package", () =>
    Effect.gen(function* () {
      const { api } = yield* client(yield* saltedToken(username, Redacted.make(fixturePassword)));
      const pong = yield* Effect.flatMap(api.ping(undefined), unwrap);
      expect(pong.status).toBe("ok");
    }).pipe(Effect.provide(live)),
  );

  it.effect("fails with code 40 on a wrong password", () =>
    Effect.gen(function* () {
      const { api } = yield* client(
        Credentials.Password({ username, password: Redacted.make("wrong") }),
      );
      const error = yield* Effect.flip(Effect.flatMap(api.ping(undefined), unwrap));
      expect(error).toMatchObject({ _tag: "ProtocolFailure", code: 40 });
    }).pipe(Effect.provide(live)),
  );

  it.effect("lists the extensions the server supports", () =>
    Effect.gen(function* () {
      const { api } = yield* client();
      const { openSubsonicExtensions } = yield* Effect.flatMap(
        api.getOpenSubsonicExtensions(undefined),
        unwrap,
      );
      expect(openSubsonicExtensions.map((extension) => extension.name)).toContain("formPost");
    }).pipe(Effect.provide(live)),
  );

  it.effect("streams a whole track, byte for byte", () =>
    Effect.gen(function* () {
      const tone = yield* toneFile;
      const { stream } = yield* client();
      const audio = yield* stream({ id: yield* toneId, format: "raw" });
      expect(audio.contentType).toBe("audio/flac");
      expect(audio.length).toEqual(Option.some(tone.length));
      expect(audio.range).toEqual(Option.none());
      expect(Option.isSome(audio.lastModified)).toBe(true);
      expect(yield* collect(audio.bytes)).toEqual(tone);
    }).pipe(Effect.provide(live)),
  );

  it.effect("streams a span, the tail and the rest of a track", () =>
    Effect.gen(function* () {
      const tone = yield* toneFile;
      const { stream } = yield* client();
      const id = yield* toneId;
      const total = Option.some(tone.length);

      const span = yield* stream(
        { id, format: "raw" },
        Option.some(ByteRange.Span({ first: 100, last: 199 })),
      );
      expect(span.range).toEqual(Option.some({ first: 100, last: 199, total }));
      expect(yield* collect(span.bytes)).toEqual(tone.subarray(100, 200));

      const tail = yield* stream(
        { id, format: "raw" },
        Option.some(ByteRange.Suffix({ length: 16 })),
      );
      expect(tail.range).toEqual(
        Option.some({ first: tone.length - 16, last: tone.length - 1, total }),
      );
      expect(yield* collect(tail.bytes)).toEqual(tone.subarray(-16));

      const rest = yield* stream(
        { id, format: "raw" },
        Option.some(ByteRange.From({ first: 80000 })),
      );
      expect(yield* collect(rest.bytes)).toEqual(tone.subarray(80000));
    }).pipe(Effect.provide(live)),
  );

  it.effect("fails with the file's length when a range starts past its end", () =>
    Effect.gen(function* () {
      const tone = yield* toneFile;
      const { stream } = yield* client();
      const error = yield* Effect.flip(
        stream(
          { id: yield* toneId, format: "raw" },
          Option.some(ByteRange.From({ first: tone.length })),
        ),
      );
      expect(error).toMatchObject({
        _tag: "RangeNotSatisfiable",
        length: Option.some(tone.length),
      });
    }).pipe(Effect.provide(live)),
  );

  it.effect("hands over a whole song as a file named and typed like a picked one", () =>
    Effect.gen(function* () {
      const tone = yield* toneFile;
      const file = yield* songFile(yield* client())(yield* toneId);
      expect(file.name).toBe("Fixture Artist - Tone 440.flac");
      expect(file.type).toBe("audio/flac");
      expect(new Uint8Array(yield* Effect.promise(() => file.arrayBuffer()))).toEqual(tone);
    }).pipe(Effect.provide(live)),
  );

  it.effect("fails with code 70 when asked for a song file that is not there", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(songFile(yield* client())("no-such-track"));
      expect(error).toMatchObject({ _tag: "ProtocolFailure", code: 70 });
    }).pipe(Effect.provide(live)),
  );

  it.effect("fails with code 70 when asked to stream a track that is not there", () =>
    Effect.gen(function* () {
      const { stream } = yield* client();
      const error = yield* Effect.flip(stream({ id: "no-such-track" }));
      expect(error).toMatchObject({ _tag: "ProtocolFailure", code: 70 });
    }).pipe(Effect.provide(live)),
  );

  it.effect("stops reading when the stream is cut short or interrupted", () =>
    Effect.gen(function* () {
      const tone = yield* toneFile;
      const { stream } = yield* client();
      const id = yield* toneId;
      const first = yield* stream({ id, format: "raw" });
      const head = yield* collect(Stream.take(first.bytes, 1));
      expect(head).toEqual(tone.subarray(0, head.length));
      expect(head.length).toBeGreaterThan(0);

      const second = yield* stream({ id, format: "raw" });
      const reading = yield* Effect.forkChild(
        Stream.runDrain(Stream.tap(second.bytes, () => Effect.never)),
      );
      const exit = yield* Fiber.interrupt(reading).pipe(Effect.andThen(Fiber.await(reading)));
      expect(exit._tag).toBe("Failure");
      // The server still answers afterwards.
      const pong = yield* Effect.flatMap((yield* client()).api.ping(undefined), unwrap);
      expect(pong.status).toBe("ok");
    }).pipe(Effect.provide(live)),
  );
  it.effect("fetches an album's cover by the id the album carries", () =>
    Effect.gen(function* () {
      const { coverArt } = yield* client();
      const album = yield* fixtureAlbum;
      const id = album?.coverArt ?? "";
      expect(id).not.toBe("");
      const original = yield* fixture("cover.jpg");
      const full = yield* coverArt({ id });
      expect(full.contentType).toBe("image/jpeg");
      // Unlike a stream, a cover carries an ETag, so a cache can check it is unchanged.
      expect(Option.isSome(full.etag)).toBe(true);
      expect(yield* collect(full.bytes)).toEqual(original);
    }).pipe(Effect.provide(live)),
  );

  it.effect("fails with code 70 when asked for a cover that is not there", () =>
    Effect.gen(function* () {
      const { coverArt } = yield* client();
      const error = yield* Effect.flip(coverArt({ id: "no-such-cover" }));
      expect(error).toMatchObject({ _tag: "ProtocolFailure", code: 70 });
    }).pipe(Effect.provide(live)),
  );

  it.effect("fetches a cover scaled down to the size asked for", () =>
    Effect.gen(function* () {
      const { coverArt } = yield* client();
      const album = yield* fixtureAlbum;
      const scaled = yield* coverArt({ id: album?.coverArt ?? "", size: 100 });
      const bytes = yield* collect(scaled.bytes);
      expect(scaled.contentType).toMatch(/^image\//);
      expect(bytes.length).toBeGreaterThan(0);
      expect(bytes.length).toBeLessThan((yield* fixture("cover.jpg")).length);
    }).pipe(Effect.provide(live)),
  );

  it.effect("finds the tracks, the album and the artist by name", () =>
    Effect.gen(function* () {
      const { api } = yield* client();
      const search = (query: string) =>
        api.search3({ params: { query } }).pipe(
          Effect.flatMap(unwrap),
          Effect.map(({ searchResult3 }) => ({
            artists: searchResult3.artist?.map((artist) => artist.name) ?? [],
            albums: searchResult3.album?.map((album) => album.name) ?? [],
            songs: searchResult3.song?.map((song) => song.title) ?? [],
          })),
        );
      expect((yield* search("Tone")).songs.toSorted()).toEqual(["Tone 440", "Tone 880"]);
      const fixtureHits = yield* search("Fixture");
      expect(fixtureHits.artists).toEqual(["Fixture Artist"]);
      expect(fixtureHits.albums).toEqual(["Fixture Album"]);
      expect(yield* search("nothing-called-this")).toEqual({ artists: [], albums: [], songs: [] });
    }).pipe(Effect.provide(live)),
  );

  it.effect("pages through search results", () =>
    Effect.gen(function* () {
      const { api } = yield* client();
      const page = (songOffset: number) =>
        api.search3({ params: { query: "Tone", songCount: 1, songOffset } }).pipe(
          Effect.flatMap(unwrap),
          Effect.map(({ searchResult3 }) => searchResult3.song?.map((song) => song.title) ?? []),
        );
      const first = yield* page(0);
      const second = yield* page(1);
      expect(first).toHaveLength(1);
      expect(second).toHaveLength(1);
      expect([...first, ...second].toSorted()).toEqual(["Tone 440", "Tone 880"]);
      expect(yield* page(2)).toEqual([]);
    }).pipe(Effect.provide(live)),
  );
});
