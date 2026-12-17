import { genreOf, id3Genres } from "./genres";

// An MP3's tags, read from its bytes. No browser hands these over, so they are read
// here: the ID3v2 tag at a file's start, in its three versions, and the ID3v1 tag in
// its last 128 bytes. Tags are written by every sort of software and are often wrong
// in small ways, so nothing here throws: what cannot be read is left out, and what was
// read before a tag went wrong is kept.

/** A MusicBrainz id is a UUID; anything else under that name is left out. */
export const musicBrainzId = (text: string | undefined) =>
  /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.exec(text?.trim() ?? "")?.[0].toLowerCase();

type PictureType = "image/jpeg" | "image/png" | "image/gif" | "image/webp";
interface Picture {
  /** What the bytes are, going by the bytes and not by what the tag called them. */
  readonly type: PictureType;
  readonly bytes: Uint8Array<ArrayBuffer>;
}
/** What a track's tags say of it. A field the tags do not have is left out. */
export interface TrackTags {
  readonly title?: string;
  readonly artist?: string;
  readonly album?: string;
  /** The genre by name, never by number. */
  readonly genre?: string;
  /** Four digits. */
  readonly year?: string;
  /** The recording's id at MusicBrainz, which names it wherever the file is kept. */
  readonly musicBrainz?: string;
  readonly picture?: Picture;
  /** Who the album is by, where that is not who each track is by: a compilation's, say. */
  readonly albumArtist?: string;
  /** Where the track comes on its disc, counting from one. */
  readonly trackNumber?: number;
  /** Which of an album's discs the track is on, counting from one. */
  readonly discNumber?: number;
}

/**
 * A track's or a disc's number as a tag writes it: `3`, `03` or `3/12`, the number
 * before any count of them all. Nothing else, and no number below one, is a number.
 */
export const numberOf = (text: string | undefined) => {
  const found = /^\s*(\d{1,4})\s*(?:\/.*)?$/.exec(text ?? "")?.[1];
  const number = Number(found);
  return found === undefined || number < 1 ? undefined : number;
};

/** The largest ID3v2 tag that is read, header aside. A larger one is passed over whole. */
export const maxTag = 16 * 1024 * 1024;
/** The largest picture that is kept. A larger one is passed over. */
export const maxPicture = 10 * 1024 * 1024;

const u32 = (bytes: Uint8Array, at: number) =>
  bytes[at]! * 0x1000000 + (bytes[at + 1]! << 16) + (bytes[at + 2]! << 8) + bytes[at + 3]!;
const u24 = (bytes: Uint8Array, at: number) =>
  (bytes[at]! << 16) + (bytes[at + 1]! << 8) + bytes[at + 2]!;
// Four bytes of seven bits each, so that no byte of a size can look like audio.
const isSynchsafe = (bytes: Uint8Array, at: number) =>
  ((bytes[at]! | bytes[at + 1]! | bytes[at + 2]! | bytes[at + 3]!) & 0x80) === 0;
const synchsafe = (bytes: Uint8Array, at: number) =>
  (bytes[at]! << 21) + (bytes[at + 1]! << 14) + (bytes[at + 2]! << 7) + bytes[at + 3]!;

interface Header {
  readonly version: 2 | 3 | 4;
  readonly flags: number;
  /** The tag's length after its ten-byte header, as the header gives it. */
  readonly size: number;
}
function header(bytes: Uint8Array): Header | undefined {
  if (bytes.length < 10) return undefined;
  if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return undefined;
  const version = bytes[3];
  if (version !== 2 && version !== 3 && version !== 4) return undefined;
  if (!isSynchsafe(bytes, 6)) return undefined;
  return { version, flags: bytes[5]!, size: synchsafe(bytes, 6) };
}

/**
 * How many bytes of a file its ID3v2 tag takes, from the file's first ten: the header,
 * the tag, and a 2.4 tag's footer if it has one. Zero where there is no such tag.
 */
export function id3v2Length(first: Uint8Array): number {
  const found = header(first);
  if (!found) return 0;
  const footer = found.version === 4 && (found.flags & 0x10) !== 0 ? 10 : 0;
  return 10 + found.size + footer;
}

/**
 * Undoes unsynchronisation: a zero written after every 0xFF, so that nothing in a tag
 * could be taken for the start of audio, is taken out again.
 */
export function resynchronised(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes.length);
  let length = 0;
  for (let at = 0; at < bytes.length; at++) {
    out[length++] = bytes[at]!;
    if (bytes[at] === 0xff && bytes[at + 1] === 0) at++;
  }
  return out.subarray(0, length);
}

// Made when first needed: a Worker may make nothing of the kind while it is loading.
const made = new Map<string, TextDecoder>();
function decoder(label: string) {
  // A mark at the start of UTF-16 is read here, not by the decoder; UTF-8's is its own to drop.
  const found = made.get(label) ?? new TextDecoder(label, { ignoreBOM: label === "utf-16le" });
  made.set(label, found);
  return found;
}
const decoders = {
  // Encoding 0 is called ISO-8859-1, and what is found in it is Windows-1252.
  latin: { decode: (bytes: Uint8Array) => decoder("windows-1252").decode(bytes) },
  utf16le: { decode: (bytes: Uint8Array) => decoder("utf-16le").decode(bytes) },
  // Not every runtime reads UTF-16 high byte first, so each pair is turned round and
  // read low byte first.
  utf16be: {
    decode: (bytes: Uint8Array) =>
      decoder("utf-16le").decode(bytes.map((_, at) => bytes[at ^ 1] ?? 0)),
  },
  utf8: { decode: (bytes: Uint8Array) => decoder("utf-8").decode(bytes) },
};
const even = (bytes: Uint8Array) => bytes.subarray(0, bytes.length - (bytes.length % 2));
/** Text in one of the tag's four encodings, or nothing for an encoding it has no number for. */
function decoded(encoding: number, bytes: Uint8Array): string | undefined {
  if (encoding === 0) return decoders.latin.decode(bytes);
  if (encoding === 3) return decoders.utf8.decode(bytes);
  if (encoding === 2) return decoders.utf16be.decode(even(bytes));
  if (encoding !== 1) return undefined;
  // UTF-16 says which way round it is with a mark; without one it is little-endian.
  if (bytes[0] === 0xfe && bytes[1] === 0xff)
    return decoders.utf16be.decode(even(bytes.subarray(2)));
  const marked = bytes[0] === 0xff && bytes[1] === 0xfe;
  return decoders.utf16le.decode(even(bytes.subarray(marked ? 2 : 0)));
}
/** A text frame's whole text: several values, in 2.4, with a NUL between them. */
const textOf = (data: Uint8Array) =>
  data.length < 1 ? undefined : decoded(data[0]!, data.subarray(1));
/** A text frame's first value with something in it. */
function firstOf(data: Uint8Array): string | undefined {
  for (const value of textOf(data)?.split("\0") ?? []) {
    const trimmed = value.trim();
    if (trimmed !== "") return trimmed;
  }
  return undefined;
}
const yearOf = (data: Uint8Array) => /^\d{4}/.exec(firstOf(data) ?? "")?.[0];

const starts = (bytes: Uint8Array, at: number, ...with_: ReadonlyArray<number>) =>
  with_.every((byte, index) => bytes[at + index] === byte);
/** What a picture is, by how its bytes open. Anything else is not a picture to show. */
function sniffed(bytes: Uint8Array): PictureType | undefined {
  if (starts(bytes, 0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(bytes, 0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (starts(bytes, 0, 0x47, 0x49, 0x46, 0x38)) return "image/gif";
  if (starts(bytes, 0, 0x52, 0x49, 0x46, 0x46) && starts(bytes, 8, 0x57, 0x45, 0x42, 0x50))
    return "image/webp";
  return undefined;
}

/**
 * Bytes from elsewhere, such as a music server's cover, as a track's picture: taken only
 * where they open as a picture and are no larger than one read from a tag may be.
 */
export function pictureFrom(bytes: Uint8Array<ArrayBuffer>): Picture | undefined {
  const type = sniffed(bytes);
  return type === undefined || bytes.length > maxPicture ? undefined : { type, bytes };
}

interface Found {
  /** 0 for a front cover, 1 for a picture of no stated kind, 2 for any other. */
  readonly rank: number;
  readonly picture: Picture;
}
const rankOf = (kind: number) => (kind === 3 ? 0 : kind === 0 ? 1 : 2);
// Where a description ends: at a zero, or in UTF-16 at two that start on an even byte.
function afterText(data: Uint8Array, from: number, encoding: number): number | undefined {
  if (encoding === 0 || encoding === 3) {
    const end = data.indexOf(0, from);
    return end < 0 ? undefined : end + 1;
  }
  if (encoding !== 1 && encoding !== 2) return undefined;
  for (let at = from; at + 1 < data.length; at += 2) {
    if (data[at] === 0 && data[at + 1] === 0) return at + 2;
  }
  return undefined;
}
/**
 * The picture in an `APIC` frame, or in 2.2's `PIC`, whose format is three letters and
 * not a MIME type ending in a zero.
 */
function pictureOf(data: Uint8Array, legacy: boolean): Found | undefined {
  if (data.length < 6) return undefined;
  const encoding = data[0]!;
  const mimeEnd = legacy ? 4 : data.indexOf(0, 1);
  if (mimeEnd < 0) return undefined;
  // "-->" says the data is an address to fetch the picture from. A file is not to be
  // allowed to make the page fetch anything, so such a picture is never followed.
  if (starts(data, 1, 0x2d, 0x2d, 0x3e)) return undefined;
  const kindAt = legacy ? mimeEnd : mimeEnd + 1;
  const start = afterText(data, kindAt + 1, encoding);
  if (start === undefined || kindAt >= data.length) return undefined;
  const image = data.subarray(start);
  const type = sniffed(image);
  if (!type || image.length > maxPicture) return undefined;
  // Copied, so that keeping the picture does not keep the whole tag it came in.
  return { rank: rankOf(data[kindAt]!), picture: { type, bytes: image.slice() } };
}

const isId = (bytes: Uint8Array, at: number, length: number) => {
  for (let index = 0; index < length; index++) {
    const byte = bytes[at + index]!;
    const letter = byte >= 0x41 && byte <= 0x5a;
    const digit = byte >= 0x30 && byte <= 0x39;
    if (!letter && !digit) return false;
  }
  return true;
};
// Whether a frame, padding or the tag's end is at `at`: where a frame that was sized
// rightly would leave the reader.
const landsWell = (body: Uint8Array, at: number) =>
  at === body.length ||
  (at < body.length && (body[at] === 0 || (at + 10 <= body.length && isId(body, at, 4))));
// A 2.4 frame's size is synchsafe. Old versions of iTunes wrote it plainly, so where
// the two readings differ, the one that lands on something is believed.
function sizeV4(body: Uint8Array, at: number): number {
  const plain = u32(body, at + 4);
  if (!isSynchsafe(body, at + 4)) return plain;
  const safe = synchsafe(body, at + 4);
  if (safe === plain || landsWell(body, at + 10 + safe)) return safe;
  return landsWell(body, at + 10 + plain) ? plain : safe;
}

// The frames that are read, under both their four-letter and their 2.2 names.
type Field = "title" | "artist" | "album" | "albumArtist";
const fields: Readonly<Record<string, Field>> = {
  TIT2: "title",
  TT2: "title",
  TPE1: "artist",
  TP1: "artist",
  TALB: "album",
  TAL: "album",
  TPE2: "albumArtist",
  TP2: "albumArtist",
};
type Numbered = "trackNumber" | "discNumber";
const numbered: Readonly<Record<string, Numbered>> = {
  TRCK: "trackNumber",
  TRK: "trackNumber",
  TPOS: "discNumber",
  TPA: "discNumber",
};
const genres = new Set(["TCON", "TCO"]);
const years = new Set(["TYER", "TYE", "TDRC"]);

// MusicBrainz's taggers write a recording's id as a file identifier under this owner.
const musicBrainzOwner = "http://musicbrainz.org";
/** The recording's MusicBrainz id in a `UFID` frame, or nothing for another owner's. */
function recordingOf(data: Uint8Array): string | undefined {
  const end = data.indexOf(0);
  if (end < 0 || decoders.latin.decode(data.subarray(0, end)) !== musicBrainzOwner)
    return undefined;
  return musicBrainzId(decoders.latin.decode(data.subarray(end + 1)));
}

interface Reading {
  title?: string | undefined;
  artist?: string | undefined;
  album?: string | undefined;
  genre?: string | undefined;
  year?: string | undefined;
  musicBrainz?: string | undefined;
  albumArtist?: string | undefined;
  trackNumber?: number | undefined;
  discNumber?: number | undefined;
  found?: Found | undefined;
}
// The first of each field is kept, and the best of the pictures.
function take(reading: Reading, id: string, data: Uint8Array) {
  const field = fields[id];
  const number = numbered[id];
  if (field) reading[field] ??= firstOf(data);
  else if (number) reading[number] ??= numberOf(firstOf(data));
  else if (genres.has(id)) reading.genre ??= genreOf(textOf(data) ?? "");
  else if (years.has(id)) reading.year ??= yearOf(data);
  else if (id === "UFID" || id === "UFI") reading.musicBrainz ??= recordingOf(data);
  else if (id === "APIC" || id === "PIC") {
    const found = pictureOf(data, id === "PIC");
    if (found && (!reading.found || found.rank < reading.found.rank)) reading.found = found;
  }
}

// A frame's data without what its flags say was put round it, or nothing for a frame
// that is compressed or encrypted and so cannot be read here.
function unwrapped(version: 3 | 4, flags: number, tagUnsync: boolean, data: Uint8Array) {
  if (version === 3) {
    if ((flags & 0xc0) !== 0) return undefined;
    return data.subarray((flags & 0x20) !== 0 ? 1 : 0);
  }
  if ((flags & 0x0c) !== 0) return undefined;
  // A byte naming the frame's group, then four giving its length before any of this.
  const skip = ((flags & 0x40) !== 0 ? 1 : 0) + ((flags & 0x01) !== 0 ? 4 : 0);
  const inner = data.subarray(skip);
  return (flags & 0x02) !== 0 || tagUnsync ? resynchronised(inner) : inner;
}

function tagsOf(reading: Reading): TrackTags {
  const { title, artist, album, genre, year, musicBrainz, found } = reading;
  const { albumArtist, trackNumber, discNumber } = reading;
  return {
    ...(title === undefined ? {} : { title }),
    ...(artist === undefined ? {} : { artist }),
    ...(album === undefined ? {} : { album }),
    ...(genre === undefined ? {} : { genre }),
    ...(year === undefined ? {} : { year }),
    ...(musicBrainz === undefined ? {} : { musicBrainz }),
    ...(found === undefined ? {} : { picture: found.picture }),
    ...(albumArtist === undefined ? {} : { albumArtist }),
    ...(trackNumber === undefined ? {} : { trackNumber }),
    ...(discNumber === undefined ? {} : { discNumber }),
  };
}

/**
 * The tags in an ID3v2 tag, given the file's bytes from its start: versions 2.2, 2.3
 * and 2.4. Bytes past the tag's end are ignored, and a tag cut short is read as far as
 * it goes. Any bytes at all give an answer, and bytes with no such tag give no tags.
 */
export function readId3v2(bytes: Uint8Array): TrackTags {
  const found = header(bytes);
  if (!found || found.size > maxTag) return {};
  const { version, flags } = found;
  // 2.2 set this bit aside for a compression it never defined: such a tag is passed over.
  if (version === 2 && (flags & 0x40) !== 0) return {};
  const unsync = (flags & 0x80) !== 0;
  const raw = bytes.subarray(10, Math.min(bytes.length, 10 + found.size));
  // Before 2.4 the scheme was applied to the tag as one; in 2.4, to each frame.
  const body = unsync && version < 4 ? resynchronised(raw) : raw;
  const extended = version !== 2 && (flags & 0x40) !== 0 && body.length >= 4;
  // 2.3 gives the extended header's size without the four bytes that give it.
  let at = !extended ? 0 : version === 3 ? 4 + u32(body, 0) : synchsafe(body, 0);
  const idLength = version === 2 ? 3 : 4;
  const headLength = version === 2 ? 6 : 10;
  const reading: Reading = {};
  while (at + headLength <= body.length && isId(body, at, idLength)) {
    const size =
      version === 2 ? u24(body, at + 3) : version === 3 ? u32(body, at + 4) : sizeV4(body, at);
    const start = at + headLength;
    if (size === 0 || start + size > body.length) break;
    const id = String.fromCharCode(...body.subarray(at, at + idLength));
    const whole = body.subarray(start, start + size);
    const data = version === 2 ? whole : unwrapped(version, body[at + 9]!, unsync, whole);
    if (data) take(reading, id, data);
    at = start + size;
  }
  return tagsOf(reading);
}

const fixed = (bytes: Uint8Array, at: number, length: number) => {
  const text = decoders.latin
    .decode(bytes.subarray(at, at + length))
    .split("\0")[0]!
    .trim();
  return text === "" ? undefined : text;
};
/**
 * The tags in an ID3v1 tag, given a file's last 128 bytes: fixed fields in one-byte
 * text, and the genre as a number. It is read to fill in what an ID3v2 tag left out.
 * Version 1.1 gives the comment's last byte to the track's number, after a zero.
 */
export function readId3v1(last: Uint8Array): TrackTags {
  if (last.length !== 128 || !starts(last, 0, 0x54, 0x41, 0x47)) return {};
  const year = /^\d{4}$/.exec(fixed(last, 93, 4) ?? "")?.[0];
  return tagsOf({
    title: fixed(last, 3, 30),
    artist: fixed(last, 33, 30),
    album: fixed(last, 63, 30),
    year,
    genre: id3Genres[last[127]!],
    trackNumber: last[125] === 0 && last[126] !== 0 ? last[126] : undefined,
  });
}
