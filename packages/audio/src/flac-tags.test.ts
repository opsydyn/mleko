import fc from "fast-check";
import { expect, it } from "vitest";
import { readFlacTags } from "./flac-tags";
import { tagsIn } from "./tags-in";

// --- A FLAC writer, for these tests only: the blocks that open a file, as the format
// --- document describes them, and no audio after them.

const utf8 = new TextEncoder();
const little = (value: number) => [0, 8, 16, 24].map((shift) => (value >>> shift) & 0xff);
const bytes = (...parts: ReadonlyArray<ArrayLike<number>>) =>
  Uint8Array.from(parts.flatMap((part) => Array.from(part)));
const lengthed = (text: string) => {
  const encoded = utf8.encode(text);
  return bytes(little(encoded.length), encoded);
};
const block = (kind: number, data: Uint8Array, last = false) =>
  bytes(
    [kind | (last ? 0x80 : 0), data.length >> 16, (data.length >> 8) & 0xff, data.length & 0xff],
    data,
  );
const comment = (entries: ReadonlyArray<string>) =>
  bytes(lengthed("a test's tagger"), little(entries.length), ...entries.map(lengthed));
const streamInfo = block(0, new Uint8Array(34));
const flac = (entries: ReadonlyArray<string>) =>
  bytes([0x66, 0x4c, 0x61, 0x43], streamInfo, block(4, comment(entries), true));

const recording = "6b9a3f0c-1d2e-4f5a-8b7c-0123456789ab";

it("reads the title, artist, album, genre, year and recording from a file's comments", () => {
  expect(
    readFlacTags(
      flac([
        "TITLE=Mléko",
        "artist=The Tones",
        "Album=First Light",
        "GENRE=Ambient",
        "DATE=2026-12-13",
        `MUSICBRAINZ_TRACKID=${recording.toUpperCase()}`,
        "COMMENT=left out",
      ]),
    ),
  ).toEqual({
    title: "Mléko",
    artist: "The Tones",
    album: "First Light",
    genre: "Ambient",
    year: "2026",
    musicBrainz: recording,
  });
});

it("keeps the first of a name written twice, and leaves out what is empty or not as it should be", () => {
  expect(
    readFlacTags(
      flac([
        "ARTIST=One",
        "ARTIST=Two",
        "TITLE=  ",
        "DATE=soon",
        "MUSICBRAINZ_TRACKID=nonsense",
        "stray",
      ]),
    ),
  ).toEqual({ artist: "One" });
});

it("finds the comments after other blocks, and none where a file has none", () => {
  const padded = bytes(
    [0x66, 0x4c, 0x61, 0x43],
    streamInfo,
    block(1, new Uint8Array(40)),
    block(4, comment(["TITLE=Tone"]), true),
  );
  expect(readFlacTags(padded)).toEqual({ title: "Tone" });
  expect(readFlacTags(bytes([0x66, 0x4c, 0x61, 0x43], block(0, new Uint8Array(34), true)))).toEqual(
    {},
  );
});

it("keeps what it read of comments cut short, and reads nothing of a block cut short", () => {
  const whole = flac(["TITLE=Tone", "ARTIST=The Tones"]);
  expect(readFlacTags(whole.subarray(0, whole.length - 4))).toEqual({});
  // The block says it holds three comments and holds two.
  const short = bytes(lengthed("tagger"), little(3), lengthed("TITLE=Tone"), lengthed("ARTIST=A"));
  expect(readFlacTags(bytes([0x66, 0x4c, 0x61, 0x43], block(4, short, true)))).toEqual({
    title: "Tone",
    artist: "A",
  });
});

it("returns for any bytes at all, opening as FLAC or not", () => {
  fc.assert(
    fc.property(fc.uint8Array({ maxLength: 400 }), fc.boolean(), (noise, opening) => {
      const file = opening ? bytes([0x66, 0x4c, 0x61, 0x43], noise) : noise;
      expect(typeof readFlacTags(file)).toBe("object");
      expect(typeof tagsIn(file)).toBe("object");
    }),
  );
});

// --- A whole file's tags ------------------------------------------------------------

const ascii = (text: string) => Array.from(text, (character) => character.charCodeAt(0));
const synchsafe = (value: number) => [21, 14, 7, 0].map((shift) => (value >> shift) & 0x7f);
const frame = (id: string, data: ArrayLike<number>) =>
  bytes(ascii(id), [0, 0, 0, data.length], [0, 0], data);
const id3 = (...frames: ReadonlyArray<Uint8Array>) => {
  const body = bytes(...frames);
  return bytes(ascii("ID3"), [3, 0, 0], synchsafe(body.length), body);
};
const padded = (text: string, length: number) =>
  bytes(ascii(text), new Uint8Array(length - text.length));
const id3v1 = bytes(
  ascii("TAG"),
  padded("Old Title", 30),
  padded("Old Artist", 30),
  padded("Old Album", 30),
  ascii("1999"),
  new Uint8Array(30),
  [26],
);

it("reads a whole FLAC file's comments", () => {
  expect(tagsIn(bytes(flac(["TITLE=Tone"]), new Uint8Array(500)))).toEqual({ title: "Tone" });
});

it("reads an MP3's first tag, and fills what it leaves out from the one at the file's end", () => {
  const file = bytes(
    id3(
      frame("TIT2", bytes([0], ascii("New Title"))),
      frame("UFID", bytes(ascii("http://musicbrainz.org"), [0], ascii(recording))),
    ),
    new Uint8Array(300),
    id3v1,
  );
  expect(tagsIn(file)).toEqual({
    title: "New Title",
    artist: "Old Artist",
    album: "Old Album",
    year: "1999",
    genre: "Ambient",
    musicBrainz: recording,
  });
});

it("takes a recording's id only from MusicBrainz's own identifier", () => {
  const other = id3(frame("UFID", bytes(ascii("http://example.test"), [0], ascii(recording))));
  expect(tagsIn(other)).toEqual({});
  const unfinished = id3(frame("UFID", ascii("http://musicbrainz.org")));
  expect(tagsIn(unfinished)).toEqual({});
});

it("gives no tags for a file with none, however short", () => {
  expect(tagsIn(new Uint8Array(0))).toEqual({});
  expect(tagsIn(new Uint8Array(2000))).toEqual({});
});
