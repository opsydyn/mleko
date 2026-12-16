import { readFlacTags } from "./flac-tags";
import { id3v2Length, maxTag, readId3v1, readId3v2, type TrackTags } from "./id3";

// A file's tags from the whole of its bytes, with nothing a browser alone has: a server
// that has just been sent a file reads them with this. A page, which has a file it has
// not read, uses `readTags`, which reads only the parts that hold tags.

/**
 * What a file's tags say of it: a FLAC file's comments, or an MP3's ID3v2 tag with what
 * that leaves out taken from its ID3v1 tag. Any bytes at all give an answer, and a file
 * with no tags, or of another kind, gives none.
 */
export function tagsIn(bytes: Uint8Array): TrackTags {
  const flac = readFlacTags(bytes);
  if (Object.keys(flac).length > 0) return flac;
  const length = id3v2Length(bytes.subarray(0, 10));
  const first = length > 0 && length - 10 <= maxTag ? readId3v2(bytes) : {};
  return bytes.length < 128
    ? first
    : { ...readId3v1(bytes.subarray(bytes.length - 128)), ...first };
}

// A picture sent on its own is read as one found in a tag is.
export { pictureFrom } from "./id3";
export { secondsIn } from "./length";
