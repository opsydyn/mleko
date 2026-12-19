import { resolveObjectURL } from "node:buffer";

import { expect, it } from "@effect/vitest";
import { Effect, Layer, Option, Redacted, Stream } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

import type { TrackTags } from "@mleko/audio";

import { makeLibrary, serverAddress } from "./library";
import { joined, type Arriving } from "./music-source";

// A server that answers as Navidrome does, for one user, with one album of two songs.
const envelope = (body: object) => ({
  "subsonic-response": {
    status: "ok",
    version: "1.16.1",
    type: "navidrome",
    serverVersion: "0.65.0",
    openSubsonic: true,
    ...body,
  },
});
const refused = (code: number, message: string) => ({
  "subsonic-response": {
    status: "failed",
    version: "1.16.1",
    type: "navidrome",
    serverVersion: "0.65.0",
    openSubsonic: true,
    error: { code, message },
  },
});
const songs = [
  {
    id: "s1",
    isDir: false,
    title: "Tone 440",
    artist: "Fixture Artist",
    album: "Fixture Album",
    suffix: "flac",
    contentType: "audio/flac",
    genre: "Test",
    year: 2026,
    duration: 215,
    coverArt: "al-1",
  },
  { id: "s2", isDir: false, title: "Untitled" },
  // A song whose cover the server lists but cannot send.
  { id: "s3", isDir: false, title: "Lost Sleeve", suffix: "flac", coverArt: "al-gone" },
];
// Its albums, and its artists, indexed by letter as a server sends them.
const albums = [
  {
    id: "al-1",
    name: "Fixture Album",
    artist: "Fixture Artist",
    artistId: "ar-1",
    year: 2026,
    songCount: 2,
    duration: 430,
    coverArt: "al-1",
    created: "2026-01-01T00:00:00Z",
  },
  // An album the server names no artist and no year of.
  {
    id: "al-2",
    name: "Second Album",
    songCount: 1,
    duration: 100,
    created: "2026-01-02T00:00:00Z",
  },
];
const indexed = {
  index: [
    { name: "F", artist: [{ id: "ar-1", name: "Fixture Artist", albumCount: 1 }] },
    { name: "S", artist: [{ id: "ar-2", name: "Somebody" }] },
  ],
};
const asked = (url: URL, name: string, otherwise: number) =>
  Number(url.searchParams.get(name) ?? otherwise);
const shelved = (url: URL) =>
  url.pathname === "/rest/getAlbumList2"
    ? envelope({
        albumList2: {
          album: albums.slice(
            asked(url, "offset", 0),
            asked(url, "offset", 0) + asked(url, "size", 10),
          ),
        },
      })
    : url.pathname === "/rest/getArtists"
      ? envelope({ artists: indexed })
      : url.pathname === "/rest/getArtist" && url.searchParams.get("id") === "ar-1"
        ? envelope({ artist: { id: "ar-1", name: "Fixture Artist", album: [albums[0]] } })
        : url.pathname === "/rest/getAlbum" && url.searchParams.get("id") === "al-1"
          ? envelope({ album: { ...albums[0], song: [songs[0], songs[1]] } })
          : undefined;
const cover = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 9]);
const flac = new Uint8Array([0x66, 0x4c, 0x61, 0x43, 1, 2, 3]);
const json = (body: object) =>
  new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });

const songOf = (url: URL) =>
  songs.find((song) => song.id !== "s2" && song.id === url.searchParams.get("id"));

const server = (seen: Array<URL>, held: ReadonlyArray<object> = songs) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) => {
      seen.push(url);
      const shelf = shelved(url);
      const answer =
        url.searchParams.get("u") !== "admin"
          ? json(refused(40, "Wrong username or password"))
          : shelf !== undefined
            ? json(shelf)
            : url.pathname === "/rest/ping"
              ? json(envelope({}))
              : url.pathname === "/rest/search3"
                ? // As a server does: no more songs than were asked for.
                  json(
                    envelope({
                      searchResult3: {
                        album: albums
                          .filter((album) =>
                            album.name.toLowerCase().includes(url.searchParams.get("query") ?? ""),
                          )
                          .slice(asked(url, "albumOffset", 0), asked(url, "albumCount", 20)),
                        song: held.slice(
                          Number(url.searchParams.get("songOffset") ?? 0),
                          Number(url.searchParams.get("songOffset") ?? 0) +
                            Number(url.searchParams.get("songCount") ?? 20),
                        ),
                      },
                    }),
                  )
                : url.pathname === "/rest/getSong" && songOf(url) !== undefined
                  ? json(envelope({ song: songOf(url) }))
                  : url.pathname === "/rest/stream"
                    ? new Response(flac, { headers: { "content-type": "audio/flac" } })
                    : url.pathname === "/rest/getCoverArt" && url.searchParams.get("id") === "al-1"
                      ? new Response(cover, { headers: { "content-type": "image/jpeg" } })
                      : json(refused(70, "Not found"));
      return Effect.succeed(HttpClientResponse.fromWeb(request, answer));
    }),
  );

const library = (
  seen: Array<URL>,
  loaded: Array<Arriving>,
  tagged: Array<TrackTags | undefined> = [],
) =>
  makeLibrary(
    (take, tags) =>
      Effect.sync(() => {
        loaded.push(take);
        tagged.push(tags);
      }),
    server(seen),
  );

const login = (shelf: ReturnType<typeof library>, username: string) =>
  shelf.connect({ url: "127.0.0.1:4533/", username, password: Redacted.make("fixture-password") });

it("reads an address as typed, with a scheme and without a trailing slash", () => {
  expect(serverAddress(" 127.0.0.1:4533/ ")).toBe("http://127.0.0.1:4533");
  expect(serverAddress("https://music.example/navidrome//")).toBe(
    "https://music.example/navidrome",
  );
});

it.effect("connects with a salted token, never the password, and names the server", () =>
  Effect.gen(function* () {
    const seen: Array<URL> = [];
    const server = yield* login(library(seen, []), "admin");
    // An OpenSubsonic search takes no order and no filter.
    expect(server).toEqual({
      name: "navidrome 0.65.0",
      arranges: false,
      facets: { genres: [], years: [], formats: [] },
      // Its albums and artists are its own, by its own ids.
      shelved: true,
    });
    const [ping] = seen;
    expect(ping?.origin).toBe("http://127.0.0.1:4533");
    expect(ping?.searchParams.get("t")).toMatch(/^[0-9a-f]{32}$/);
    expect(ping?.searchParams.get("s")).toMatch(/^[0-9a-f]{16}$/);
    expect(ping?.searchParams.has("p")).toBe(false);
    expect(ping?.toString()).not.toContain("fixture-password");
  }),
);

it.effect("says plainly when the login is refused", () =>
  Effect.gen(function* () {
    const failure = yield* Effect.flip(login(library([], []), "nobody"));
    expect(failure).toEqual({ reason: "Wrong username or password" });
  }),
);

it.effect("asks to connect before it searches", () =>
  Effect.gen(function* () {
    const failure = yield* Effect.flip(library([], []).search({ query: "Tone" }));
    expect(failure).toEqual({ reason: "Connect to a library first" });
  }),
);

it.effect("lists the songs a search finds, with artist and album where they are known", () =>
  Effect.gen(function* () {
    const shelf = library([], []);
    yield* login(shelf, "admin");
    const found = yield* shelf.search({ query: " Tone " });
    expect(found).toEqual({
      rows: [
        {
          id: "s1",
          title: "Tone 440",
          artist: "Fixture Artist",
          album: "Fixture Album",
          genre: "Test",
          year: 2026,
          format: "flac",
          seconds: 215,
          cover: "al-1",
        },
        { id: "s2", title: "Untitled" },
        { id: "s3", title: "Lost Sleeve", format: "flac", cover: "al-gone" },
      ],
      next: null,
      // Such a server does not say how many matched.
      total: null,
    });
  }),
);

it.effect(
  "gives a cover one address to show it from, none where there is no picture, and lets it go with its page",
  () =>
    Effect.gen(function* () {
      const seen: Array<URL> = [];
      const shelf = library(seen, []);
      // Before any library is connected to there is nothing to ask.
      expect(yield* shelf.cover({ cover: "al-1" })).toEqual({ cover: "al-1", address: null });
      yield* login(shelf, "admin");
      yield* shelf.search({ query: "" });
      const first = yield* shelf.cover({ cover: "al-1" });
      const address = first.address ?? "";
      expect(address).toMatch(/^blob:/);
      const shown = resolveObjectURL(address);
      expect(shown?.type).toBe("image/jpeg");
      expect(new Uint8Array(yield* Effect.promise(() => shown!.arrayBuffer()))).toEqual(cover);
      // Asked for again, it is the same address, and the server is not asked again.
      expect(yield* shelf.cover({ cover: "al-1" })).toEqual(first);
      const asks = seen.filter((url) => url.pathname === "/rest/getCoverArt");
      expect(asks.map((url) => url.searchParams.get("id"))).toEqual(["al-1"]);
      // No larger than a list of tracks shows it.
      expect(asks[0]?.searchParams.get("size")).toBe("320");
      // A cover the server lists and cannot send has no address, and nothing fails.
      expect(yield* shelf.cover({ cover: "al-gone" })).toEqual({ cover: "al-gone", address: null });

      // A page that still has the cover keeps its address; one that has not lets it go.
      yield* shelf.search({ query: "" });
      expect(resolveObjectURL(address)).toBeDefined();
      yield* shelf.search({ query: "", from: "50" });
      expect(resolveObjectURL(address)).toBeUndefined();
      const again = yield* shelf.cover({ cover: "al-1" });
      expect(again.address).not.toBe(address);
      // And another library's covers are its own: connecting lets every address go.
      yield* login(shelf, "admin");
      expect(resolveObjectURL(again.address ?? "")).toBeUndefined();
    }),
);

const numbered = (count: number) =>
  Array.from({ length: count }, (_, at) => ({ id: `n${at}`, isDir: false, title: `Song ${at}` }));

it.effect("lists fifty songs a page, and a next page only where the server held another", () =>
  Effect.gen(function* () {
    const searching = (held: number) =>
      Effect.gen(function* () {
        const shelf = makeLibrary(() => Effect.void, server([], numbered(held)));
        yield* login(shelf, "admin");
        const { rows, next } = yield* shelf.search({ query: "" });
        return { listed: rows.length, next };
      });
    expect(yield* searching(49)).toEqual({ listed: 49, next: null });
    // Exactly a full page is all of it.
    expect(yield* searching(50)).toEqual({ listed: 50, next: null });
    expect(yield* searching(51)).toEqual({ listed: 50, next: "50" });
    expect(yield* searching(200)).toEqual({ listed: 50, next: "50" });
  }),
);

it.effect("goes on from where a page ended, to the last page", () =>
  Effect.gen(function* () {
    const shelf = makeLibrary(() => Effect.void, server([], numbered(120)));
    yield* login(shelf, "admin");
    const second = yield* shelf.search({ query: "", from: "50" });
    expect(second.rows.map((row) => row.id)).toEqual(
      numbered(120)
        .slice(50, 100)
        .map((s) => s.id),
    );
    expect(second.next).toBe("100");
    const third = yield* shelf.search({ query: "", from: "100" });
    expect(third.rows).toHaveLength(20);
    expect(third.next).toBeNull();
  }),
);

it.effect("hands a fetched song over named and typed, untranscoded", () =>
  Effect.gen(function* () {
    const seen: Array<URL> = [];
    const loaded: Array<Arriving> = [];
    const shelf = library(seen, loaded);
    yield* login(shelf, "admin");
    yield* shelf.fetch({ id: "s1" });
    expect(loaded).toHaveLength(1);
    const [take] = loaded;
    expect(take?.name).toBe("Fixture Artist - Tone 440.flac");
    expect(take?.contentType).toBe("audio/flac");
    // This server gives no ranges a page can read: the one request is read to its end.
    expect(take ? yield* Effect.map(Stream.runCollect(take.bytes), joined) : undefined).toEqual(
      flac,
    );
    // Nor did it say how long the file is.
    expect(take?.total).toEqual(Option.none());
    expect(seen.find((url) => url.pathname === "/rest/stream")).toBeDefined();
    const stream = seen.find((url) => url.pathname === "/rest/stream");
    expect(stream?.searchParams.get("format")).toBe("raw");
  }),
);

it.effect("loads nothing for a song the server does not have", () =>
  Effect.gen(function* () {
    const loaded: Array<Arriving> = [];
    const shelf = library([], loaded);
    yield* login(shelf, "admin");
    const failure = yield* Effect.flip(shelf.fetch({ id: "gone" }));
    expect(failure).toEqual({ reason: "The library has no such track" });
    expect(loaded).toEqual([]);
  }),
);

it.effect("forgets the last server when a new login is refused", () =>
  Effect.gen(function* () {
    const shelf = library([], []);
    yield* login(shelf, "admin");
    yield* Effect.flip(login(shelf, "nobody"));
    const failure = yield* Effect.flip(shelf.search({ query: "Tone" }));
    expect(failure).toEqual({ reason: "Connect to a library first" });
  }),
);

it.effect("hands the deck what the server says of the song, cover and all", () =>
  Effect.gen(function* () {
    const seen: Array<URL> = [];
    const tagged: Array<TrackTags | undefined> = [];
    const shelf = library(seen, [], tagged);
    yield* login(shelf, "admin");
    yield* shelf.fetch({ id: "s1" });
    expect(tagged).toEqual([
      {
        title: "Tone 440",
        artist: "Fixture Artist",
        album: "Fixture Album",
        genre: "Test",
        year: "2026",
        picture: { type: "image/jpeg", bytes: cover },
      },
    ]);
    // A cover no larger than the sleeve is drawn, and the song's details asked for once.
    const asked = seen.find((url) => url.pathname === "/rest/getCoverArt");
    expect(asked?.searchParams.get("size")).toBe("600");
    expect(seen.filter((url) => url.pathname === "/rest/getSong")).toHaveLength(1);
  }),
);

// A pick takes the track the table listed: a track heard again waits on no round trip
// before its audio (docs/adr/0032-listening-like-a-streaming-service.md).
it.effect("picks a listed song as it was listed, and asks only for one it did not list", () =>
  Effect.gen(function* () {
    const seen: Array<URL> = [];
    const tagged: Array<TrackTags | undefined> = [];
    const shelf = library(seen, [], tagged);
    const asked = () => seen.filter((url) => url.pathname === "/rest/getSong").length;
    yield* login(shelf, "admin");
    yield* shelf.search({ query: "tone" });
    yield* shelf.fetch({ id: "s1" });
    expect(asked()).toBe(0);
    expect(tagged.at(-1)).toMatchObject({ title: "Tone 440", artist: "Fixture Artist" });
    // An album opened lists its own songs: one it does not hold is asked for again.
    yield* shelf.album({ id: "al-1" });
    yield* shelf.fetch({ id: "s1" });
    expect(asked()).toBe(0);
    yield* shelf.fetch({ id: "s3" });
    expect(asked()).toBe(1);
    // A library connected again knows nothing of what the last one listed.
    yield* shelf.search({ query: "tone" });
    yield* login(shelf, "admin");
    yield* shelf.fetch({ id: "s1" });
    expect(asked()).toBe(2);
  }),
);

it.effect("loads a song without its cover when the cover cannot be fetched", () =>
  Effect.gen(function* () {
    const loaded: Array<Arriving> = [];
    const tagged: Array<TrackTags | undefined> = [];
    const shelf = library([], loaded, tagged);
    yield* login(shelf, "admin");
    yield* shelf.fetch({ id: "s3" });
    expect(loaded.map((take) => take.name)).toEqual(["Lost Sleeve.flac"]);
    expect(tagged).toEqual([{ title: "Lost Sleeve" }]);
  }),
);

const albumsAsked = (seen: Array<URL>) =>
  seen
    .filter((url) => url.pathname !== "/rest/ping")
    .map((url) => {
      const kept = new URLSearchParams(url.searchParams);
      for (const each of ["u", "t", "s", "v", "c", "f"]) kept.delete(each);
      return `${url.pathname}?${kept}`;
    });

it.effect("lists Navidrome's albums in the order asked, by its ids", () =>
  Effect.gen(function* () {
    const seen: Array<URL> = [];
    const shelf = library(seen, []);
    yield* login(shelf, "admin");
    seen.length = 0;
    expect(yield* shelf.albums({ query: "" })).toEqual({
      albums: [
        {
          id: "al-1",
          name: "Fixture Album",
          artist: "Fixture Artist",
          year: 2026,
          tracks: 2,
          seconds: 430,
          cover: "al-1",
        },
        // An album with no artist is by various artists, and one with no year says none.
        { id: "al-2", name: "Second Album", tracks: 1, seconds: 100 },
      ],
      next: null,
      // The server does not say how many albums it has.
      total: null,
    });
    yield* shelf.albums({ query: "", order: { by: "year", descending: false } });
    yield* shelf.albums({ query: "", order: { by: "artist", descending: false } });
    // One more than a page is asked for, which says whether another follows.
    expect(albumsAsked(seen)).toEqual([
      "/rest/getAlbumList2?type=alphabeticalByName&size=51&offset=0",
      "/rest/getAlbumList2?type=byYear&size=51&offset=0&fromYear=0&toYear=9999",
      "/rest/getAlbumList2?type=alphabeticalByArtist&size=51&offset=0",
    ]);
  }),
);

it.effect("finds Navidrome's albums by a search, and an artist's by their id", () =>
  Effect.gen(function* () {
    const seen: Array<URL> = [];
    const shelf = library(seen, []);
    yield* login(shelf, "admin");
    const found = yield* shelf.albums({ query: " second " });
    expect(found.albums.map((album) => album.id)).toEqual(["al-2"]);
    const theirs = yield* shelf.albums({ query: "", artist: "ar-1" });
    expect(theirs.albums.map((album) => album.id)).toEqual(["al-1"]);
    expect(albumsAsked(seen).slice(-2)).toEqual([
      "/rest/search3?query=second&artistCount=0&albumCount=51&albumOffset=0&songCount=0",
      "/rest/getArtist?id=ar-1",
    ]);
  }),
);

it.effect("lists Navidrome's artists by name, a page of them, and how many there are", () =>
  Effect.gen(function* () {
    const shelf = library([], []);
    yield* login(shelf, "admin");
    expect(yield* shelf.artists({ query: "" })).toEqual({
      // The server counts an artist's albums where it says, and never their tracks.
      artists: [
        { id: "ar-1", name: "Fixture Artist", albums: 1 },
        { id: "ar-2", name: "Somebody" },
      ],
      next: null,
      total: 2,
    });
    const sought = yield* shelf.artists({ query: "SOME" });
    expect(sought.artists.map((artist) => artist.id)).toEqual(["ar-2"]);
    expect(sought.total).toBe(1);
  }),
);

it.effect("opens a Navidrome album to all its songs, in its order", () =>
  Effect.gen(function* () {
    const shelf = library([], []);
    yield* login(shelf, "admin");
    const { rows } = yield* shelf.album({ id: "al-1" });
    expect(rows.map((row) => row.id)).toEqual(["s1", "s2"]);
    expect(rows[0]).toMatchObject({ title: "Tone 440", album: "Fixture Album", cover: "al-1" });
  }),
);
