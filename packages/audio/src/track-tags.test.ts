import { expect, it, vi } from "@effect/vitest";
import { Effect, Exit, Scope } from "effect";

import { filledFrom, pictureUrl, readTags } from "./track-tags";

// A small 2.3 tag, written by hand: text frames in one-byte text, and a picture.
const ascii = (text: string) => Array.from(text, (character) => character.charCodeAt(0));
const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3];
const frame = (id: string, data: ReadonlyArray<number>) => [
  ...ascii(id),
  0,
  0,
  0,
  data.length,
  0,
  0,
  ...data,
];
const text = (id: string, value: string) => frame(id, [0, ...ascii(value)]);
const tag = (...frames: ReadonlyArray<ReadonlyArray<number>>) => {
  const body = frames.flat();
  return [...ascii("ID3"), 3, 0, 0, 0, 0, body.length >> 7, body.length & 0x7f, ...body];
};
const field = (value: string, length: number) => ascii(value.padEnd(length, "\0"));
const v1 = [
  ...ascii("TAG"),
  ...field("Old Title", 30),
  ...field("Old Artist", 30),
  ...field("Low Tide", 30),
  ...field("1997", 4),
  ...field("", 30),
  18,
];
// Stands in for a few megabytes of MP3 frames: 0xFF 0xFB opens each one.
const audio = Array.from({ length: 4000 }, (_, at) => (at % 2 === 0 ? 0xff : 0xfb));

// A file that notes each part of itself that is asked for.
function file(...parts: ReadonlyArray<ReadonlyArray<number>>) {
  const blob = new Blob([Uint8Array.from(parts.flat())]);
  const asked: Array<readonly [number, number]> = [];
  const slice = blob.slice.bind(blob);
  blob.slice = (start = 0, end = blob.size) => {
    asked.push([start, end]);
    return slice(start, end);
  };
  return { blob, asked };
}

it.effect("reads a file's tags from its first bytes, and none of its audio", () =>
  Effect.gen(function* () {
    const written = tag(
      text("TIT2", "Night Signal"),
      text("TPE1", "Kestrel"),
      text("TALB", "Low Tide"),
      text("TCON", "(18)"),
      text("TYER", "1997"),
      frame("APIC", [0, ...ascii("image/png"), 0, 3, 0, ...png]),
    );
    const { blob, asked } = file(written, audio);
    const tags = yield* readTags(blob);
    expect({ ...tags, picture: tags.picture?.type }).toEqual({
      title: "Night Signal",
      artist: "Kestrel",
      album: "Low Tide",
      genre: "Techno",
      year: "1997",
      picture: "image/png",
    });
    // The ten bytes that say how long the tag is, then the tag. Everything was found
    // there, so the file's end is not looked at.
    expect(asked).toEqual([
      [0, 10],
      [0, written.length],
    ]);
  }),
);

it.effect("fills what the first tag leaves out from the one at the file's end", () =>
  Effect.gen(function* () {
    const written = tag(text("TIT2", "Night Signal"));
    const { blob, asked } = file(written, audio, v1);
    expect(yield* readTags(blob)).toEqual({
      title: "Night Signal",
      artist: "Old Artist",
      album: "Low Tide",
      year: "1997",
      genre: "Techno",
    });
    expect(asked.at(-1)).toEqual([blob.size - 128, blob.size]);
    expect(asked).toHaveLength(3);
  }),
);

it.effect("reads a file that has only the tag at its end, or no tag at all", () =>
  Effect.gen(function* () {
    const old = file(audio, v1);
    expect((yield* readTags(old.blob)).title).toBe("Old Title");
    // No first tag, so nothing of the file's start is read past its first ten bytes.
    expect(old.asked).toEqual([
      [0, 10],
      [old.blob.size - 128, old.blob.size],
    ]);
    expect(yield* readTags(file(audio).blob)).toEqual({});
    // Too short to hold either tag: nothing to find, and nothing wrong.
    expect(yield* readTags(file([0xff, 0xfb, 0x90]).blob)).toEqual({});
    expect(yield* readTags(file([]).blob)).toEqual({});
  }),
);

it.effect("reads no more of a tag than the file has, and none of one that is too large", () =>
  Effect.gen(function* () {
    // A tag that says it is longer than the file it is in.
    const written = tag(text("TIT2", "Night Signal"));
    const long = file(written.with(9, written[9]! + 40));
    expect((yield* readTags(long.blob)).title).toBe("Night Signal");
    expect(long.asked[1]).toEqual([0, long.blob.size]);
    // 0x7F four times over is 256 MB: the reader's limit is far below it.
    const vast = file([...ascii("ID3"), 3, 0, 0, 0x7f, 0x7f, 0x7f, 0x7f], audio);
    expect(yield* readTags(vast.blob)).toEqual({});
    expect(vast.asked.every(([start, end]) => end - start <= 128)).toBe(true);
  }),
);

it.effect("fails, saying why, when the file cannot be read", () =>
  Effect.gen(function* () {
    const { blob } = file(tag(text("TIT2", "Night Signal")));
    blob.slice = () =>
      ({ arrayBuffer: () => Promise.reject(new Error("The file has moved")) }) as unknown as Blob;
    const exit = yield* Effect.exit(readTags(blob));
    expect(Exit.isFailure(exit)).toBe(true);
    const failure = yield* Effect.flip(readTags(blob));
    expect(failure._tag).toBe("TagFailure");
    expect(failure.message).toBe("The file has moved");
  }),
);

it("keeps the first tag's word where both have one", () => {
  const first = { title: "Night Signal", genre: "Techno" };
  const last = { title: "Old Title", artist: "Old Artist", genre: "Rock" };
  expect(filledFrom(first, last)).toEqual({
    title: "Night Signal",
    artist: "Old Artist",
    genre: "Techno",
  });
  expect(filledFrom({}, {})).toEqual({});
});

it.effect("gives a picture an address for as long as its scope is open, and no longer", () =>
  Effect.gen(function* () {
    const made = vi.spyOn(URL, "createObjectURL");
    const revoked = vi.spyOn(URL, "revokeObjectURL");
    const scope = yield* Scope.make();
    const picture = { type: "image/png" as const, bytes: Uint8Array.from(png) };
    const url = yield* pictureUrl(picture).pipe(Scope.provide(scope));
    expect(url).toMatch(/^blob:/);
    // The address is of the picture's own bytes, typed as what they are.
    const given = made.mock.calls[0]![0];
    const blob = given instanceof Blob ? given : new Blob();
    expect(blob.type).toBe("image/png");
    expect(Array.from(new Uint8Array(yield* Effect.promise(() => blob.arrayBuffer())))).toEqual(
      png,
    );
    expect(revoked).not.toHaveBeenCalled();
    yield* Scope.close(scope, Exit.void);
    expect(revoked).toHaveBeenCalledExactlyOnceWith(url);
    vi.restoreAllMocks();
  }),
);
