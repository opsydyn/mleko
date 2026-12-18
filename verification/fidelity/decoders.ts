import { encodedFrames } from "../../packages/audio/src/encoded-frames";

// The two ways a browser can decode a track, side by side (docs/adr/0032, slice 4a): all
// of it at once by `decodeAudioData`, and a frame at a time by WebCodecs' `AudioDecoder`.
// Slice 4a decodes as the audio arrives, and is built only if the two give the same
// samples, or differ in a way that is known and can be put right.

/** Every sample `AudioDecoder` gives for the file's frames, one array per channel. */
async function byFrames(bytes: Uint8Array<ArrayBuffer>, trimmed: boolean) {
  const stream = encodedFrames(bytes);
  if (!stream) throw new Error("Not an MP3 or a FLAC file");
  const parts: Array<Array<Float32Array>> = [];
  let failed: unknown;
  const decoder = new AudioDecoder({
    output: (data) => {
      const planes = Array.from({ length: data.numberOfChannels }, (_, plane) => {
        const out = new Float32Array(data.numberOfFrames);
        data.copyTo(out, { planeIndex: plane, format: "f32-planar" });
        return out;
      });
      parts.push(planes);
      data.close();
    },
    error: (error) => {
      failed = error;
    },
  });
  decoder.configure({
    codec: stream.codec,
    sampleRate: stream.sampleRate,
    numberOfChannels: stream.numberOfChannels,
    ...(stream.description ? { description: stream.description } : {}),
  });
  let timestamp = 0;
  for (const frame of stream.frames) {
    decoder.decode(
      new EncodedAudioChunk({ type: "key", timestamp, data: bytes.subarray(frame.from, frame.to) }),
    );
    timestamp += 1;
  }
  await decoder.flush();
  decoder.close();
  if (failed) throw failed;
  const channels = Array.from({ length: stream.numberOfChannels }, (_, channel) => {
    const length = parts.reduce((sum, planes) => sum + planes[channel]!.length, 0);
    const out = new Float32Array(length);
    let at = 0;
    for (const planes of parts) {
      out.set(planes[channel]!, at);
      at += planes[channel]!.length;
    }
    // Only the track's own samples, where the file says which they are.
    return trimmed && stream.trim
      ? out.subarray(stream.trim.start, stream.trim.start + stream.trim.length)
      : out;
  });
  return { stream, channels };
}

/**
 * Where `b` lines up with `a`: the shift that makes them most alike over their middle,
 * from `-reach` to `reach` samples. A positive shift is samples `b` has before `a`'s.
 */
function lineUp(a: Float32Array, b: Float32Array, reach: number) {
  const from = Math.floor(a.length / 4);
  const to = Math.floor((a.length * 3) / 4);
  let best = { shift: 0, error: Number.POSITIVE_INFINITY };
  for (let shift = -reach; shift <= reach; shift++) {
    let error = 0;
    for (let i = from; i < to; i += 7) error += (a[i]! - (b[i + shift] ?? 0)) ** 2;
    if (error < best.error) best = { shift, error };
  }
  return best.shift;
}

/**
 * A 16-bit sample as `decodeAudioData` gives it, from one `AudioDecoder` gives as the whole
 * number over 32768: a negative one as it is, a positive one times 1/32767 instead.
 */
const asDecodeAudioData = (sample: number) => {
  const whole = Math.round(sample * 32768);
  return whole < 0 ? sample : Math.fround(whole * Math.fround(1 / 32767));
};

/** How alike two runs of samples are once lined up, over all `a` that `b` covers. */
function likeness(a: Float32Array, b: Float32Array, shift: number) {
  let exact = 0;
  let symmetric = 0;
  let remapped = 0;
  let compared = 0;
  let largest = 0;
  for (let i = 0; i < a.length; i++) {
    const other = b[i + shift];
    if (other === undefined) continue;
    compared++;
    const difference = Math.abs(a[i]! - other);
    if (difference === 0) exact++;
    if (Number.isInteger(other * 32768)) symmetric++;
    if (asDecodeAudioData(other) === a[i]) remapped++;
    largest = Math.max(largest, difference);
  }
  return { compared, exact, largest, symmetric, remapped };
}

/**
 * Decodes `file` both ways and says how they differ: their rates and lengths, the shift
 * that lines them up, and how many samples are then the same. `trimmed` cuts the
 * frames' samples to the track's own where the file says which they are.
 */
export async function compareDecoders(file: ArrayBuffer, trimmed: boolean) {
  const bytes = new Uint8Array(file);
  const { stream, channels } = await byFrames(bytes.slice(), trimmed);
  const context = new OfflineAudioContext(stream.numberOfChannels, 1, stream.sampleRate);
  const whole = await context.decodeAudioData(bytes.slice().buffer);
  const reference = Array.from({ length: whole.numberOfChannels }, (_, channel) =>
    whole.getChannelData(channel),
  );
  const shift = lineUp(reference[0]!, channels[0]!, 4096);
  return {
    codec: stream.codec,
    frames: stream.frames.length,
    trim: stream.trim,
    rates: [whole.sampleRate, stream.sampleRate],
    lengths: [whole.length, channels[0]!.length],
    shift,
    channels: reference.map((a, channel) => likeness(a, channels[channel]!, shift)),
  };
}
