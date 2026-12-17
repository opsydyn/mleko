import fc from "fast-check";
import { expect, it } from "vitest";
import { genreOf, id3Genres } from "./genres";
import {
  id3v2Length,
  maxPicture,
  maxTag,
  numberOf,
  pictureFrom,
  readId3v1,
  readId3v2,
  resynchronised,
  type TrackTags,
} from "./id3";

// --- A tag writer, for these tests only -------------------------------------------
// It writes what the ID3v2.2, 2.3 and 2.4 documents describe, so the reader is tested
// against the format as written down, not against any one tagger's files.

type Version = 2 | 3 | 4;
type Encoding = 0 | 1 | 2 | 3;
interface Frame {
  readonly id: string;
  readonly data: Uint8Array;
  /** The second flag byte of a 2.3 or 2.4 frame. */
  readonly flags?: number;
}
interface Written {
  readonly version: Version;
  readonly frames: ReadonlyArray<Frame>;
  /** Unsynchronise: the whole tag in 2.2 and 2.3, each frame in 2.4. */
  readonly unsync?: boolean;
  /** Bytes of extended header to write before the frames. */
  readonly extended?: boolean;
  readonly padding?: number;
  /** Write 2.4 frame sizes plainly, as old versions of iTunes did. */
  readonly plainSizes?: boolean;
}

const bytes = (...parts: ReadonlyArray<ArrayLike<number>>) =>
  Uint8Array.from(parts.flatMap((part) => Array.from(part)));
const ascii = (text: string) => Array.from(text, (character) => character.charCodeAt(0));
const big = (value: number, length: number) =>
  Array.from({ length }, (_, at) => Math.floor(value / 256 ** (length - 1 - at)) % 256);
const synchsafe = (value: number) => [21, 14, 7, 0].map((shift) => (value >> shift) & 0x7f);
/** A zero after every 0xFF, so nothing in the tag looks like the start of audio. */
const unsynchronised = (data: ArrayLike<number>) =>
  bytes(Array.from(data).flatMap((byte) => (byte === 0xff ? [0xff, 0] : [byte])));

const utf16 = (text: string, bigEndian: boolean) =>
  Array.from({ length: text.length }, (_, at) => text.charCodeAt(at)).flatMap((unit) =>
    bigEndian ? [unit >> 8, unit & 0xff] : [unit & 0xff, unit >> 8],
  );
const encoded = (encoding: Encoding, text: string): ReadonlyArray<number> =>
  encoding === 0
    ? ascii(text)
    : encoding === 1
      ? [0xff, 0xfe, ...utf16(text, false)]
      : encoding === 2
        ? utf16(text, true)
        : Array.from(new TextEncoder().encode(text));
const terminator = (encoding: Encoding) => (encoding === 1 || encoding === 2 ? [0, 0] : [0]);
const text = (id: string, value: string, encoding: Encoding = 0): Frame => ({
  id,
  data: bytes([encoding], encoded(encoding, value)),
});
const apic = (
  image: ArrayLike<number>,
  options: { mime?: string; type?: number; encoding?: Encoding; description?: string } = {},
): Frame => {
  const encoding = options.encoding ?? 0;
  return {
    id: "APIC",
    data: bytes(
      [encoding],
      ascii(options.mime ?? "image/png"),
      [0, options.type ?? 3],
      encoded(encoding, options.description ?? ""),
      terminator(encoding),
      image,
    ),
  };
};

const frameBytes = (version: Version, frame: Frame, unsync: boolean, plain: boolean) => {
  if (version === 2) return bytes(ascii(frame.id), big(frame.data.length, 3), frame.data);
  const body = version === 4 && unsync ? unsynchronised(frame.data) : frame.data;
  const size = version === 4 && !plain ? synchsafe(body.length) : big(body.length, 4);
  const flags = (frame.flags ?? 0) | (version === 4 && unsync ? 0x02 : 0);
  return bytes(ascii(frame.id), size, [0, flags], body);
};
function write(tag: Written) {
  const unsync = tag.unsync === true;
  const frames = bytes(
    ...tag.frames.map((frame) => frameBytes(tag.version, frame, unsync, tag.plainSizes === true)),
  );
  // 2.3: a size that does not count itself, flags, and how much padding. 2.4: a
  // synchsafe size that does count itself, one byte saying one flag byte, and it.
  const extended = !tag.extended
    ? []
    : tag.version === 3
      ? [0, 0, 0, 6, 0, 0, 0, 0, 0, 0]
      : tag.version === 4
        ? [0, 0, 0, 6, 1, 0]
        : [];
  const whole = bytes(extended, frames, new Uint8Array(tag.padding ?? 0));
  const body = unsync && tag.version < 4 ? unsynchronised(whole) : whole;
  const flags = (unsync ? 0x80 : 0) | (extended.length > 0 ? 0x40 : 0);
  return bytes(ascii("ID3"), [tag.version, 0, flags], synchsafe(body.length), body);
}
/** The four-letter frame, or the three-letter one 2.2 calls it by. */
const named = (version: Version, id: string) =>
  version === 2
    ? {
        TIT2: "TT2",
        TPE1: "TP1",
        TALB: "TAL",
        TCON: "TCO",
        TYER: "TYE",
        APIC: "PIC",
        TPE2: "TP2",
        TRCK: "TRK",
        TPOS: "TPA",
      }[id]!
    : id;

// Pictures made for these tests: the first bytes each format opens with, and no more.
const png = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], [1, 2, 3, 0xff, 0, 0xff, 0xe0]);
const jpeg = bytes([0xff, 0xd8, 0xff, 0xe0], [0, 16, 74, 70, 73, 70, 0xff, 0xff]);
const gif = bytes(ascii("GIF89a"), [1, 0, 1, 0]);
const webp = bytes(ascii("RIFF"), [4, 0, 0, 0], ascii("WEBP"), [1, 2]);
const svg = bytes(ascii("<svg xmlns='http://www.w3.org/2000/svg'/>"));

// --- Text frames ------------------------------------------------------------------

it("reads the title, artist, album, genre and year from each version of the tag", () => {
  for (const version of [2, 3, 4] as const) {
    const tag = write({
      version,
      frames: [
        text(named(version, "TIT2"), "Night Signal"),
        text(named(version, "TPE1"), "Kestrel"),
        text(named(version, "TALB"), "Low Tide"),
        text(named(version, "TCON"), "Techno"),
        text(version === 4 ? "TDRC" : named(version, "TYER"), "1997"),
      ],
    });
    expect(readId3v2(tag), `2.${version}`).toEqual({
      title: "Night Signal",
      artist: "Kestrel",
      album: "Low Tide",
      genre: "Techno",
      year: "1997",
    });
  }
});

it("reads the album's artist and the track's and disc's numbers from each version", () => {
  for (const version of [2, 3, 4] as const) {
    const tag = write({
      version,
      frames: [
        text(named(version, "TPE2"), "Various Artists"),
        text(named(version, "TRCK"), "03/12"),
        text(named(version, "TPOS"), "2"),
      ],
    });
    expect(readId3v2(tag), `2.${version}`).toEqual({
      albumArtist: "Various Artists",
      trackNumber: 3,
      discNumber: 2,
    });
  }
  // A number that is no number is left out, and the first that is one is kept.
  const odd = write({
    version: 4,
    frames: [text("TRCK", "A1"), text("TRCK", "4"), text("TPOS", "0/2")],
  });
  expect(readId3v2(odd)).toEqual({ trackNumber: 4 });
});

it("reads a track's or disc's number as taggers write it", () => {
  expect(numberOf("3")).toBe(3);
  expect(numberOf("03")).toBe(3);
  expect(numberOf(" 3/12 ")).toBe(3);
  expect(numberOf("3 / 12")).toBe(3);
  expect(numberOf("1234")).toBe(1234);
  for (const not of ["", " ", "0", "00/12", "-1", "3.5", "A1", "12345", "/12", "three", undefined])
    expect(numberOf(not), `${not}`).toBeUndefined();
});

it("reads text in each encoding, with or without its byte-order mark", () => {
  const title = "Niño – 夜の信号 🎚";
  for (const encoding of [1, 2, 3] as const) {
    const tag = write({ version: 4, frames: [text("TIT2", title, encoding)] });
    expect(readId3v2(tag).title, `encoding ${encoding}`).toBe(title);
  }
  // Some taggers write the later encodings into a 2.3 tag, which has no word for them.
  expect(readId3v2(write({ version: 3, frames: [text("TIT2", title, 3)] })).title).toBe(title);
  const bigEndian = { id: "TIT2", data: bytes([1, 0xfe, 0xff], utf16("Slipstream", true)) };
  expect(readId3v2(write({ version: 3, frames: [bigEndian] })).title).toBe("Slipstream");
  // Marked UTF-16 but with no mark: little-endian is what writes this.
  const unmarked = { id: "TIT2", data: bytes([1], utf16("Slipstream", false)) };
  expect(readId3v2(write({ version: 3, frames: [unmarked] })).title).toBe("Slipstream");
});

it("reads encoding 0 as Windows-1252, which is what such tags hold", () => {
  const curly = { id: "TIT2", data: bytes([0, 0x93], ascii("Caf"), [0xe9, 0x94]) };
  expect(readId3v2(write({ version: 3, frames: [curly] })).title).toBe("“Café”");
});

it("tidies text: no padding, the first of several values, no half character", () => {
  const padded = { id: "TIT2", data: bytes([0], ascii("  Night Signal \0\0")) };
  const several = { id: "TPE1", data: bytes([3], ascii("Kestrel\0Vela Park")) };
  const odd = { id: "TALB", data: bytes([1, 0xff, 0xfe], utf16("Low Tide", false), [0x41]) };
  expect(readId3v2(write({ version: 4, frames: [padded, several, odd] }))).toEqual({
    title: "Night Signal",
    artist: "Kestrel",
    album: "Low Tide",
  });
  // A frame that names no known encoding is left out, and so is one with nothing in it.
  const unknown = { id: "TIT2", data: bytes([7], ascii("Night Signal")) };
  const blank = text("TPE1", "   ");
  expect(readId3v2(write({ version: 3, frames: [unknown, blank] }))).toEqual({});
});

it("takes the year from the front of a 2.4 date, and nothing from one that is not a year", () => {
  expect(readId3v2(write({ version: 4, frames: [text("TDRC", "1997-03-14T20:15")] })).year).toBe(
    "1997",
  );
  expect(readId3v2(write({ version: 3, frames: [text("TYER", "soon")] })).year).toBeUndefined();
});

it("keeps the first of a frame that is written twice", () => {
  const tag = write({ version: 3, frames: [text("TIT2", "First"), text("TIT2", "Second")] });
  expect(readId3v2(tag).title).toBe("First");
});

// --- The tag's own layout ---------------------------------------------------------

it("undoes unsynchronisation: over the whole tag before 2.4, frame by frame in it", () => {
  // UTF-16 with a little-endian mark has 0xFF in it, so it is changed by the scheme.
  for (const version of [2, 3, 4] as const) {
    const frames = [text(named(version, "TIT2"), "ÿNight ÿSignalÿ", 1)];
    const tag = write({ version, frames, unsync: true });
    expect(tag.length, "the scheme added bytes").toBeGreaterThan(write({ version, frames }).length);
    expect(readId3v2(tag).title, `2.${version}`).toBe("ÿNight ÿSignalÿ");
  }
});

it("undoing unsynchronisation gives back any bytes it was done to", () => {
  fc.assert(
    fc.property(fc.uint8Array({ maxLength: 200 }), (data) => {
      expect(Array.from(resynchronised(unsynchronised(data)))).toEqual(Array.from(data));
    }),
  );
});

it("steps over an extended header and stops quietly at padding", () => {
  for (const version of [3, 4] as const) {
    const tag = write({
      version,
      extended: true,
      padding: 64,
      frames: [text("TIT2", "Night Signal")],
    });
    expect(readId3v2(tag), `2.${version}`).toEqual({ title: "Night Signal" });
  }
});

it("reads 2.4 frames whose sizes were written plainly, as old iTunes wrote them", () => {
  // 200 bytes: 0x000000C8 plainly, which read as synchsafe would be 72.
  const long = "x".repeat(199);
  const tag = write({
    version: 4,
    plainSizes: true,
    frames: [text("TALB", long), text("TIT2", "Night Signal")],
  });
  expect(readId3v2(tag)).toEqual({ album: long, title: "Night Signal" });
  // 300 bytes plainly is 00 00 01 2C, which has no byte that gives it away and reads
  // as 172 synchsafe. That would end the frame in the middle of its own text, where
  // nothing is, so the plain reading is the one believed.
  const longer = "x".repeat(299);
  const quiet = write({
    version: 4,
    plainSizes: true,
    frames: [text("TALB", longer), text("TIT2", "Night Signal")],
  });
  expect(readId3v2(quiet)).toEqual({ album: longer, title: "Night Signal" });
  // And one written properly, whose size has no byte that gives it away.
  const proper = write({ version: 4, frames: [text("TALB", long), text("TIT2", "Night Signal")] });
  expect(readId3v2(proper)).toEqual({ album: long, title: "Night Signal" });
});

it("skips a frame it cannot read and goes on to the next", () => {
  const title = text("TIT2", "Night Signal");
  // 2.3: compressed, encrypted. 2.4: compressed, encrypted.
  for (const [version, flags] of [
    [3, 0x80],
    [3, 0x40],
    [4, 0x08],
    [4, 0x04],
  ] as const) {
    const tag = write({ version, frames: [{ ...text("TPE1", "Kestrel"), flags }, title] });
    expect(readId3v2(tag), `2.${version} flags ${flags}`).toEqual({ title: "Night Signal" });
  }
});

it("steps over a frame's group byte and its data-length indicator", () => {
  const grouped = { id: "TIT2", flags: 0x20, data: bytes([9], text("TIT2", "Grouped").data) };
  expect(readId3v2(write({ version: 3, frames: [grouped] })).title).toBe("Grouped");
  const counted = {
    id: "TIT2",
    flags: 0x41,
    data: bytes([9], synchsafe(8), text("TIT2", "Counted").data),
  };
  expect(readId3v2(write({ version: 4, frames: [counted] })).title).toBe("Counted");
});

it("finds no tags where there is no ID3v2 tag it knows", () => {
  expect(readId3v2(new Uint8Array(0))).toEqual({});
  expect(readId3v2(bytes(ascii("ID3")))).toEqual({});
  expect(readId3v2(bytes([0xff, 0xfb, 0x90, 0x64], new Uint8Array(64)))).toEqual({});
  const tag = write({ version: 3, frames: [text("TIT2", "Night Signal")] });
  // A version from the future, and a 2.2 tag that says it is compressed.
  expect(readId3v2(tag.with(3, 5))).toEqual({});
  const squeezed = write({ version: 2, frames: [text("TT2", "Night Signal")] }).with(5, 0x40);
  expect(readId3v2(squeezed)).toEqual({});
});

it("keeps what it read before a tag goes wrong", () => {
  const good = text("TIT2", "Night Signal");
  const tag = write({ version: 3, frames: [good, text("TPE1", "Kestrel")] });
  // Cut off in the middle of the second frame.
  expect(readId3v2(tag.subarray(0, tag.length - 3))).toEqual({ title: "Night Signal" });
  // A frame whose name is not one: nothing after it can be trusted to be a frame.
  const misnamed = write({
    version: 3,
    frames: [good, { id: "tp!1", data: good.data }, text("TPE1", "Kestrel")],
  });
  expect(readId3v2(misnamed)).toEqual({ title: "Night Signal" });
  // A frame that says it is longer than the tag.
  const greedy = bytes(tag);
  greedy.set(big(0x00ffffff, 4), 10 + 10 + good.data.length + 4);
  expect(readId3v2(greedy)).toEqual({ title: "Night Signal" });
});

it("says how long a tag is from its first ten bytes", () => {
  const tag = write({ version: 3, frames: [text("TIT2", "Night Signal")], padding: 30 });
  expect(id3v2Length(tag.subarray(0, 10))).toBe(tag.length);
  expect(id3v2Length(bytes(ascii("ID3"), [4, 0, 0x10], synchsafe(300)))).toBe(300 + 10 + 10);
  expect(id3v2Length(bytes([0xff, 0xfb, 0x90, 0x64, 0, 0, 0, 0, 0, 0]))).toBe(0);
  expect(id3v2Length(bytes(ascii("ID3"), [3, 0, 0, 0x80, 0, 0, 0]))).toBe(0);
  expect(id3v2Length(new Uint8Array(4))).toBe(0);
});

it("will not read a tag larger than its limit", () => {
  const header = (size: number) => bytes(ascii("ID3"), [3, 0, 0], synchsafe(size));
  const frame = frameBytes(3, text("TIT2", "Night Signal"), false, false);
  expect(readId3v2(bytes(header(maxTag), frame))).toEqual({ title: "Night Signal" });
  expect(readId3v2(bytes(header(maxTag + 1), frame))).toEqual({});
});

// --- Pictures ---------------------------------------------------------------------

const pictured = (tags: TrackTags) => ({
  type: tags.picture?.type,
  bytes: Array.from(tags.picture?.bytes ?? []),
});

it("reads the picture from each version of the tag", () => {
  expect(pictured(readId3v2(write({ version: 3, frames: [apic(png)] })))).toEqual({
    type: "image/png",
    bytes: Array.from(png),
  });
  expect(pictured(readId3v2(write({ version: 4, frames: [apic(png)], unsync: true })))).toEqual({
    type: "image/png",
    bytes: Array.from(png),
  });
  const pic = { id: "PIC", data: bytes([0], ascii("JPG"), [3], ascii("front\0"), jpeg) };
  expect(pictured(readId3v2(write({ version: 2, frames: [pic], unsync: true })))).toEqual({
    type: "image/jpeg",
    bytes: Array.from(jpeg),
  });
});

it("finds the picture after a description in any encoding", () => {
  for (const encoding of [0, 1, 2, 3] as const) {
    // In UTF-16, Ā beside A puts two zero bytes together across two characters, which
    // is not the two zeros of one character that end the description.
    const description = encoding === 0 ? "Frönt cöver" : "Frönt ĀAĀ cöver";
    const frame = apic(png, { encoding, description });
    expect(
      pictured(readId3v2(write({ version: 4, frames: [frame] }))).bytes,
      `encoding ${encoding}`,
    ).toEqual(Array.from(png));
  }
});

it("goes by what the picture's bytes are, not by what the tag calls them", () => {
  const types = [
    [png, "image/png"],
    [jpeg, "image/jpeg"],
    [gif, "image/gif"],
    [webp, "image/webp"],
  ] as const;
  for (const [image, type] of types) {
    for (const mime of ["image/jpg", "JPG", "", "image/svg+xml"]) {
      const tag = write({ version: 3, frames: [apic(image, { mime })] });
      expect(readId3v2(tag).picture?.type, `${type} called "${mime}"`).toBe(type);
    }
  }
  // Nothing an <img> should be handed without thought: not SVG, not a stray file.
  expect(readId3v2(write({ version: 3, frames: [apic(svg, { mime: "image/png" })] }))).toEqual({});
  expect(readId3v2(write({ version: 3, frames: [apic([1, 2, 3])] }))).toEqual({});
});

it("never follows a picture that is a link", () => {
  const link = apic(ascii("https://example.test/cover.png"), { mime: "-->" });
  expect(readId3v2(write({ version: 3, frames: [link] }))).toEqual({});
  // Not even one whose address happens to begin as a picture does.
  expect(readId3v2(write({ version: 3, frames: [apic(png, { mime: "-->" })] }))).toEqual({});
});

it("prefers the front cover, then a picture of no stated kind, then the first", () => {
  const read = (...frames: ReadonlyArray<Frame>) =>
    readId3v2(write({ version: 3, frames })).picture?.type;
  // 4 is the back cover, 3 the front, 0 "other".
  expect(read(apic(gif, { type: 4 }), apic(jpeg, { type: 0 }), apic(png, { type: 3 }))).toBe(
    "image/png",
  );
  expect(read(apic(gif, { type: 4 }), apic(jpeg, { type: 0 }))).toBe("image/jpeg");
  expect(read(apic(gif, { type: 4 }), apic(webp, { type: 8 }))).toBe("image/gif");
  expect(read(apic(png, { type: 3 }), apic(jpeg, { type: 3 }))).toBe("image/png");
});

it("copies the picture out, so keeping it does not keep the tag", () => {
  const tag = write({ version: 3, frames: [apic(png)] });
  const picture = readId3v2(tag).picture!;
  expect(picture.bytes.buffer).not.toBe(tag.buffer);
  expect(picture.bytes.byteLength).toBe(picture.bytes.buffer.byteLength);
});

it("will not keep a picture larger than its limit", () => {
  // Ten megabytes, so put together in one piece and not a byte at a time.
  const large = (length: number) => {
    const title = frameBytes(3, text("TIT2", "Night Signal"), false, false);
    const lead = bytes([0], ascii("image/png"), [0, 3, 0]);
    const size = lead.length + length;
    const tag = new Uint8Array(10 + title.length + 10 + size);
    tag.set(bytes(ascii("ID3"), [3, 0, 0], synchsafe(tag.length - 10)));
    tag.set(title, 10);
    tag.set(bytes(ascii("APIC"), big(size, 4), [0, 0], lead, png), 10 + title.length);
    return tag;
  };
  expect(readId3v2(large(maxPicture)).picture?.bytes.length).toBe(maxPicture);
  expect(readId3v2(large(maxPicture + 1))).toEqual({ title: "Night Signal" });
});

// --- Genres -----------------------------------------------------------------------

it("names a genre however the tag refers to it", () => {
  expect(id3Genres).toHaveLength(192);
  expect(genreOf("Deep House")).toBe("Deep House");
  expect(genreOf("17")).toBe("Rock");
  expect(genreOf("(17)")).toBe("Rock");
  expect(genreOf("(4)(17)")).toBe("Disco");
  // What follows a reference refines it, and is what the track was called.
  expect(genreOf("(4)Eurodisco")).toBe("Eurodisco");
  expect(genreOf("(17)Rock")).toBe("Rock");
  expect(genreOf("((not a code)")).toBe("(not a code)");
  expect(genreOf("RX")).toBe("Remix");
  expect(genreOf("(CR)")).toBe("Cover");
  // 2.4 lists its genres one after another.
  expect(genreOf("255\x0018\x0035")).toBe("Techno");
  expect(genreOf("(255)")).toBeUndefined();
  expect(genreOf("192")).toBeUndefined();
  expect(genreOf("  ")).toBeUndefined();
  // A name that only looks like a number is a name.
  expect(genreOf("80s")).toBe("80s");
});

it("names every standard genre from each way of writing its number", () => {
  id3Genres.forEach((name, code) => {
    expect(genreOf(`${code}`), `${code}`).toBe(name);
    expect(genreOf(`(${code})`), `(${code})`).toBe(name);
    const tcon = write({ version: 3, frames: [text("TCON", `(${code})`)] });
    expect(readId3v2(tcon).genre).toBe(name);
  });
});

// --- ID3v1 ------------------------------------------------------------------------

const field = (value: string, length: number) => ascii(value.padEnd(length, "\0"));
const v1 = (genre: number, year = "1997", comment: ArrayLike<number> = field("a comment", 30)) =>
  bytes(
    ascii("TAG"),
    field("Night Signal", 30),
    field("Kestrel   ", 30),
    field("Low Tide", 30),
    field(year, 4),
    comment,
    [genre],
  );

it("reads the tag at a file's end, which fills in what the first leaves out", () => {
  expect(readId3v1(v1(18))).toEqual({
    title: "Night Signal",
    artist: "Kestrel",
    album: "Low Tide",
    year: "1997",
    genre: "Techno",
  });
  // 255 is no genre, and four spaces are no year.
  expect(readId3v1(v1(255, "    "))).toEqual({
    title: "Night Signal",
    artist: "Kestrel",
    album: "Low Tide",
  });
  expect(readId3v1(v1(18).subarray(1))).toEqual({});
  // Version 1.1: a zero, then the track's number, at the comment's end.
  const eleven = bytes(field("a comment", 28), [0, 7]);
  expect(readId3v1(v1(18, "1997", eleven)).trackNumber).toBe(7);
  expect(readId3v1(v1(18, "1997", bytes(field("a comment", 28), [0, 0]))).trackNumber).toBe(
    undefined,
  );
  // A comment that runs to its end is no number.
  expect(readId3v1(v1(18, "1997", field("x".repeat(30), 30))).trackNumber).toBeUndefined();
  expect(readId3v1(bytes(ascii("TAX"), new Uint8Array(125)))).toEqual({});
});

// --- Properties -------------------------------------------------------------------

// Characters Windows-1252 and Latin-1 agree on, for the one-byte encoding.
const oneByte = fc
  .array(fc.oneof(fc.integer({ min: 0x20, max: 0x7e }), fc.integer({ min: 0xa0, max: 0xff })), {
    maxLength: 40,
  })
  .map((codes) => String.fromCharCode(...codes));
const anyText = fc
  .string({ unit: "grapheme", maxLength: 40 })
  .map((value) => value.replaceAll("\0", ""));
const versions: ReadonlyArray<readonly [Version, ReadonlyArray<Encoding>]> = [
  [2, [0, 1]],
  [3, [0, 1]],
  [4, [0, 1, 2, 3]],
];
const written = fc.constantFrom(...versions).chain(([version, encodings]) =>
  fc.constantFrom(...encodings).chain((encoding) => {
    const value = encoding === 0 ? oneByte : anyText;
    return fc.record({
      version: fc.constant(version),
      encoding: fc.constant(encoding),
      title: value,
      artist: value,
      album: value,
      year: fc.integer({ min: 1000, max: 9999 }).map(String),
      unsync: fc.boolean(),
      extended: fc.boolean(),
      padding: fc.integer({ min: 0, max: 40 }),
      pictured: fc.boolean(),
    });
  }),
);
type Sample = typeof written extends fc.Arbitrary<infer A> ? A : never;
const tagOf = (sample: Sample) =>
  write({
    version: sample.version,
    unsync: sample.unsync,
    extended: sample.extended,
    padding: sample.padding,
    frames: [
      text(named(sample.version, "TIT2"), sample.title, sample.encoding),
      ...(sample.pictured
        ? [
            sample.version === 2
              ? { id: "PIC", data: bytes([0], ascii("PNG"), [3, 0], png) }
              : apic(png),
          ]
        : []),
      text(named(sample.version, "TPE1"), sample.artist, sample.encoding),
      text(named(sample.version, "TALB"), sample.album, sample.encoding),
      text(
        sample.version === 4 ? "TDRC" : named(sample.version, "TYER"),
        sample.year,
        sample.encoding,
      ),
    ],
  });
// What a field reads back as: itself without the space round it, or nothing.
const kept = (value: string) => (value.trim() === "" ? {} : value.trim());

it("reads back whatever was written, in any version, encoding and layout", () => {
  fc.assert(
    fc.property(written, (sample) => {
      const tags = readId3v2(tagOf(sample));
      expect(tags.title ?? {}).toEqual(kept(sample.title));
      expect(tags.artist ?? {}).toEqual(kept(sample.artist));
      expect(tags.album ?? {}).toEqual(kept(sample.album));
      expect(tags.year).toBe(sample.year);
      expect(Array.from(tags.picture?.bytes ?? [])).toEqual(sample.pictured ? Array.from(png) : []);
    }),
    { numRuns: 300 },
  );
});

const sound = (tags: TrackTags) => {
  for (const value of [
    tags.title,
    tags.artist,
    tags.album,
    tags.genre,
    tags.year,
    tags.albumArtist,
  ]) {
    expect(value === undefined || (typeof value === "string" && value.trim() !== "")).toBe(true);
  }
  for (const number of [tags.trackNumber, tags.discNumber])
    expect(number === undefined || (Number.isInteger(number) && number >= 1)).toBe(true);
  expect(tags.picture?.bytes.length ?? 0).toBeLessThanOrEqual(maxPicture);
};

it("returns for any bytes at all, with or without a tag's opening", () => {
  fc.assert(
    fc.property(fc.uint8Array({ maxLength: 300 }), fc.boolean(), (data, opened) => {
      const tag = opened ? bytes(ascii("ID3"), data) : data;
      sound(readId3v2(tag));
      sound(readId3v1(tag));
      expect(id3v2Length(tag)).toBeGreaterThanOrEqual(0);
    }),
    { numRuns: 500 },
  );
});

it("returns for a good tag that is cut short or has a byte changed", () => {
  fc.assert(
    fc.property(
      written,
      fc.nat(),
      fc.nat(),
      fc.integer({ min: 0, max: 255 }),
      (sample, cut, at, byte) => {
        const tag = tagOf(sample);
        sound(readId3v2(tag.subarray(0, cut % (tag.length + 1))));
        sound(readId3v2(tag.with(at % tag.length, byte)));
      },
    ),
    { numRuns: 500 },
  );
});

it("takes bytes from elsewhere as a picture by how they open, up to the largest kept", () => {
  const jpeg = (length: number) => {
    const bytes = new Uint8Array(new ArrayBuffer(length));
    bytes.set([0xff, 0xd8, 0xff]);
    return bytes;
  };
  expect(pictureFrom(jpeg(16))?.type).toBe("image/jpeg");
  expect(pictureFrom(jpeg(maxPicture))?.bytes.length).toBe(maxPicture);
  expect(pictureFrom(jpeg(maxPicture + 1))).toBeUndefined();
  // A server's error page is not a picture, whatever it was sent as.
  expect(pictureFrom(new TextEncoder().encode("<html>"))).toBeUndefined();
});
