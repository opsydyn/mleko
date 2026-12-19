import { Effect, Stream } from "effect";
import { decodedPieces, streamable } from "../../packages/audio/src/arriving-audio";
import { arrivingFrames, encodedFrames } from "../../packages/audio/src/encoded-frames";
import { resampler } from "../../packages/audio/src/resampler";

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

/**
 * Decodes `file` as the Player will as it arrives, in pieces of `chunk` bytes: cut into
 * frames as they come, decoded by one decoder once the head says the track can be, into
 * pieces. Says how many pieces came, and how many of their samples are decodeAudioData's.
 */
/**
 * A file decoded as it arrives, `chunk` bytes at a time, for a deck at `rate`, against
 * decodeAudioData's whole decode at that rate: how many of its samples are exactly equal,
 * and, for a track resampled, how far apart the two are, in decibels below full scale.
 */
export async function decodeAsItArrives(file: ArrayBuffer, chunk: number, rate?: number) {
  const bytes = new Uint8Array(file);
  const splitter = arrivingFrames();
  let at = 0;
  let head: ReturnType<typeof splitter.push>["head"];
  const early: Array<ReturnType<typeof splitter.push>["frames"][number]> = [];
  const next = () => splitter.push(bytes.slice(at, (at += chunk)));
  while (head === undefined && at < bytes.length) {
    const part = next();
    head = part.head;
    early.push(...part.frames);
  }
  if (head === undefined) throw new Error("No head in the file");
  const deck = rate ?? head.sampleRate;
  const track = streamable(head, deck);
  if (typeof track === "string") throw new Error(`Not streamable: ${track}`);
  const later = Stream.suspend(() =>
    Stream.fromIterable(
      (function* () {
        while (at < bytes.length) yield* next().frames;
        yield* splitter.end().frames;
      })(),
    ),
  );
  const pieces = await Effect.runPromise(
    Stream.runCollect(decodedPieces(track, Stream.concat(Stream.fromIterable(early), later))),
  );
  const context = new OfflineAudioContext(head.numberOfChannels, 1, deck);
  const whole = await context.decodeAudioData(bytes.slice().buffer);
  const sides = (pick: (piece: (typeof pieces)[number]) => Float32Array) => {
    const out = new Float32Array(pieces.reduce((sum, piece) => sum + pick(piece).length, 0));
    let to = 0;
    for (const piece of pieces) {
      out.set(pick(piece), to);
      to += pick(piece).length;
    }
    return out;
  };
  const channels = [sides((piece) => piece.left), sides((piece) => piece.right)];
  const reference = [0, 1].map((channel) =>
    whole.getChannelData(Math.min(channel, whole.numberOfChannels - 1)),
  );
  // Where they differ, by the largest gap and by its root mean square, over what both give.
  const apart = (samples: Float32Array, against: Float32Array) => {
    const shared = Math.min(samples.length, against.length);
    let most = 0;
    let squares = 0;
    for (let i = 0; i < shared; i++) {
      const gap = samples[i]! - against[i]!;
      most = Math.max(most, Math.abs(gap));
      squares += gap * gap;
    }
    const decibels = (value: number) => Math.round(20 * Math.log10(value) * 10) / 10;
    return { most: decibels(most), rms: decibels(Math.sqrt(squares / shared)) };
  };
  // The same, below 15 kHz: both through one low-pass, four of the browser's own filters.
  const below = async (samples: Float32Array<ArrayBuffer>) => {
    const offline = new OfflineAudioContext(1, samples.length, deck);
    const buffer = offline.createBuffer(1, samples.length, deck);
    buffer.copyToChannel(samples, 0);
    let node: AudioNode = Object.assign(offline.createBufferSource(), { buffer });
    const source = node as AudioBufferSourceNode;
    for (let pass = 0; pass < 4; pass++) {
      const filter = offline.createBiquadFilter();
      filter.frequency.value = 15000;
      node = node.connect(filter);
    }
    node.connect(offline.destination);
    source.start();
    return (await offline.startRendering()).getChannelData(0);
  };
  const inBand = await Promise.all(
    channels.map(async (samples, channel) =>
      apart(await below(samples), await below(reference[channel]!)),
    ),
  );
  return {
    pieces: pieces.length,
    length: track.length,
    inBand,
    lengths: [whole.length, channels[0]!.length],
    apart: channels.map((samples, channel) => apart(samples, reference[channel]!)),
    exact: channels.map(
      (samples, channel) => samples.filter((sample, i) => sample === reference[channel]![i]).length,
    ),
  };
}

/**
 * What the streaming resampler costs where it runs, in ms a second of audio: `seconds` of a
 * 48 kHz track to 44.1 kHz, in pieces of an MP3 frame's 1,152 samples, timed `runs` times
 * (docs/adr/0033-audio-at-the-devices-rate.md, step 5). The signal does not matter to the
 * cost; two tones keep the two sides apart.
 */
export function resamplerCost(seconds: number, stereo: boolean, runs = 5) {
  const from = 48000;
  const size = 1152;
  const length = seconds * from;
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    left[i] = Math.sin((2 * Math.PI * 440 * i) / from) / 2;
    right[i] = Math.sin((2 * Math.PI * 660 * i) / from) / 2;
  }
  const costs: Array<number> = [];
  let longest = 0;
  for (let run = 0; run < runs; run++) {
    const resampling = resampler(from, 44100)!;
    const start = performance.now();
    for (let at = 0; at < length; at += size) {
      const began = performance.now();
      const one = left.subarray(at, at + size);
      resampling.push({ left: one, right: stereo ? right.subarray(at, at + size) : one });
      longest = Math.max(longest, performance.now() - began);
    }
    resampling.end();
    costs.push((performance.now() - start) / seconds);
  }
  costs.sort((a, b) => a - b);
  return { perSecond: costs[costs.length >> 1]!, costs, longest };
}
