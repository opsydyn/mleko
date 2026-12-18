import { id3v2Length } from "./id3";
import { mpegFrameAt } from "./length";

// A file cut into the frames its own format is made of, for a decoder that takes one
// frame at a time (docs/adr/0032-listening-like-a-streaming-service.md, slice 4a). As
// with the tag readers, nothing here throws: bytes that are not such a file give none.

/** One frame: where it starts in the file, and where the next begins. */
type EncodedFrame = { readonly from: number; readonly to: number };

/** What a decoder needs to be told before the first frame. */
type EncodedStream = {
  readonly codec: "mp3" | "flac";
  readonly sampleRate: number;
  readonly numberOfChannels: number;
  /** For FLAC, its marker and description block, as WebCodecs asks for them. */
  readonly description?: Uint8Array<ArrayBuffer>;
  readonly frames: ReadonlyArray<EncodedFrame>;
  /**
   * The samples of the decoded frames that are the track, where the file says: an MP3
   * encoder's and decoder's delay before them, and the padding after. Absent where every
   * decoded sample is the track's.
   */
  readonly trim?: { readonly start: number; readonly length: number };
};

const u32 = (bytes: Uint8Array, at: number) =>
  bytes[at]! * 0x1000000 + (bytes[at + 1]! << 16) + (bytes[at + 2]! << 8) + bytes[at + 3]!;

/** How many samples an MP3 decoder gives before the first an encoder wrote. */
const decoderDelay = 529;

/**
 * What an MP3's first frame says of the file, where it is a frame of an encoder's notes
 * ("Xing" or "Info") and not of sound: how many frames of sound follow, and, where a LAME
 * extension follows the notes, the samples of delay the encoder put before the sound and
 * of padding after it.
 */
function notes(bytes: Uint8Array, at: number, counted: number) {
  const xing = at + counted;
  if (!starts(bytes, xing, "Xing") && !starts(bytes, xing, "Info")) return undefined;
  const flags = u32(bytes, xing + 4);
  // Each flag says one more field follows: frames, bytes, a table of 100, a quality.
  const lame =
    xing +
    8 +
    (flags & 1 ? 4 : 0) +
    (flags & 2 ? 4 : 0) +
    (flags & 4 ? 100 : 0) +
    (flags & 8 ? 4 : 0);
  // The delay and padding are twelve bits each, 21 bytes into the extension.
  const gap = lame + 21;
  const named = ["LAME", "Lavc", "Lavf", "GOGO"].some((name) => starts(bytes, lame, name));
  return {
    frames: flags & 1 ? u32(bytes, xing + 8) : undefined,
    delay:
      named && gap + 3 <= bytes.length ? (bytes[gap]! << 4) | (bytes[gap + 1]! >> 4) : undefined,
    padding:
      named && gap + 3 <= bytes.length
        ? ((bytes[gap + 1]! & 0x0f) << 8) | bytes[gap + 2]!
        : undefined,
  };
}

const starts = (bytes: Uint8Array, at: number, word: string) =>
  [...word].every((letter, index) => bytes[at + index] === letter.charCodeAt(0));

/** How far to look for the first frame after a file's tag, where a tag is padded with more. */
const searched = 64 * 1024;

/**
 * An MP3's frames, from the first that is followed by another, each from where the last
 * one ended, to the last whole frame in `bytes`.
 */
function mp3Frames(bytes: Uint8Array): EncodedStream | undefined {
  const from = id3v2Length(bytes.subarray(0, 10));
  for (let at = from; at < Math.min(bytes.length, from + searched); at++) {
    const first = mpegFrameAt(bytes, at);
    // A frame is one that is followed by another: two bytes alone can look like a header.
    if (first === undefined || mpegFrameAt(bytes, at + first.bytes) === undefined) continue;
    const frames: Array<EncodedFrame> = [];
    for (let next = at, frame = mpegFrameAt(bytes, next); frame !== undefined;) {
      if (next + frame.bytes > bytes.length) break;
      frames.push({ from: next, to: next + frame.bytes });
      next += frame.bytes;
      frame = mpegFrameAt(bytes, next);
    }
    // Channel mode 3 is one channel; every other mode is two.
    const numberOfChannels = bytes[at + 3]! >> 6 === 3 ? 1 : 2;
    const said = notes(bytes, at, first.counted);
    if (said === undefined)
      return { codec: "mp3", sampleRate: first.rate, numberOfChannels, frames };
    // A frame of notes decodes to silence that is not the track's, and is left out.
    const sound = frames.slice(1);
    const counted = said.frames ?? sound.length;
    const trim =
      said.delay === undefined || said.padding === undefined
        ? undefined
        : {
            start: said.delay + decoderDelay,
            length: counted * first.samples - said.delay - said.padding,
          };
    return {
      codec: "mp3",
      sampleRate: first.rate,
      numberOfChannels,
      frames: sound,
      ...(trim ? { trim } : {}),
    };
  }
  return undefined;
}

// CRC-8 with the polynomial x^8 + x^2 + x + 1, as a FLAC frame's header ends with.
const crc8Table = Uint8Array.from({ length: 256 }, (_, byte) => {
  let crc = byte;
  for (let bit = 0; bit < 8; bit++) crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : crc << 1;
  return crc;
});
const crc8 = (bytes: Uint8Array, from: number, to: number) => {
  let crc = 0;
  for (let at = from; at < to; at++) crc = crc8Table[crc ^ bytes[at]!]!;
  return crc;
};

/**
 * Whether a FLAC frame starts at `at`: its sync code, a header whose every field is one
 * the format allows, and the header's own checksum. A run of audio can hold the sync
 * code; it will seldom hold all three.
 */
function flacFrameAt(bytes: Uint8Array, at: number): boolean {
  if (at + 6 > bytes.length || bytes[at] !== 0xff || (bytes[at + 1]! & 0xfe) !== 0xf8) return false;
  const blockCode = bytes[at + 2]! >> 4;
  const rateCode = bytes[at + 2]! & 0x0f;
  const channels = bytes[at + 3]! >> 4;
  const depth = (bytes[at + 3]! >> 1) & 7;
  if (blockCode === 0 || rateCode === 15 || channels > 10 || depth === 3 || bytes[at + 3]! & 1)
    return false;
  // The frame's number, in UTF-8's form: as many leading ones as it has bytes.
  const lead = bytes[at + 4]!;
  const length = lead < 0x80 ? 1 : lead < 0xc0 ? 0 : Math.clz32(~(lead << 24));
  if (length === 0 || length > 7) return false;
  let end = at + 4 + length;
  for (let next = at + 5; next < end; next++)
    if (next >= bytes.length || (bytes[next]! & 0xc0) !== 0x80) return false;
  end += blockCode === 6 ? 1 : blockCode === 7 ? 2 : 0;
  end += rateCode === 12 ? 1 : rateCode === 13 || rateCode === 14 ? 2 : 0;
  return end < bytes.length && crc8(bytes, at, end) === bytes[end];
}

/**
 * A FLAC file's frames: after its marker and every metadata block, each from one header
 * to the next, and the last to the end of `bytes`. `description` is the marker and the
 * stream's description block, marked as the last.
 */
function flacFrames(bytes: Uint8Array): EncodedStream | undefined {
  const from = id3v2Length(bytes.subarray(0, 10));
  if (!starts(bytes, from, "fLaC") || bytes.length < from + 42) return undefined;
  // The first block is always the stream's description: 34 bytes after its own header.
  const info = from + 8;
  const sampleRate =
    (bytes[info + 10]! << 12) | (bytes[info + 11]! << 4) | (bytes[info + 12]! >> 4);
  const numberOfChannels = ((bytes[info + 12]! >> 1) & 7) + 1;
  let at = from + 4;
  for (;;) {
    if (at + 4 > bytes.length) return undefined;
    const last = (bytes[at]! & 0x80) !== 0;
    at += 4 + ((bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!);
    if (last) break;
  }
  const heads: Array<number> = [];
  for (let next = at; next < bytes.length - 1; next++)
    if (flacFrameAt(bytes, next)) heads.push(next);
  const frames = heads.map((head, index) => ({ from: head, to: heads[index + 1] ?? bytes.length }));
  const description = new Uint8Array(42);
  description.set(bytes.subarray(from, from + 42));
  description[4] = 0x80;
  return { codec: "flac", sampleRate, numberOfChannels, description, frames };
}

/** The frames of an MP3 or a FLAC file, and what its decoder needs to know of it. */
export const encodedFrames = (bytes: Uint8Array): EncodedStream | undefined =>
  flacFrames(bytes) ?? (starts(bytes, 0, "RIFF") ? undefined : mp3Frames(bytes));
