import { DatabaseSync, type SQLInputValue } from "node:sqlite";

import * as Cloudflare from "@alchemy.run/cloudflare";
import type * as runtime from "@cloudflare/workers-types";
import { expect, it } from "@effect/vitest";
import { RuntimeContext } from "alchemy/RuntimeContext";
import { Effect, Layer } from "effect";

import { albumPlaceOf } from "./albums.ts";
import {
  byTitle,
  keysOf,
  MemoryTrackStore,
  TrackId,
  TrackStore,
  trackSorts,
  type Asking,
  type TrackRow,
} from "./library.ts";
import { trackStoreOver } from "./track-store-d1.ts";

// The list of tracks is kept two ways: in memory for the model's stories, and in D1 on
// the server. Every check here is run against both, so that neither can come to order,
// match or page differently from the other. D1 is SQLite, so the server's store runs
// here over a real SQLite database, made by the same migration files the server applies.

// Every migration file's text by its path, read by the test runner as the tests are built.
const migrations = (
  import.meta as unknown as {
    glob: (pattern: string, options: object) => Record<string, string>;
  }
).glob("../migrations/*.sql", { query: "?raw", import: "default", eager: true });

/** A fresh database with every migration applied, behind the part of D1 the store uses. */
const sqlite = (): runtime.D1Database => {
  const database = new DatabaseSync(":memory:");
  for (const file of Object.keys(migrations).toSorted()) database.exec(migrations[file]!);
  const statement = (query: string, values: ReadonlyArray<SQLInputValue>) => ({
    bind: (...bound: ReadonlyArray<SQLInputValue>) => statement(query, bound),
    all: () => Promise.resolve({ results: database.prepare(query).all(...values) }),
    run: () => Promise.resolve({ results: [], meta: database.prepare(query).run(...values) }),
  });
  return {
    prepare: (query: string) => statement(query, []),
    // As D1 does: every statement, or none of them.
    batch: (statements: ReadonlyArray<ReturnType<typeof statement>>) => {
      database.exec("BEGIN");
      return statements
        .reduce(
          (done, each) => done.then(async (results) => [...results, await each.run()]),
          Promise.resolve<ReadonlyArray<unknown>>([]),
        )
        .then(
          (results) => {
            database.exec("COMMIT");
            return results;
          },
          (error: unknown) => {
            database.exec("ROLLBACK");
            return Promise.reject(error);
          },
        );
    },
  } as unknown as runtime.D1Database;
};

/** The server's store, over a database of this test's own. */
const overSqlite = Layer.sync(TrackStore, () => {
  const raw = Effect.succeed(sqlite());
  return trackStoreOver({
    raw,
    prepare: (query) => new Cloudflare.D1.PreparedStatement(query, [], raw),
    exec: (query) => Effect.flatMap(raw, (database) => Effect.promise(() => database.exec(query))),
    batch: <T>(statements: ReadonlyArray<Cloudflare.D1.PreparedStatement>) =>
      Effect.flatMap(raw, (database) =>
        Effect.promise(() => database.batch<T>(statements.map((each) => each._build(database)))),
      ),
  });
});

// The stores ask for the runtime they run in, and use nothing of it.
const runtimeContext = Layer.succeed(RuntimeContext, {} as RuntimeContext["Service"]);

const row = (id: string, title: string, more: Partial<TrackRow> = {}): TrackRow => ({
  id: TrackId.make(id),
  title,
  media: `sha256-${id}`,
  contentType: "audio/flac",
  bytes: 1024,
  ...more,
});
const ids = (found: { readonly entries: ReadonlyArray<TrackRow> }) =>
  found.entries.map((entry) => entry.id);

const stores = [
  ["in memory", MemoryTrackStore],
  ["in D1", overSqlite],
] as const;

for (const [where, layer] of stores) {
  const check = (name: string, body: Effect.Effect<void, never, TrackStore | RuntimeContext>) =>
    it.effect(`${where}: ${name}`, () =>
      body.pipe(Effect.provide(layer), Effect.provide(runtimeContext)),
    );

  check(
    "takes rows out by id, passes over an id it has not, and leaves the rest",
    Effect.gen(function* () {
      const store = yield* TrackStore;
      yield* store.record([row("t-1", "Alpha"), row("t-2", "Beta"), row("t-3", "Gamma")]);
      yield* store.remove([]);
      yield* store.remove([TrackId.make("t-2"), TrackId.make("t-9")]);
      expect(ids(yield* store.find({ text: "" }, byTitle, { take: 10 }))).toEqual(["t-1", "t-3"]);
      // A wildcard is an id like any other, and takes out nothing but itself.
      yield* store.remove([TrackId.make("%"), TrackId.make("t-_")]);
      expect(ids(yield* store.find({ text: "" }, byTitle, { take: 10 }))).toEqual(["t-1", "t-3"]);
      // Its id may be recorded again.
      yield* store.record([row("t-2", "Beta Again")]);
      expect(ids(yield* store.find({ text: "beta" }, byTitle, { take: 10 }))).toEqual(["t-2"]);
    }),
  );

  check(
    "keeps a track's picture and length, and counts the tracks that have a picture",
    Effect.gen(function* () {
      const store = yield* TrackStore;
      const pictured = row("t-1", "One", { picture: "sha256-pp", seconds: 215.25 });
      yield* store.record([
        pictured,
        row("t-2", "Two", { picture: "sha256-pp" }),
        row("t-3", "Three", { picture: "sha256-qq", seconds: 0.5 }),
        row("t-4", "Four"),
      ]);
      const found = yield* store.find({ text: "" }, byTitle, { take: 50 });
      expect(found.entries).toContainEqual(pictured);
      // A track with neither says neither, and not that they are nothing.
      expect(found.entries).toContainEqual(row("t-4", "Four"));
      expect(yield* store.showing("sha256-pp")).toBe(2);
      expect(yield* store.showing("sha256-qq")).toBe(1);
      expect(yield* store.showing("sha256-PP")).toBe(0);
      expect(yield* store.showing("sha256-%")).toBe(0);
      expect(yield* store.showing("")).toBe(0);
      yield* store.remove([TrackId.make("t-1")]);
      expect(yield* store.showing("sha256-pp")).toBe(1);
      // Recorded again with no picture, a track no longer counts for the one it had.
      yield* store.record([row("t-2", "Two")]);
      expect(yield* store.showing("sha256-pp")).toBe(0);
    }),
  );

  check(
    "keeps who a track's album is by and where it comes on it, and drops them when they go",
    Effect.gen(function* () {
      const store = yield* TrackStore;
      const placed = row("t-1", "One", {
        albumArtist: "Various Artists",
        trackNumber: 3,
        discNumber: 2,
      });
      yield* store.record([placed, row("t-2", "Two", { trackNumber: 1 }), row("t-3", "Three")]);
      const found = yield* store.find({ text: "" }, byTitle, { take: 50 });
      expect(found.entries).toContainEqual(placed);
      expect(found.entries).toContainEqual(row("t-2", "Two", { trackNumber: 1 }));
      expect(found.entries).toContainEqual(row("t-3", "Three"));
      yield* store.record([row("t-1", "One")]);
      const after = yield* store.find({ text: "one" }, byTitle, { take: 50 });
      expect(after.entries).toEqual([row("t-1", "One")]);
    }),
  );

  check(
    "counts the tracks that have a file, exactly as its name is written",
    Effect.gen(function* () {
      const store = yield* TrackStore;
      yield* store.record([
        row("t-1", "One", { media: "sha256-aa" }),
        row("t-2", "Two", { media: "sha256-aa" }),
        row("t-3", "Three", { media: "sha256-bb" }),
      ]);
      expect(yield* store.holding("sha256-aa")).toBe(2);
      expect(yield* store.holding("sha256-bb")).toBe(1);
      expect(yield* store.holding("sha256-AA")).toBe(0);
      expect(yield* store.holding("sha256-%")).toBe(0);
      expect(yield* store.holding("")).toBe(0);
      yield* store.remove([TrackId.make("t-1")]);
      expect(yield* store.holding("sha256-aa")).toBe(1);
      // Recorded again with another file, a track no longer counts for its first.
      yield* store.record([row("t-2", "Two", { media: "sha256-bb" })]);
      expect(yield* store.holding("sha256-aa")).toBe(0);
      expect(yield* store.holding("sha256-bb")).toBe(2);
    }),
  );

  check(
    "lists tracks by title whatever its case, and by id where titles are the same",
    Effect.gen(function* () {
      const store = yield* TrackStore;
      yield* store.record([
        row("t-3", "tone"),
        row("t-1", "Tone"),
        row("t-2", "another"),
        row("t-4", " Zebra "),
        row("t-5", "Ábaco"),
      ]);
      const found = yield* store.find({ text: "" }, byTitle, { take: 50 });
      expect(ids(found)).toEqual(["t-2", "t-1", "t-3", "t-4", "t-5"]);
      expect(found.cursor).toBeNull();
    }),
  );

  check(
    "gives back every field it was given, and leaves out those it was not",
    Effect.gen(function* () {
      const store = yield* TrackStore;
      const tagged = row("t-1", "Tone", {
        artist: "The Tones",
        album: "First Light",
        genre: "Ambient",
        year: "2026",
        musicBrainz: "6b9a3f0c-1d2e-4f5a-8b7c-0123456789ab",
      });
      const bare = row("t-2", "Zero");
      yield* store.record([tagged, bare]);
      expect((yield* store.find({ text: "" }, byTitle, { take: 50 })).entries).toEqual([
        tagged,
        bare,
      ]);
    }),
  );

  check(
    "finds a text in a title, an artist or an album, and never across two of them",
    Effect.gen(function* () {
      const store = yield* TrackStore;
      yield* store.record([
        row("t-1", "Morning Milk", { artist: "The Dairy", album: "Pasteur" }),
        row("t-2", "Żółta Łódź", { album: "Café Sessions", genre: "Dairy" }),
        row("t-3", "Silence"),
      ]);
      const finds = (text: string) =>
        Effect.map(store.find({ text: text }, byTitle, { take: 50 }), ids);
      expect(yield* finds(" DAIRY ")).toEqual(["t-1"]);
      expect(yield* finds("pasteur")).toEqual(["t-1"]);
      expect(yield* finds("łódź")).toEqual(["t-2"]);
      expect(yield* finds("café")).toEqual(["t-2"]);
      expect(yield* finds("i")).toEqual(["t-1", "t-3", "t-2"]);
      expect(yield* finds("milk the")).toEqual([]);
      expect(yield* finds("nothing")).toEqual([]);
    }),
  );

  check(
    "takes a text's own wildcards as plain characters",
    Effect.gen(function* () {
      const store = yield* TrackStore;
      yield* store.record([
        row("t-1", "100% tone"),
        row("t-2", "a_b"),
        row("t-3", "axb 1000 tone"),
      ]);
      const finds = (text: string) =>
        Effect.map(store.find({ text: text }, byTitle, { take: 50 }), ids);
      expect(yield* finds("%")).toEqual(["t-1"]);
      expect(yield* finds("0% t")).toEqual(["t-1"]);
      expect(yield* finds("_")).toEqual(["t-2"]);
      expect(yield* finds("\\")).toEqual([]);
    }),
  );

  check(
    "gives a page at a time, each from where the last ended, and no cursor after the last",
    Effect.gen(function* () {
      const store = yield* TrackStore;
      yield* store.record(["e", "c", "a", "d", "b"].map((name) => row(`t-${name}`, name)));
      const first = yield* store.find({ text: "" }, byTitle, { take: 2 });
      expect(ids(first)).toEqual(["t-a", "t-b"]);
      const second = yield* store.find({ text: "" }, byTitle, {
        take: 2,
        after: first.cursor ?? undefined,
      });
      expect(ids(second)).toEqual(["t-c", "t-d"]);
      const third = yield* store.find({ text: "" }, byTitle, {
        take: 2,
        after: second.cursor ?? undefined,
      });
      expect(ids(third)).toEqual(["t-e"]);
      expect(third.cursor).toBeNull();
      // A page that ends exactly at the last row says there is no more.
      expect((yield* store.find({ text: "" }, byTitle, { take: 5 })).cursor).toBeNull();
      // A cursor that cannot be read starts from the beginning.
      expect(ids(yield* store.find({ text: "" }, byTitle, { take: 1, after: "nonsense" }))).toEqual(
        ["t-a"],
      );
    }),
  );

  check(
    "pages through tracks of one title by id, and on to a later title with an earlier id",
    Effect.gen(function* () {
      const store = yield* TrackStore;
      yield* store.record([row("t-3", "Tone"), row("t-2", "Tone"), row("t-1", "Zebra")]);
      const first = yield* store.find({ text: "" }, byTitle, { take: 1 });
      const second = yield* store.find({ text: "" }, byTitle, {
        take: 1,
        after: first.cursor ?? undefined,
      });
      const third = yield* store.find({ text: "" }, byTitle, {
        take: 1,
        after: second.cursor ?? undefined,
      });
      expect([first, second, third].flatMap(ids)).toEqual(["t-2", "t-3", "t-1"]);
      expect(third.cursor).toBeNull();
    }),
  );

  check(
    "keeps one row for a track recorded again, as it was last recorded",
    Effect.gen(function* () {
      const store = yield* TrackStore;
      yield* store.record([row("t-1", "Tone", { artist: "The Tones" })]);
      yield* store.record([]);
      yield* store.record([row("t-1", "Renamed")]);
      expect((yield* store.find({ text: "" }, byTitle, { take: 50 })).entries).toEqual([
        row("t-1", "Renamed"),
      ]);
      expect(ids(yield* store.find({ text: "tones" }, byTitle, { take: 50 }))).toEqual([]);
    }),
  );

  // Four tracks that differ in every column, and one that says nothing in any but its title.
  const bravo = row("t-a", "Bravo", {
    artist: "Zed",
    album: "One",
    genre: "Techno",
    year: "2001",
    seconds: 300,
  });
  const alpha = row("t-b", "alpha", {
    artist: "abe",
    album: "Two",
    genre: "ambient",
    year: "1998-05-01",
    contentType: "audio/mpeg",
    seconds: 61.5,
  });
  const charlie = row("t-c", "Charlie", { contentType: "application/octet-stream" });
  const delta = row("t-d", "Delta", {
    artist: "Abe",
    album: "One",
    genre: "techno",
    year: "2001",
    seconds: 300,
  });
  const four = [bravo, alpha, charlie, delta];

  check(
    "orders by any column either way, a track that says nothing there last, and level ones by title",
    Effect.gen(function* () {
      const store = yield* TrackStore;
      yield* store.record(four);
      const upward = {
        title: ["t-b", "t-a", "t-c", "t-d"],
        artist: ["t-b", "t-d", "t-a", "t-c"],
        album: ["t-a", "t-d", "t-b", "t-c"],
        genre: ["t-b", "t-a", "t-d", "t-c"],
        year: ["t-b", "t-a", "t-d", "t-c"],
        format: ["t-a", "t-d", "t-b", "t-c"],
        length: ["t-b", "t-a", "t-d", "t-c"],
      };
      const downward = {
        title: ["t-d", "t-c", "t-a", "t-b"],
        artist: ["t-a", "t-b", "t-d", "t-c"],
        album: ["t-b", "t-a", "t-d", "t-c"],
        genre: ["t-a", "t-d", "t-b", "t-c"],
        year: ["t-a", "t-d", "t-b", "t-c"],
        format: ["t-b", "t-a", "t-d", "t-c"],
        length: ["t-a", "t-d", "t-b", "t-c"],
      };
      for (const sort of trackSorts) {
        const by = (descending: boolean) =>
          Effect.map(store.find({ text: "" }, { sort, descending }, { take: 50 }), ids);
        expect(yield* by(false), `${sort} upward`).toEqual(upward[sort]);
        expect(yield* by(true), `${sort} downward`).toEqual(downward[sort]);
      }
    }),
  );

  check(
    "pages through any order, across level rows and on into those that say nothing",
    Effect.gen(function* () {
      const store = yield* TrackStore;
      yield* store.record([...four, row("t-e", "Echo", { contentType: "text/plain" })]);
      for (const sort of trackSorts)
        for (const descending of [false, true]) {
          const whole = ids(yield* store.find({ text: "" }, { sort, descending }, { take: 50 }));
          for (const take of [1, 2, 3]) {
            const paged: Array<string> = [];
            let after: string | undefined;
            for (let pages = 0; pages < 6; pages += 1) {
              const page = yield* store.find({ text: "" }, { sort, descending }, { take, after });
              paged.push(...ids(page));
              if (page.cursor === null) break;
              after = page.cursor;
            }
            expect(paged, `${sort} ${descending} by ${take}`).toEqual(whole);
          }
        }
    }),
  );

  check(
    "starts from the beginning on a cursor made under another order",
    Effect.gen(function* () {
      const store = yield* TrackStore;
      yield* store.record(four);
      const byYear = { sort: "year", descending: false } as const;
      const first = yield* store.find({ text: "" }, byYear, { take: 1 });
      const after = first.cursor ?? undefined;
      expect(ids(yield* store.find({ text: "" }, byYear, { take: 1, after }))).toEqual(["t-a"]);
      const elsewhere = [
        byTitle,
        { sort: "year", descending: true },
        { sort: "artist", descending: false },
      ] as const;
      for (const other of elsewhere) {
        const fresh = yield* store.find({ text: "" }, other, { take: 1 });
        expect(ids(yield* store.find({ text: "" }, other, { take: 1, after }))).toEqual(ids(fresh));
      }
    }),
  );

  check(
    "gives only the tracks of a genre, a year or a kind of file, and counts all that match",
    Effect.gen(function* () {
      const store = yield* TrackStore;
      yield* store.record(four);
      const cases: ReadonlyArray<readonly [Asking, ReadonlyArray<string>]> = [
        [{ text: "" }, ["t-b", "t-a", "t-c", "t-d"]],
        [{ text: "", genre: " TECHNO " }, ["t-a", "t-d"]],
        [{ text: "", genre: "tech" }, []],
        [{ text: "", genre: "%" }, []],
        [{ text: "", year: 2001 }, ["t-a", "t-d"]],
        [{ text: "", year: 1998 }, ["t-b"]],
        [{ text: "", year: 1999 }, []],
        [{ text: "", format: "MP3" }, ["t-b"]],
        [{ text: "", format: "flac" }, ["t-a", "t-d"]],
        [{ text: "", format: "wav" }, []],
        [{ text: "delta", genre: "techno" }, ["t-d"]],
        [{ text: "abe", genre: "techno", year: 2001, format: "flac" }, ["t-d"]],
        [{ text: "abe", genre: "techno", year: 2001, format: "mp3" }, []],
      ];
      for (const [asking, expected] of cases) {
        const name = JSON.stringify(asking);
        expect(ids(yield* store.find(asking, byTitle, { take: 50 })), name).toEqual(expected);
        expect(yield* store.count(asking), name).toBe(expected.length);
        // The count is of every page, not of the one given.
        expect(ids(yield* store.find(asking, byTitle, { take: 1 })), name).toEqual(
          expected.slice(0, 1),
        );
      }
      yield* store.remove([TrackId.make("t-d")]);
      expect(yield* store.count({ text: "", genre: "techno" })).toBe(1);
    }),
  );

  check(
    "lists each genre, year and kind of file once, in order, with its tracks counted",
    Effect.gen(function* () {
      const store = yield* TrackStore;
      expect(yield* store.facets).toEqual({ genres: [], years: [], formats: [] });
      yield* store.record(four);
      expect(yield* store.facets).toEqual({
        // One genre written two ways is one genre.
        genres: [
          { value: "ambient", tracks: 1 },
          { value: "Techno", tracks: 2 },
        ],
        years: [
          { value: "1998", tracks: 1 },
          { value: "2001", tracks: 2 },
        ],
        // A file of a kind the list has no name for is in none of them.
        formats: [
          { value: "flac", tracks: 2 },
          { value: "mp3", tracks: 1 },
        ],
      });
      yield* store.remove([TrackId.make("t-b")]);
      expect((yield* store.facets).genres).toEqual([{ value: "Techno", tracks: 2 }]);
    }),
  );

  // Two albums of one name told apart by their album artists, a compilation that names
  // none, and a track on no album.
  const albums = [
    row("h-1", "Zeta", { album: "Hits", albumArtist: "One", artist: "One", trackNumber: 2 }),
    row("h-2", "Alpha", { album: "Hits", albumArtist: "One", artist: "Guest", trackNumber: 1 }),
    row("h-3", "Mid", { album: "Hits", albumArtist: "Two", artist: "Two" }),
    row("m-1", "Bravo", { album: "Mix", artist: "Kanzyani", discNumber: 2, trackNumber: 1 }),
    row("m-2", "Delta", { album: "mix", artist: "Dj Q", trackNumber: 3 }),
    row("m-3", "Charlie", { album: "Mix", artist: "One" }),
    row("s-1", "Single", { artist: "One" }),
  ];

  check(
    "gives the tracks of an album, of an artist who is the track's or its album's, and counts them",
    Effect.gen(function* () {
      const store = yield* TrackStore;
      yield* store.record(albums);
      const cases: ReadonlyArray<readonly [Asking, ReadonlyArray<string>]> = [
        [{ text: "", album: " HITS " }, ["h-2", "h-3", "h-1"]],
        [{ text: "", album: "Hits", albumArtist: "one" }, ["h-2", "h-1"]],
        // An album artist of nothing asks for the tracks that name none.
        [{ text: "", album: "Mix", albumArtist: "" }, ["m-1", "m-3", "m-2"]],
        [{ text: "", album: "Hits", albumArtist: "" }, []],
        [{ text: "", artist: "one" }, ["h-2", "m-3", "s-1", "h-1"]],
        [{ text: "", artist: "guest" }, ["h-2"]],
        [{ text: "", artist: "%" }, []],
        [{ text: "", album: "Hi" }, []],
      ];
      for (const [asking, expected] of cases) {
        const name = JSON.stringify(asking);
        expect(ids(yield* store.find(asking, byTitle, { take: 50 })), name).toEqual(expected);
        expect(yield* store.count(asking), name).toBe(expected.length);
      }
    }),
  );

  check(
    "orders by album an album's tracks together, by disc and number, and those with none after",
    Effect.gen(function* () {
      const store = yield* TrackStore;
      yield* store.record(albums);
      const byAlbum = { sort: "album", descending: false } as const;
      expect(ids(yield* store.find({ text: "" }, byAlbum, { take: 50 }))).toEqual([
        "h-2",
        "h-1",
        "h-3",
        // On the first disc where none is named: track 3, then one with no number, then disc 2.
        "m-2",
        "m-3",
        "m-1",
        "s-1",
      ]);
      const ofMix = { text: "", album: "mix", albumArtist: "" };
      expect(ids(yield* store.find(ofMix, byAlbum, { take: 50 }))).toEqual(["m-2", "m-3", "m-1"]);
    }),
  );

  check(
    "gives the tracks that name an album or an artist, and no others",
    Effect.gen(function* () {
      const store = yield* TrackStore;
      yield* store.record([...albums, row("x-1", "Nothing Said")]);
      const credited = (yield* store.credited).map((each) => each.id).toSorted();
      expect(credited).toEqual(albums.map((each) => each.id).toSorted());
      expect(yield* store.credited).toContainEqual(albums[0]);
    }),
  );
}

it("fills in, for rows listed before it, what the server would write for an album", () => {
  const database = new DatabaseSync(":memory:");
  const files = Object.keys(migrations).toSorted();
  const last = files.findIndex((file) => file.endsWith("0007_albums.sql"));
  for (const file of files.slice(0, last)) database.exec(migrations[file]!);
  const before = [
    row("o-1", "One", { album: "Hits", albumArtist: "Two", discNumber: 2, trackNumber: 11 }),
    row("o-2", "Two", { album: " Mix ", trackNumber: 3 }),
    row("o-3", "Three", { album: "Mix" }),
    row("o-4", "Four", { artist: "No Album" }),
  ];
  const insert = database.prepare(
    "INSERT INTO tracks (id, title, sort, media, content_type, bytes, album, album_sort, " +
      "album_artist, track_number, disc_number) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  for (const each of before)
    insert.run(
      each.id,
      each.title,
      keysOf(each).title!,
      each.media,
      each.contentType,
      each.bytes,
      each.album ?? null,
      each.album?.trim().toLowerCase() ?? null,
      each.albumArtist ?? null,
      each.trackNumber ?? null,
      each.discNumber ?? null,
    );
  for (const file of files.slice(last)) database.exec(migrations[file]!);
  const filled = database
    .prepare("SELECT id, album_artist_sort, album_place FROM tracks ORDER BY id")
    .all();
  expect(filled).toEqual(
    before.map((each) => ({
      id: each.id,
      album_artist_sort: each.albumArtist?.toLowerCase() ?? null,
      album_place: albumPlaceOf(each) ?? null,
    })),
  );
});
