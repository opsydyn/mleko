import { id3v2Length } from "./id3";

// How long a file runs, read from what the file says of itself and never by decoding it:
// a server that has just been sent a file has no decoder, and a table of tracks should
// not need one. As with the tag readers, nothing here throws: any bytes at all give an
// answer, and a file of a kind that is not known, or cut too short to say, gives none.

const u32 = (bytes: Uint8Array, at: number) =>
  bytes[at]! * 0x1000000 + (bytes[at + 1]! << 16) + (bytes[at + 2]! << 8) + bytes[at + 3]!;
const starts = (bytes: Uint8Array, at: number, word: string) =>
  [...word].every((letter, index) => bytes[at + index] === letter.charCodeAt(0));

/**
 * A FLAC file's length: the samples its first block counts, at the rate it gives. An
 * encoder that did not know the count as it wrote says zero, and that file gives none.
 */
function flacSeconds(bytes: Uint8Array): number | undefined {
  // "fLaC", a block header of four bytes, then the stream's own description.
  if (!starts(bytes, 0, "fLaC") || (bytes[4]! & 0x7f) !== 0 || bytes.length < 26) return undefined;
  const at = 8 + 10;
  const rate = (bytes[at]! << 12) | (bytes[at + 1]! << 4) | (bytes[at + 2]! >> 4);
  // Thirty-six bits: the low four of one byte, and the four bytes after it.
  const samples = (bytes[at + 3]! & 0x0f) * 0x100000000 + u32(bytes, at + 4);
  return rate === 0 || samples === 0 ? undefined : samples / rate;
}

/** One frame of MPEG audio, as its four-byte header describes it. */
type Frame = {
  /** How many bytes the frame takes, its header included. */
  readonly bytes: number;
  readonly samples: number;
  readonly rate: number;
  /** Where an encoder's own count of the frames would be, from the frame's start. */
  readonly counted: number;
};

// Kilobits a second, by the header's index: first for MPEG 1, then for MPEG 2 and 2.5,
// each for layers I, II and III.
const bitrates = [
  [
    [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
    [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
    [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  ],
  [
    [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
    [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
    [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
  ],
] as const;
const rates = [44100, 48000, 32000] as const;

/** The frame that starts at `at`, or nothing where what is there is no frame's header. */
export function mpegFrameAt(bytes: Uint8Array, at: number): Frame | undefined {
  if (at + 4 > bytes.length || bytes[at] !== 0xff || (bytes[at + 1]! & 0xe0) !== 0xe0)
    return undefined;
  // Two bits each: 3 is MPEG 1, 2 is MPEG 2, 0 is MPEG 2.5; and 3 is layer I, 1 layer III.
  const version = (bytes[at + 1]! >> 3) & 3;
  const layer = 4 - ((bytes[at + 1]! >> 1) & 3);
  const kilobits = bitrates[version === 3 ? 0 : 1][layer - 1]?.[bytes[at + 2]! >> 4];
  const base = rates[(bytes[at + 2]! >> 2) & 3];
  if (version === 1 || layer === 4 || !kilobits || base === undefined) return undefined;
  const rate = base >> (version === 3 ? 0 : version === 2 ? 1 : 2);
  const padding = (bytes[at + 2]! >> 1) & 1;
  const samples = layer === 1 ? 384 : layer === 3 && version !== 3 ? 576 : 1152;
  const length =
    layer === 1
      ? (Math.floor((12 * kilobits * 1000) / rate) + padding) * 4
      : Math.floor(((samples / 8) * kilobits * 1000) / rate) + padding;
  const mono = bytes[at + 3]! >> 6 === 3;
  // The count follows the header and what a layer III frame says of its two channels.
  const side = version === 3 ? (mono ? 17 : 32) : mono ? 9 : 17;
  return { bytes: length, samples, rate, counted: 4 + side };
}

/** How many frames an encoder said it wrote, in the first of them, where it said. */
function framesCounted(bytes: Uint8Array, at: number, first: Frame): number | undefined {
  const xing = at + first.counted;
  if ((starts(bytes, xing, "Xing") || starts(bytes, xing, "Info")) && xing + 12 <= bytes.length)
    // The first flag says a count of frames follows.
    return (bytes[xing + 7]! & 1) === 1 ? u32(bytes, xing + 8) : undefined;
  // Another encoder's header is always after thirty-two bytes, and counts at its fourteenth.
  const vbri = at + 4 + 32;
  return starts(bytes, vbri, "VBRI") && vbri + 18 <= bytes.length
    ? u32(bytes, vbri + 14)
    : undefined;
}

/** How far to look for the first frame after a file's tag, where a tag is padded with more. */
const searched = 64 * 1024;

/**
 * An MP3's length. Its first frame may say how many frames there are; where it does
 * not, they are walked and counted, each from where the last one ended.
 */
function mp3Seconds(bytes: Uint8Array): number | undefined {
  const from = id3v2Length(bytes.subarray(0, 10));
  for (let at = from; at < Math.min(bytes.length, from + searched); at++) {
    const first = mpegFrameAt(bytes, at);
    // A frame is one that is followed by another: two bytes alone can look like a header.
    if (first === undefined || mpegFrameAt(bytes, at + first.bytes) === undefined) continue;
    const counted = framesCounted(bytes, at, first);
    if (counted !== undefined && counted > 0) return (counted * first.samples) / first.rate;
    let frames = 0;
    let frame: Frame | undefined = first;
    for (let next = at; frame !== undefined; frame = mpegFrameAt(bytes, next)) {
      frames += 1;
      next += frame.bytes;
    }
    return (frames * first.samples) / first.rate;
  }
  return undefined;
}

/** How long a file runs, in seconds, from the whole of its bytes: a FLAC file or an MP3. */
export function secondsIn(bytes: Uint8Array): number | undefined {
  // Sound in another wrapping can hold what looks like an MP3's frames, and is not asked.
  const other =
    starts(bytes, 0, "fLaC") ||
    starts(bytes, 0, "RIFF") ||
    starts(bytes, 0, "OggS") ||
    starts(bytes, 4, "ftyp");
  return flacSeconds(bytes) ?? (other ? undefined : mp3Seconds(bytes));
}
