import { musicBrainzId, numberOf, pictureFrom, type TrackTags } from "./id3";

// A FLAC file's tags, read from its bytes: the Vorbis comment among the metadata blocks
// that open the file. As with an MP3's tags, nothing here throws: what cannot be read is
// left out, and a file that is not FLAC gives no tags.

const u24 = (bytes: Uint8Array, at: number) =>
  (bytes[at]! << 16) + (bytes[at + 1]! << 8) + bytes[at + 2]!;
// A Vorbis comment's lengths are the one thing in a FLAC file written low byte first.
const u32le = (bytes: Uint8Array, at: number) =>
  bytes[at]! + (bytes[at + 1]! << 8) + (bytes[at + 2]! << 16) + bytes[at + 3]! * 0x1000000;

const u32 = (bytes: Uint8Array, at: number) =>
  bytes[at]! * 0x1000000 + (bytes[at + 1]! << 16) + (bytes[at + 2]! << 8) + bytes[at + 3]!;

/** The contents of each whole block of one kind among those that open the file, in order. */
function blocksOf(bytes: Uint8Array, wanted: number): ReadonlyArray<Uint8Array> {
  // "fLaC", then blocks of a one-byte kind and a three-byte length until one is marked last.
  if (bytes[0] !== 0x66 || bytes[1] !== 0x4c || bytes[2] !== 0x61 || bytes[3] !== 0x43) return [];
  const found: Array<Uint8Array> = [];
  let at = 4;
  while (at + 4 <= bytes.length) {
    const kind = bytes[at]! & 0x7f;
    const length = u24(bytes, at + 1);
    const start = at + 4;
    // A block cut short is passed over, and so is all that would have followed it.
    if (start + length > bytes.length) break;
    if (kind === wanted) found.push(bytes.subarray(start, start + length));
    if ((bytes[at]! & 0x80) !== 0) break;
    at = start + length;
  }
  return found;
}

/** The Vorbis comment block's contents, or nothing where the file has none that is whole. */
const commentBlock = (bytes: Uint8Array) => blocksOf(bytes, 4)[0];

/**
 * The picture in one PICTURE block, and how well it serves as a cover: 0 for a front
 * cover, 1 for a picture of no stated kind, 2 for any other. Nothing where the block is
 * cut short, or what it holds is not a picture to show.
 */
function pictureIn(block: Uint8Array) {
  // What the picture is of, then its type and its description, each after its length.
  if (block.length < 8) return undefined;
  const kind = u32(block, 0);
  const described = 8 + u32(block, 4);
  if (described + 4 > block.length) return undefined;
  // Its width, height, depth and colours, four bytes each, and then its own length.
  const sized = described + 4 + u32(block, described) + 16;
  if (sized + 4 > block.length) return undefined;
  const length = u32(block, sized);
  if (sized + 4 + length > block.length) return undefined;
  // Copied, so that keeping the picture does not keep the whole file it came in.
  const picture = pictureFrom(block.slice(sized + 4, sized + 4 + length));
  return picture === undefined ? undefined : { rank: kind === 3 ? 0 : kind === 0 ? 1 : 2, picture };
}

/** The best of a file's pictures to show as its cover: the first of the best kind it has. */
function coverIn(bytes: Uint8Array) {
  return blocksOf(bytes, 6)
    .map(pictureIn)
    .filter((found) => found !== undefined)
    .toSorted((a, b) => a.rank - b.rank)[0]?.picture;
}

/** Each comment as its name, in upper case, and its value: the first of a name is kept. */
function comments(block: Uint8Array): ReadonlyMap<string, string> {
  const found = new Map<string, string>();
  const utf8 = new TextDecoder("utf-8");
  if (block.length < 8) return found;
  // The software that wrote the file names itself first, and then says how many follow.
  let at = 4 + u32le(block, 0);
  if (at + 4 > block.length) return found;
  const count = u32le(block, at);
  at += 4;
  for (let index = 0; index < count && at + 4 <= block.length; index++) {
    const length = u32le(block, at);
    at += 4;
    if (at + length > block.length) break;
    const text = utf8.decode(block.subarray(at, at + length));
    at += length;
    const equals = text.indexOf("=");
    const value = equals < 0 ? "" : text.slice(equals + 1).trim();
    const name = text.slice(0, Math.max(equals, 0)).toUpperCase();
    if (name !== "" && value !== "" && !found.has(name)) found.set(name, value);
  }
  return found;
}

/**
 * The tags in a FLAC file, given its bytes from the start: title, artist, album, genre,
 * year, the recording's MusicBrainz id, its picture, the album's artist and the track's
 * and disc's numbers. Bytes cut short before the
 * comments end give what was read, and bytes that are not FLAC give no tags.
 */
export function readFlacTags(bytes: Uint8Array): TrackTags {
  const block = commentBlock(bytes);
  const picture = coverIn(bytes);
  const pictured = picture === undefined ? {} : { picture };
  if (block === undefined) return pictured;
  const found = comments(block);
  const year = /^\d{4}/.exec(found.get("DATE") ?? found.get("YEAR") ?? "")?.[0];
  // Taggers write the recording's id under this name, and the track-on-a-release's under another.
  const musicBrainz = musicBrainzId(found.get("MUSICBRAINZ_TRACKID"));
  const text = (name: string, key: "title" | "artist" | "album" | "genre") => {
    const value = found.get(name);
    return value === undefined ? {} : { [key]: value };
  };
  // Taggers do not agree on what to call the album's artist.
  const albumArtist = ["ALBUMARTIST", "ALBUM ARTIST", "ALBUM_ARTIST"]
    .map((name) => found.get(name))
    .find((value) => value !== undefined);
  const trackNumber = numberOf(found.get("TRACKNUMBER"));
  const discNumber = numberOf(found.get("DISCNUMBER"));
  return {
    ...text("TITLE", "title"),
    ...text("ARTIST", "artist"),
    ...text("ALBUM", "album"),
    ...text("GENRE", "genre"),
    ...(year === undefined ? {} : { year }),
    ...(musicBrainz === undefined ? {} : { musicBrainz }),
    ...pictured,
    ...(albumArtist === undefined ? {} : { albumArtist }),
    ...(trackNumber === undefined ? {} : { trackNumber }),
    ...(discNumber === undefined ? {} : { discNumber }),
  };
}
