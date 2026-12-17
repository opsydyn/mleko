import { describe, expect, it } from "@effect/vitest";
import * as fc from "fast-check";

import {
  albumPlaceOf,
  byName,
  countAlbums,
  countArtists,
  type Credited,
  findAlbums,
  findArtists,
} from "./albums.ts";
import { TrackId } from "./library.ts";
import { sortOf } from "./ordering.ts";

const track = (id: string, more: Partial<Credited> = {}): Credited => ({
  id: TrackId.make(id),
  title: id,
  ...more,
});
const every = { take: 1000 };
const all = (rows: ReadonlyArray<Credited>) =>
  findAlbums(rows, { text: "" }, byName, every).entries;

// Names from a few, written in each case and with space around them, so that tracks
// often share an album or an artist, and are told apart only by what is meant to.
const written = (names: ReadonlyArray<string>) =>
  fc
    .tuple(fc.constantFrom(...names), fc.constantFrom("", " "), fc.boolean())
    .map(([name, space, upper]) => `${space}${upper ? name.toUpperCase() : name}${space}`);
const maybe = <A>(arbitrary: fc.Arbitrary<A>) => fc.option(arbitrary, { nil: undefined });
const tracks = fc
  .array(
    fc.record({
      album: maybe(written(["Spoon", "Remixes", "Intec 50"])),
      artist: maybe(written(["Carl Cox", "Kanzyani", "Smith & Selway"])),
      albumArtist: maybe(written(["Carl Cox", "Various"])),
      genre: maybe(written(["House", "Techno"])),
      year: maybe(fc.constantFrom("1999", "2001", "2001-05-01")),
      seconds: maybe(fc.integer({ min: 1, max: 600 })),
      picture: maybe(fc.constantFrom("sha256-a", "sha256-b")),
      trackNumber: maybe(fc.integer({ min: 1, max: 12 })),
      discNumber: maybe(fc.integer({ min: 1, max: 2 })),
    }),
    { maxLength: 40 },
  )
  .map((made) =>
    made.map((more, index) =>
      track(
        `t-${index}`,
        Object.fromEntries(Object.entries(more).filter(([, v]) => v !== undefined)),
      ),
    ),
  );

describe("albums, read off the tracks", () => {
  it("puts every track that names an album in exactly one, and counts it there", () => {
    fc.assert(
      fc.property(tracks, (rows) => {
        const albums = all(rows);
        expect(albums.reduce((sum, album) => sum + album.tracks, 0)).toBe(
          rows.filter((row) => row.album !== undefined).length,
        );
        // Each is the tracks of its name and album artist, and no others.
        for (const album of albums)
          expect(album.tracks).toBe(
            rows.filter(
              (row) =>
                row.album !== undefined &&
                sortOf(row.album) === sortOf(album.name) &&
                sortOf(row.albumArtist ?? "") === sortOf(album.albumArtist ?? ""),
            ).length,
          );
        expect(countAlbums(rows, { text: "" })).toBe(albums.length);
      }),
    );
  });

  it("makes one album of a compilation whose tags name no album artist, by various artists", () => {
    const rows = [
      track("a", { album: "Remixes", artist: "Kanzyani" }),
      track("b", { album: "remixes ", artist: "Dj Q" }),
      track("c", { album: "Remixes", artist: "Audio Soul Project" }),
    ];
    expect(all(rows)).toEqual([{ name: "Remixes", tracks: 3, seconds: 0 }]);
  });

  it("is by the one artist all its tracks share, where no album artist is named", () => {
    const rows = [
      track("a", { album: "Intec 50", artist: "carl cox" }),
      track("b", { album: "Intec 50", artist: "Carl Cox" }),
    ];
    expect(all(rows)).toEqual([{ name: "Intec 50", artist: "Carl Cox", tracks: 2, seconds: 0 }]);
  });

  it("tells two albums of one name apart by their album artists, and only by them", () => {
    const rows = [
      track("a", { album: "Greatest Hits", albumArtist: "One", artist: "One" }),
      track("b", { album: "Greatest Hits", albumArtist: "Two", artist: "Two" }),
      track("c", { album: "Greatest Hits", albumArtist: "two", artist: "Guest" }),
    ];
    expect(all(rows).map((album) => [album.artist, album.tracks])).toEqual([
      ["One", 1],
      ["Two", 2],
    ]);
    // A track of that name whose tags name no album artist is not of either.
    const untold = [...rows, track("d", { album: "Greatest Hits", artist: "One" })];
    expect(all(untold).map((album) => [album.artist, album.tracks])).toEqual([
      ["One", 1],
      ["One", 1],
      ["Two", 2],
    ]);
  });

  it("gives an album its earliest year, its length, and the picture most of its tracks show", () => {
    const rows = [
      track("a", { album: "A", year: "2003", seconds: 100, picture: "sha256-x", trackNumber: 1 }),
      track("b", {
        album: "A",
        year: "2001-04",
        seconds: 50.5,
        picture: "sha256-y",
        trackNumber: 2,
      }),
      track("c", { album: "A", seconds: 10, picture: "sha256-y", trackNumber: 3 }),
    ];
    expect(all(rows)).toEqual([
      { name: "A", year: "2001", tracks: 3, seconds: 160.5, picture: "sha256-y" },
    ]);
    // Where pictures tie, the first track's, in the album's order.
    const tied = [
      track("z", { album: "B", picture: "sha256-late", trackNumber: 2 }),
      track("y", { album: "B", picture: "sha256-early", trackNumber: 1 }),
    ];
    expect(all(tied)[0]?.picture).toBe("sha256-early");
  });

  it("orders an album's tracks by disc, then number, and those with none after", () => {
    const place = (more: Partial<Credited>) => albumPlaceOf({ album: "A", ...more })!;
    const ordered = [
      place({ trackNumber: 1 }),
      place({ trackNumber: 2 }),
      place({ trackNumber: 10 }),
      place({}),
      place({ discNumber: 2, trackNumber: 1 }),
      place({ discNumber: 2 }),
    ];
    expect(ordered.toSorted()).toEqual(ordered);
    // And all of one album before the next, whatever their numbers.
    expect(albumPlaceOf({ album: "A" })! < albumPlaceOf({ album: "A B", trackNumber: 1 })!).toBe(
      true,
    );
    expect(albumPlaceOf({ album: "a", albumArtist: "Z" })! > albumPlaceOf({ album: "A" })!).toBe(
      true,
    );
    expect(albumPlaceOf({ trackNumber: 1 })).toBeUndefined();
  });

  it("finds albums by name or artist, by any of their tracks' artists, genres, or their year", () => {
    const rows = [
      track("a", { album: "Spoon", artist: "Carl Cox", genre: "Techno", year: "2002" }),
      track("b", { album: "Remixes", artist: "Kanzyani", genre: "House", year: "2001" }),
      track("c", { album: "Remixes", artist: "Dj Q", genre: "Techno", year: "2003" }),
    ];
    const names = (asking: Parameters<typeof findAlbums>[1]) =>
      findAlbums(rows, asking, byName, every).entries.map((album) => album.name);
    expect(names({ text: "cox" })).toEqual(["Spoon"]);
    expect(names({ text: "", artist: "dj q" })).toEqual(["Remixes"]);
    expect(names({ text: "", genre: "techno" })).toEqual(["Remixes", "Spoon"]);
    expect(names({ text: "", year: 2001 })).toEqual(["Remixes"]);
    expect(names({ text: "", year: 2003 })).toEqual([]);
  });

  it("orders albums by any column either way, one that says nothing there last", () => {
    const rows = [
      track("a", { album: "B", artist: "Zed", year: "1999" }),
      track("b", { album: "A", artist: "Amy" }),
      track("c", { album: "C", artist: "One" }),
      track("d", { album: "C", artist: "Two", year: "2005" }),
    ];
    const names = (sort: "name" | "artist" | "year", descending = false) =>
      findAlbums(rows, { text: "" }, { sort, descending }, every).entries.map(
        (album) => album.name,
      );
    expect(names("name")).toEqual(["A", "B", "C"]);
    expect(names("name", true)).toEqual(["C", "B", "A"]);
    expect(names("artist")).toEqual(["A", "B", "C"]);
    expect(names("artist", true)).toEqual(["B", "A", "C"]);
    expect(names("year")).toEqual(["B", "C", "A"]);
    expect(names("year", true)).toEqual(["C", "B", "A"]);
  });

  it("pages through albums in any order, each once, wherever a page ends", () => {
    fc.assert(
      fc.property(
        tracks,
        fc.constantFrom("name", "artist", "year"),
        fc.boolean(),
        fc.integer({ min: 1, max: 5 }),
        (rows, sort, descending, take) => {
          const ordering = { sort, descending } as const;
          const whole = findAlbums(rows, { text: "" }, ordering, every).entries;
          const seen = [];
          let after: string | undefined;
          for (let pages = 0; pages <= whole.length; pages++) {
            const page = findAlbums(rows, { text: "" }, ordering, { take, after });
            seen.push(...page.entries);
            if (page.cursor === null) break;
            after = page.cursor;
          }
          expect(seen).toEqual(whole);
        },
      ),
    );
  });

  it("starts from the top for a cursor it cannot read, or made in another order", () => {
    const rows = [track("a", { album: "A" }), track("b", { album: "B" })];
    const first = findAlbums(rows, { text: "" }, byName, { take: 1 });
    expect(first.entries.map((album) => album.name)).toEqual(["A"]);
    const byYear = { sort: "year", descending: false } as const;
    for (const after of [first.cursor!, "nonsense", "[]"])
      expect(findAlbums(rows, { text: "" }, byYear, { take: 1, after }).entries).toEqual(
        findAlbums(rows, { text: "" }, byYear, { take: 1 }).entries,
      );
  });
});

describe("artists, read off the tracks", () => {
  it("is each name a track or album is by, as written, with nothing split", () => {
    const rows = [
      track("a", { artist: "Smith & Selway", albumArtist: "Smith & Selway", album: "Ups" }),
      track("b", { artist: "smith & selway" }),
      track("c", { artist: "Guest", albumArtist: "Smith & Selway", album: "Ups" }),
      track("d", { album: "Lone" }),
    ];
    expect(findArtists(rows, "", every).entries).toEqual([
      { name: "Guest", albums: 1, tracks: 1 },
      { name: "Smith & Selway", albums: 1, tracks: 3 },
    ]);
    expect(findArtists(rows, "SELWAY", every).entries.map((artist) => artist.name)).toEqual([
      "Smith & Selway",
    ]);
    expect(countArtists(rows, "")).toBe(2);
  });

  it("counts as an artist's the albums and tracks that asking for them finds", () => {
    fc.assert(
      fc.property(tracks, (rows) => {
        for (const artist of findArtists(rows, "", every).entries) {
          expect(countAlbums(rows, { text: "", artist: artist.name }), artist.name).toBe(
            artist.albums,
          );
          expect(
            rows.filter((row) =>
              [row.artist, row.albumArtist].some(
                (name) => name !== undefined && sortOf(name) === sortOf(artist.name),
              ),
            ).length,
          ).toBe(artist.tracks);
        }
      }),
    );
  });

  it("pages through artists by name, each once", () => {
    fc.assert(
      fc.property(tracks, fc.integer({ min: 1, max: 3 }), (rows, take) => {
        const whole = findArtists(rows, "", every).entries;
        const seen = [];
        let after: string | undefined;
        for (let pages = 0; pages <= whole.length; pages++) {
          const page = findArtists(rows, "", { take, after });
          seen.push(...page.entries);
          if (page.cursor === null) break;
          after = page.cursor;
        }
        expect(seen).toEqual(whole);
      }),
    );
  });
});
