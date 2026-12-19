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
  readonly description?: Uint8Array<ArrayBufferLike>;
  /** For FLAC, the bits of each sample, and how many samples a channel has, where it says. */
  readonly bitsPerSample?: number;
  readonly totalSamples?: number;
  /**
   * For an MP3 whose notes say so: where its notes frame starts in the file, and how many
   * bytes the notes count from there. A file whose length disagrees was not encoded as one,
   * and its notes cannot be trusted to trim it.
   */
  readonly span?: { readonly from: number; readonly bytes: number };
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
    bytes: flags & 2 ? u32(bytes, xing + 8 + (flags & 1 ? 4 : 0)) : undefined,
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
      ...(said.bytes === undefined ? {} : { span: { from: at, bytes: said.bytes } }),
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
 * What a FLAC's description block says of it, read from `from`, its marker, once all 42
 * bytes of the marker and the block have come. `description` is the two, with the block
 * marked as the last, as WebCodecs asks for them.
 */
function flacInfo(bytes: Uint8Array, from: number) {
  // The first block is always the stream's description: 34 bytes after its own header.
  const info = from + 8;
  const sampleRate =
    (bytes[info + 10]! << 12) | (bytes[info + 11]! << 4) | (bytes[info + 12]! >> 4);
  const numberOfChannels = ((bytes[info + 12]! >> 1) & 7) + 1;
  const bitsPerSample = (((bytes[info + 12]! & 1) << 4) | (bytes[info + 13]! >> 4)) + 1;
  // Thirty-six bits; none means the encoder did not know.
  const total = (bytes[info + 13]! & 0x0f) * 2 ** 32 + u32(bytes, info + 14);
  const description = new Uint8Array(42);
  description.set(bytes.subarray(from, from + 42));
  description[4] = 0x80;
  return {
    codec: "flac" as const,
    sampleRate,
    numberOfChannels,
    description,
    bitsPerSample,
    ...(total > 0 ? { totalSamples: total } : {}),
  };
}

/** Where a FLAC's frames start: after every metadata block, once all their headers have come. */
function flacAudio(bytes: Uint8Array, from: number) {
  let at = from + 4;
  for (;;) {
    if (at + 4 > bytes.length) return undefined;
    const last = (bytes[at]! & 0x80) !== 0;
    at += 4 + ((bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!);
    if (last) return at;
  }
}

/**
 * A FLAC file's frames: after its marker and every metadata block, each from one header
 * to the next, and the last to the end of `bytes`. `description` is the marker and the
 * stream's description block, marked as the last.
 */
function flacFrames(bytes: Uint8Array): EncodedStream | undefined {
  const from = id3v2Length(bytes.subarray(0, 10));
  if (!starts(bytes, from, "fLaC") || bytes.length < from + 42) return undefined;
  const at = flacAudio(bytes, from);
  if (at === undefined) return undefined;
  const heads: Array<number> = [];
  for (let next = at; next < bytes.length - 1; next++)
    if (flacFrameAt(bytes, next)) heads.push(next);
  const frames = heads.map((head, index) => ({ from: head, to: heads[index + 1] ?? bytes.length }));
  return { ...flacInfo(bytes, from), frames };
}

/** The frames of an MP3 or a FLAC file, and what its decoder needs to know of it. */
export const encodedFrames = (bytes: Uint8Array): EncodedStream | undefined =>
  flacFrames(bytes) ?? (starts(bytes, 0, "RIFF") ? undefined : mp3Frames(bytes));

/** One frame as it arrives: where it was in the file, and its own bytes. */
type ArrivedFrame = EncodedFrame & { readonly bytes: Uint8Array<ArrayBuffer> };

/** What a decoder needs to be told before the first frame, as `EncodedStream` says. */
type EncodedHead = Omit<EncodedStream, "frames">;

/** What the bytes so far have given: the head once it is known, and the frames now whole. */
type Arrived = { readonly head?: EncodedHead; readonly frames: ReadonlyArray<ArrivedFrame> };

/** The longest a FLAC frame's header can be, its checksum included. */
const longestFlacHeader = 16;

/** Where a file's sound starts, and how, once enough of it has come to say for certain. */
type Found =
  | { readonly kind: "flac"; readonly head: EncodedHead; readonly audio: number }
  | {
      readonly kind: "mp3";
      readonly head: EncodedHead;
      readonly sound: number;
      /** The notes' count of frames of sound, and their delay and padding, where they give them. */
      readonly said?: ReturnType<typeof notes>;
      readonly samples: number;
    };

/**
 * What `bytes`, the first of a file, say of it: where its sound starts, or that they are
 * no such file, or nothing yet, where the bytes still to come could change the answer.
 * It decides only as the whole file would, so `encodedFrames` agrees with it.
 */
function found(bytes: Uint8Array): Found | "none" | "wait" {
  if (bytes.length < 10) return "wait";
  const from = id3v2Length(bytes.subarray(0, 10));
  if (bytes.length < from + 4) return "wait";
  if (starts(bytes, from, "fLaC")) {
    // Decided here only once all of its description has come; the whole file decides it.
    const flac = bytes.length < from + 42 ? undefined : flacHead(bytes, from);
    return flac ?? "wait";
  }
  if (starts(bytes, 0, "RIFF")) return "none";
  for (let at = from; at < from + searched; at++) {
    if (at + 4 > bytes.length) return "wait";
    const first = mpegFrameAt(bytes, at);
    if (first === undefined) continue;
    if (at + first.bytes + 4 > bytes.length) return "wait";
    if (mpegFrameAt(bytes, at + first.bytes) === undefined) continue;
    const numberOfChannels = bytes[at + 3]! >> 6 === 3 ? 1 : 2;
    const said = notes(bytes, at, first.counted);
    // Where the notes count the frames, the trim is known before any of them has come.
    const early = said?.frames === undefined ? undefined : mp3Trim(said, 0, first.samples);
    const head = {
      codec: "mp3" as const,
      sampleRate: first.rate,
      numberOfChannels,
      ...(early ? { trim: early } : {}),
      ...(said?.bytes === undefined ? {} : { span: { from: at, bytes: said.bytes } }),
    };
    return said === undefined
      ? { kind: "mp3", head, sound: at, samples: first.samples }
      : { kind: "mp3", head, sound: at + first.bytes, said, samples: first.samples };
  }
  return "none";
}

/** What a file is, as its own head says: its codec, its rate, and for FLAC its bits. */
export type SourceFormat = Pick<EncodedHead, "codec" | "sampleRate" | "bitsPerSample">;

/**
 * What a file is, from its opening bytes, or nothing where they are not an MP3's or a
 * FLAC's, or say too little yet.
 */
export function sourceFormat(bytes: Uint8Array): SourceFormat | undefined {
  const known = found(bytes);
  if (typeof known === "string") return undefined;
  const { codec, sampleRate, bitsPerSample } = known.head;
  return { codec, sampleRate, ...(bitsPerSample === undefined ? {} : { bitsPerSample }) };
}

/** A FLAC's head and where its frames start, once every metadata block's header has come. */
function flacHead(bytes: Uint8Array, from: number): Found | undefined {
  const audio = flacAudio(bytes, from);
  return audio === undefined ? undefined : { kind: "flac", head: flacInfo(bytes, from), audio };
}

/** An MP3's trim, from what its notes said and how many frames of sound there were. */
const mp3Trim = (said: ReturnType<typeof notes>, frames: number, samples: number) =>
  said?.delay === undefined || said.padding === undefined
    ? undefined
    : {
        start: said.delay + decoderDelay,
        length: (said.frames ?? frames) * samples - said.delay - said.padding,
      };

/**
 * Cuts a file into its frames as its bytes arrive: `push` each piece as it comes, and
 * `end` once there are no more. Each gives the frames that became whole with it, and the
 * head once it is known; `end` gives the head again, with an MP3's trim where only the
 * count of its frames could say it. However the file is cut into pieces, the frames, the
 * head and the trim are those `encodedFrames` gives for the whole of it.
 */
export function arrivingFrames() {
  // The bytes not yet given as frames, from `base` in the file. Until the file's head is
  // found, all of them are kept: at the end, the whole file can still be asked.
  let held = new Uint8Array(0);
  let base = 0;
  let decided: Found | "none" | undefined;
  // MP3: where the next frame starts, and whether one that could not be a frame was met.
  let next = 0;
  let stopped = false;
  let soundFrames = 0;
  // FLAC: where the next header may be looked for, and where the frame now open began.
  let scan = 0;
  let open: number | undefined;

  const take = (from: number, to: number): ArrivedFrame => ({
    from,
    to,
    bytes: held.slice(from - base, to - base),
  });
  /**
   * Lets go of every byte before `from`, which no frame still to come can need. Where
   * `from` is past what has come, as a FLAC's first frame can be past its padding, it
   * lets go of what has come and no more, so `base` stays where the bytes are.
   */
  const keep = (from: number) => {
    const to = Math.min(from, base + held.length);
    if (to <= base) return;
    held = held.slice(to - base);
    base = to;
  };
  const headNow = (): EncodedHead | undefined =>
    decided === undefined || decided === "none" ? undefined : decided.head;

  /** The frames that are whole now, as far as bytes up to `last` can say; all, at the end. */
  function frames(ended: boolean): Array<ArrivedFrame> {
    const out: Array<ArrivedFrame> = [];
    const last = base + held.length;
    if (decided === undefined || decided === "none") return out;
    if (decided.kind === "mp3") {
      for (;;) {
        if (stopped || next + 4 > last) break;
        const frame = mpegFrameAt(held, next - base);
        if (frame === undefined) {
          stopped = true;
          break;
        }
        if (next + frame.bytes > last) break;
        out.push(take(next, next + frame.bytes));
        soundFrames += 1;
        next += frame.bytes;
      }
      keep(next);
      return out;
    }
    if (scan < decided.audio) scan = decided.audio;
    // A header is looked for only where all of it has come, or at the end, where there is no more.
    for (; scan < last - 1; scan++) {
      if (!ended && scan + longestFlacHeader > last) break;
      if (!flacFrameAt(held, scan - base)) continue;
      if (open !== undefined) out.push(take(open, scan));
      open = scan;
    }
    if (ended && open !== undefined && open < last) {
      out.push(take(open, last));
      open = undefined;
    }
    keep(Math.min(open ?? scan, scan));
    return out;
  }

  return {
    push(piece: Uint8Array): Arrived {
      const joined = new Uint8Array(held.length + piece.length);
      joined.set(held);
      joined.set(piece, held.length);
      held = joined;
      if (decided === undefined) {
        const now = found(held);
        if (now !== "wait") decided = now;
        if (now !== "wait" && now !== "none" && now.kind === "mp3") next = now.sound;
      }
      const head = headNow();
      return { ...(head ? { head } : {}), frames: frames(false) };
    },
    end(): Arrived {
      if (decided === undefined) {
        // The file ended before it could be placed: the whole of it is asked, as it is.
        const whole = encodedFrames(held);
        decided = "none";
        if (whole === undefined) return { frames: [] };
        const { frames: all, ...head } = whole;
        return { head, frames: all.map((frame) => take(frame.from, frame.to)) };
      }
      const out = frames(true);
      const head = headNow();
      if (head === undefined || decided === "none") return { frames: out };
      const trim =
        decided.kind === "mp3" ? mp3Trim(decided.said, soundFrames, decided.samples) : undefined;
      return { head: { ...head, ...(trim ? { trim } : {}) }, frames: out };
    },
  };
}
