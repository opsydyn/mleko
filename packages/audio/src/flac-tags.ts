import type { TrackTags } from "./id3";

// A FLAC file's tags, read from its bytes: the Vorbis comment among the metadata blocks
// that open the file. As with an MP3's tags, nothing here throws: what cannot be read is
// left out, and a file that is not FLAC gives no tags.

const u24 = (bytes: Uint8Array, at: number) =>
  (bytes[at]! << 16) + (bytes[at + 1]! << 8) + bytes[at + 2]!;
// A Vorbis comment's lengths are the one thing in a FLAC file written low byte first.
const u32le = (bytes: Uint8Array, at: number) =>
  bytes[at]! + (bytes[at + 1]! << 8) + (bytes[at + 2]! << 16) + bytes[at + 3]! * 0x1000000;

/** The Vorbis comment block's contents, or nothing where the file has none that is whole. */
function commentBlock(bytes: Uint8Array): Uint8Array | undefined {
  // "fLaC", then blocks of a one-byte kind and a three-byte length until one is marked last.
  if (bytes[0] !== 0x66 || bytes[1] !== 0x4c || bytes[2] !== 0x61 || bytes[3] !== 0x43)
    return undefined;
  let at = 4;
  while (at + 4 <= bytes.length) {
    const kind = bytes[at]! & 0x7f;
    const length = u24(bytes, at + 1);
    const start = at + 4;
    if (kind === 4)
      return start + length <= bytes.length ? bytes.subarray(start, start + length) : undefined;
    if ((bytes[at]! & 0x80) !== 0) return undefined;
    at = start + length;
  }
  return undefined;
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

/** A MusicBrainz id is a UUID; anything else under that name is left out. */
export const musicBrainzId = (text: string | undefined) =>
  /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.exec(text?.trim() ?? "")?.[0].toLowerCase();

/**
 * The tags in a FLAC file, given its bytes from the start: title, artist, album, genre,
 * year and the recording's MusicBrainz id. Its picture is not read. Bytes cut short
 * before the comments end give what was read, and bytes that are not FLAC give no tags.
 */
export function readFlacTags(bytes: Uint8Array): TrackTags {
  const block = commentBlock(bytes);
  if (block === undefined) return {};
  const found = comments(block);
  const year = /^\d{4}/.exec(found.get("DATE") ?? found.get("YEAR") ?? "")?.[0];
  // Taggers write the recording's id under this name, and the track-on-a-release's under another.
  const musicBrainz = musicBrainzId(found.get("MUSICBRAINZ_TRACKID"));
  const text = (name: string, key: "title" | "artist" | "album" | "genre") => {
    const value = found.get(name);
    return value === undefined ? {} : { [key]: value };
  };
  return {
    ...text("TITLE", "title"),
    ...text("ARTIST", "artist"),
    ...text("ALBUM", "album"),
    ...text("GENRE", "genre"),
    ...(year === undefined ? {} : { year }),
    ...(musicBrainz === undefined ? {} : { musicBrainz }),
  };
}
