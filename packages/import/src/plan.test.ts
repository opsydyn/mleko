import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { coverIn, type Held, idOf, type Image, plan, stemOf, type Track } from "./plan.ts";

const hash = (mark: string) => `sha256-${mark.repeat(64).slice(0, 64)}`;
const track = (path: string, mark: string, said: Partial<Track> = {}): Track => ({
  path,
  hash: hash(mark),
  kind: "mp3",
  titled: true,
  pictured: false,
  ...said,
});
const nothing: ReadonlyMap<string, ReadonlyArray<Held>> = new Map();
const having = (...held: ReadonlyArray<readonly [mark: string, id: string, pictured: boolean]>) => {
  const server = new Map<string, Array<Held>>();
  for (const [mark, id, pictured] of held)
    server.set(hash(mark), [...(server.get(hash(mark)) ?? []), { id, pictured }]);
  return server;
};

describe("a track's id", () => {
  it("is made from the file's bytes, so the same file is the same track anywhere", () => {
    expect(idOf(hash("ab"))).toBe("t-abababababababab");
    const moved = plan({
      tracks: [track("New Folder/Renamed.mp3", "ab")],
      images: [],
      server: nothing,
    });
    const first = plan({ tracks: [track("a/One.mp3", "ab")], images: [], server: nothing });
    expect(moved.imports[0]!.id).toBe(first.imports[0]!.id);
  });
});

describe("what is sent", () => {
  it("imports a file the server has not, as the kind of file it is", () => {
    const made = plan({
      tracks: [track("a/One.mp3", "1"), track("a/Two.flac", "2", { kind: "flac" })],
      images: [],
      server: nothing,
    });
    expect(made).toEqual({
      imports: [
        { path: "a/One.mp3", id: idOf(hash("1")), contentType: "audio/mpeg" },
        { path: "a/Two.flac", id: idOf(hash("2")), contentType: "audio/flac" },
      ],
      covers: [],
      held: [],
      twins: [],
    });
  });

  it("passes over a file the server has, whatever the track is called there", () => {
    const made = plan({
      tracks: [track("a/One.mp3", "1"), track("a/Two.mp3", "2")],
      images: [],
      server: having(["1", "made-up-by-hand", false]),
    });
    expect(made.held).toEqual(["a/One.mp3"]);
    expect(made.imports.map((each) => each.path)).toEqual(["a/Two.mp3"]);
  });

  it("sends the same bytes once, though they are in two folders", () => {
    const made = plan({
      tracks: [track("b/Copy.mp3", "1"), track("a/One.mp3", "1")],
      images: [],
      server: nothing,
    });
    expect(made.imports.map((each) => each.path)).toEqual(["a/One.mp3"]);
    expect(made.twins).toEqual([{ path: "b/Copy.mp3", of: "a/One.mp3" }]);
  });

  it("names a track by its file only where its tags give it no title", () => {
    const made = plan({
      tracks: [
        track("a/01 - Tagged.mp3", "1"),
        track("a/02 - Not.tagged.mp3", "2", { titled: false }),
      ],
      images: [],
      server: nothing,
    });
    expect(made.imports.map((each) => each.title)).toEqual([undefined, "02 - Not.tagged"]);
    expect(stemOf(".hidden")).toBe(".hidden");
    expect(stemOf("a/b.c/none")).toBe("none");
  });
});

describe("a folder's cover", () => {
  const images = (...paths: ReadonlyArray<string>): ReadonlyArray<Image> =>
    paths.map((path) => ({ path }));

  it("is the picture named for the front: cover, then folder, then front", () => {
    expect(coverIn(images("a/back.jpg", "a/front.jpg", "a/Folder.JPG", "a/COVER.png"))).toBe(
      "a/COVER.png",
    );
    expect(coverIn(images("a/back.jpg", "a/front.jpg", "a/Folder.JPG"))).toBe("a/Folder.JPG");
    expect(coverIn(images("a/back.jpg", "a/front.jpg"))).toBe("a/front.jpg");
    // Named alike, the first as paths are ordered, so the choice is the same every run.
    expect(coverIn(images("a/cover.png", "a/cover.jpg"))).toBe("a/cover.jpg");
    // A name that only holds the word is not the name.
    expect(coverIn(images("a/cover-back.jpg", "a/inlay.jpg"))).toBeUndefined();
  });

  it("is the only picture there is, and none where several say nothing of the front", () => {
    expect(coverIn(images("a/scan0001.jpg"))).toBe("a/scan0001.jpg");
    expect(coverIn(images("a/scan0001.jpg", "a/scan0002.jpg"))).toBeUndefined();
    expect(coverIn([])).toBeUndefined();
  });

  it("is given to the folder's tracks that have no picture of their own, and to no other", () => {
    const made = plan({
      tracks: [
        track("a/One.mp3", "1"),
        track("a/Two.mp3", "2", { pictured: true }),
        track("b/Three.mp3", "3"),
        track("a/deeper/Four.mp3", "4"),
      ],
      images: [{ path: "a/cover.jpg" }],
      server: nothing,
    });
    expect(made.imports.map((each) => [each.path, each.cover])).toEqual([
      ["a/One.mp3", "a/cover.jpg"],
      ["a/Two.mp3", undefined],
      // A folder's cover is its own: not the folder's above, and not the one beside.
      ["a/deeper/Four.mp3", undefined],
      ["b/Three.mp3", undefined],
    ]);
  });

  it("is given to a track the server has and shows no picture for", () => {
    const made = plan({
      tracks: [track("a/One.mp3", "1"), track("a/Two.mp3", "2"), track("a/Own.mp3", "3")],
      images: [{ path: "a/cover.jpg" }],
      server: having(
        ["1", "by-hand", false],
        // The same file under two ids: each without a picture is given it.
        ["1", "by-hand-again", false],
        ["2", "pictured-there", true],
        ["3", "own", false],
      ),
    });
    expect(made.covers).toEqual([
      { path: "a/One.mp3", id: "by-hand", cover: "a/cover.jpg" },
      { path: "a/One.mp3", id: "by-hand-again", cover: "a/cover.jpg" },
      { path: "a/Own.mp3", id: "own", cover: "a/cover.jpg" },
    ]);
    expect(made.held).toEqual(["a/Two.mp3"]);
    expect(made.imports).toEqual([]);
  });

  it("is not given to a track the server has whose file has its own picture", () => {
    const made = plan({
      tracks: [track("a/One.mp3", "1", { pictured: true })],
      images: [{ path: "a/cover.jpg" }],
      // Imported before the server read pictures: reading its tags again is what it needs.
      server: having(["1", "old", false]),
    });
    expect(made).toEqual({ imports: [], covers: [], held: ["a/One.mp3"], twins: [] });
  });
});

// --- Any folder at all -----------------------------------------------------------------

const folders = ["a", "b", "a/deep"];
const aTrack = fc
  .record({
    folder: fc.constantFrom(...folders),
    name: fc.constantFrom("One", "Two", "Three", "Four"),
    mark: fc.constantFrom("1", "2", "3", "4", "5"),
    kind: fc.constantFrom("mp3" as const, "flac" as const, "wav" as const),
    titled: fc.boolean(),
    pictured: fc.boolean(),
  })
  .map(({ folder, name, mark, kind, titled, pictured }): Track => ({
    path: `${folder}/${name}.${kind}`,
    hash: hash(mark),
    kind,
    titled,
    // The same bytes have the same tags.
    pictured: pictured && mark !== "1",
  }));
const anImage = fc
  .record({
    folder: fc.constantFrom(...folders),
    name: fc.constantFrom("cover.jpg", "front.png", "scan1.jpg", "scan2.jpg"),
  })
  .map(({ folder, name }): Image => ({ path: `${folder}/${name}` }));
const unique = <A extends { readonly path: string }>(all: ReadonlyArray<A>) => [
  ...new Map(all.map((each) => [each.path, each] as const)).values(),
];
const aFolder = fc.record({
  tracks: fc.array(aTrack, { maxLength: 10 }).map(unique),
  images: fc.array(anImage, { maxLength: 6 }).map(unique),
});
const aServer = fc
  .array(fc.tuple(fc.constantFrom("1", "2", "3", "9"), fc.boolean()), { maxLength: 4 })
  .map((held) =>
    having(...held.map(([mark, pictured], at) => [mark, `held-${at}`, pictured] as const)),
  );

/** The server as it is once a plan has been carried out. */
const carriedOut = (
  server: ReadonlyMap<string, ReadonlyArray<Held>>,
  tracks: ReadonlyArray<Track>,
  made: ReturnType<typeof plan>,
) => {
  const byPath = new Map(tracks.map((each) => [each.path, each] as const));
  const after = new Map([...server].map(([key, held]) => [key, [...held]] as const));
  for (const sent of made.imports) {
    const file = byPath.get(sent.path)!;
    after.set(file.hash, [{ id: sent.id, pictured: file.pictured || sent.cover !== undefined }]);
  }
  for (const given of made.covers) {
    const file = byPath.get(given.path)!;
    after.set(
      file.hash,
      after
        .get(file.hash)!
        .map((held) => (held.id === given.id ? { ...held, pictured: true } : held)),
    );
  }
  return after;
};

describe("a plan, for any folder and any server", () => {
  it("is the same however the folder was read", () => {
    fc.assert(
      fc.property(aFolder, aServer, ({ tracks, images }, server) => {
        const made = plan({ tracks, images, server });
        const backwards = plan({
          tracks: tracks.toReversed(),
          images: images.toReversed(),
          server,
        });
        expect(backwards).toEqual(made);
      }),
    );
  });

  it("accounts for every file once, and sends no bytes twice", () => {
    fc.assert(
      fc.property(aFolder, aServer, ({ tracks, images }, server) => {
        const made = plan({ tracks, images, server });
        const accounted = [
          ...made.imports.map((each) => each.path),
          ...new Set(made.covers.map((each) => each.path)),
          ...made.held,
          ...made.twins.map((each) => each.path),
        ];
        expect(accounted.toSorted()).toEqual(tracks.map((each) => each.path).toSorted());
        const ids = made.imports.map((each) => each.id);
        expect(new Set(ids).size).toBe(ids.length);
        // Nothing the server has is sent, and no track with its own picture is given one.
        const byPath = new Map(tracks.map((each) => [each.path, each] as const));
        for (const sent of made.imports)
          expect(server.has(byPath.get(sent.path)!.hash)).toBe(false);
        for (const given of [...made.imports, ...made.covers])
          if (given.cover !== undefined) expect(byPath.get(given.path)!.pictured).toBe(false);
      }),
    );
  });

  it("has nothing left to do once it has been carried out", () => {
    fc.assert(
      fc.property(aFolder, aServer, ({ tracks, images }, server) => {
        const made = plan({ tracks, images, server });
        const again = plan({ tracks, images, server: carriedOut(server, tracks, made) });
        expect(again.imports).toEqual([]);
        expect(again.covers).toEqual([]);
      }),
    );
  });
});
