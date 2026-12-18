import { Cause, Effect, Queue, Stream } from "effect";
import type { arrivingFrames } from "./encoded-frames";

// A track decoded a frame at a time as its bytes arrive, by WebCodecs' AudioDecoder, into
// the samples decodeAudioData gives for the whole file
// (docs/adr/0032-listening-like-a-streaming-service.md, slice 4a). The comparison test
// proved two corrections, and this applies both: a FLAC's positive 16-bit samples are
// mapped as decodeAudioData maps them, and an MP3 is trimmed as its encoder's notes say.

type Arrived = ReturnType<ReturnType<typeof arrivingFrames>["push"]>;
type Head = NonNullable<Arrived["head"]>;
type Frame = Arrived["frames"][number];

/** A track that can be decoded as it arrives: its decoder's setup, and how long it will be. */
type Streamable = {
  readonly head: Head;
  /** How many samples a channel of the track has, trimmed. */
  readonly length: number;
};

/** One run of a track's samples, in order: the next after the last piece's. */
type Piece = { readonly left: Float32Array; readonly right: Float32Array };

/**
 * Whether a file whose head is `head` can be decoded as it arrives, for a deck at `rate`:
 * the track's length, or why not. Only what the comparison test proved is taken: a FLAC of
 * 16 bits that says how long it is, and an MP3 whose notes give its trim. Its samples must
 * be at the deck's own rate, as there is no resampler for pieces yet. Where the file's
 * length in bytes, `total`, is known, an MP3's notes must agree with it.
 */
export function streamable(head: Head, rate: number, total?: number): Streamable | string {
  if (head.sampleRate !== rate) return `its rate, ${head.sampleRate} Hz, is not the deck's`;
  if (head.numberOfChannels > 2) return `it has ${head.numberOfChannels} channels`;
  if (head.codec === "flac") {
    if (head.bitsPerSample !== 16) return `it has ${head.bitsPerSample} bits a sample`;
    if (head.totalSamples === undefined) return "it does not say how long it is";
    return { head, length: head.totalSamples };
  }
  if (head.trim === undefined) return "it has no encoder's notes to trim it by";
  // Tags after the audio, and a little rounding, are allowed for; a file of two joined is not.
  if (
    head.span !== undefined &&
    total !== undefined &&
    Math.abs(total - head.span.from - head.span.bytes) > 4096 + total / 100
  )
    return "its notes do not count all of it";
  return { head, length: head.trim.length };
}

/** A 16-bit sample as decodeAudioData gives it, from the whole number over 32768. */
const asDecodeAudioData = (sample: number) => {
  const whole = Math.round(sample * 32768);
  return whole <= 0 ? sample : Math.fround(whole * Math.fround(1 / 32767));
};

/** The decoder's setup for a head. */
const configOf = (head: Head): AudioDecoderConfig => ({
  codec: head.codec,
  sampleRate: head.sampleRate,
  numberOfChannels: head.numberOfChannels,
  ...(head.description ? { description: head.description } : {}),
});

/** Whether this browser's decoder takes the track, which a browser may refuse. */
export const decodes = (head: Head) =>
  Effect.promise(async () => {
    if (typeof AudioDecoder === "undefined") return false;
    try {
      return (await AudioDecoder.isConfigSupported(configOf(head))).supported === true;
    } catch {
      return false;
    }
  });

/**
 * The samples of `frames`, decoded by one decoder for the whole track, as pieces: each
 * the next after the last, of the track's own samples only, mapped as decodeAudioData maps
 * them. Together they are `length` samples a channel, or fewer where the frames stop short.
 */
export const decodedPieces = <E>(track: Streamable, frames: Stream.Stream<Frame, E>) =>
  Stream.callback<Piece, E | Error>((queue) =>
    Effect.gen(function* () {
      const { head, length } = track;
      const start = head.codec === "mp3" ? head.trim!.start : 0;
      const remap = head.codec === "flac";
      // How many samples a channel the decoder has given so far, before any trim.
      let decoded = 0;
      const decoder = yield* Effect.acquireRelease(
        Effect.sync(
          () =>
            new AudioDecoder({
              output: (data) => {
                // The part of this run that is the track's: from `start`, for `length`.
                const from = Math.max(0, start - decoded);
                const to = Math.min(data.numberOfFrames, start + length - decoded);
                decoded += data.numberOfFrames;
                if (to <= from) return data.close();
                const plane = (index: number) => {
                  const all = new Float32Array(data.numberOfFrames);
                  data.copyTo(all, { planeIndex: index, format: "f32-planar" });
                  const part = all.slice(from, to);
                  if (remap)
                    for (let i = 0; i < part.length; i++) part[i] = asDecodeAudioData(part[i]!);
                  return part;
                };
                const left = plane(0);
                const right = data.numberOfChannels > 1 ? plane(1) : left;
                data.close();
                Queue.offerUnsafe(queue, { left, right });
              },
              error: (error) => Queue.failCauseUnsafe(queue, Cause.fail(error)),
            }),
        ),
        (decoder) =>
          Effect.sync(() => {
            if (decoder.state !== "closed") decoder.close();
          }),
      );
      decoder.configure(configOf(head));
      // Each frame stands alone to the decoder, which carries what an MP3's next frame leans on.
      let index = 0;
      yield* Stream.runForEach(frames, (frame) =>
        Effect.sync(() =>
          decoder.decode(
            new EncodedAudioChunk({ type: "key", timestamp: index++, data: frame.bytes }),
          ),
        ),
      ).pipe(
        Effect.catch((error) => Effect.sync(() => Queue.failCauseUnsafe(queue, Cause.fail(error)))),
      );
      yield* Effect.tryPromise({
        try: () => decoder.flush(),
        catch: (error) => (error instanceof Error ? error : new Error(String(error))),
      });
      Queue.endUnsafe(queue);
    }),
  );
