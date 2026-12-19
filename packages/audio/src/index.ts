import { fftWindow } from "./fft-window";

/** 48 kHz stereo PCM and 60 Hz fixed frames. Outputs are reused until the next update. */
export interface Signals {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly spectrumLeft: Float32Array;
  readonly spectrumRight: Float32Array;
  readonly immediate: Float64Array;
  readonly attenuated: Float64Array;
  readonly bassAtt: number;
  readonly volume: number;
}
export function fillFixture(frame: number, pcm: Float32Array) {
  for (let i = 0; i < 800; i++) {
    const time = (frame * 800 + i) / 48000;
    const gain = frame < 30 ? 0.3 : frame < 78 ? 0.9 : frame === 78 && i < 400 ? 1 : 0;
    pcm[2 * i] =
      gain *
      (0.7 * Math.sin(2 * Math.PI * 110 * time) + 0.12 * Math.sin(2 * Math.PI * 5100 * time));
    pcm[2 * i + 1] = gain * 0.6 * Math.sin(2 * Math.PI * 165 * time);
  }
}

// Coarse-to-fine alignment over a 96-sample margin. Keep the previous aligned
// window for each channel so line positions remain stable across audio blocks.
function aligner() {
  const pyramid = () => Array.from({ length: 6 }, (_, i) => new Float32Array(576 >> i));
  const last = pyramid(),
    next = pyramid();
  const weights = next.map((_, level) =>
    Float32Array.from({ length: 480 >> level }, (_, i) => {
      const count = 480 >> level;
      return Math.min(1, Math.max(0, (10 * Math.min(i, count - 1 - i)) / count - 3.2));
    }),
  );
  function downsample(layers: Float32Array[]) {
    for (let i = 1; i < 6; i++) {
      const lo = layers[i]!,
        hi = layers[i - 1]!;
      for (let j = 0; j < lo.length; j++) lo[j] = (hi[j * 2]! + hi[j * 2 + 1]!) * 0.5;
    }
  }
  return (wave: Float32Array, output: Float32Array) => {
    next[0]!.set(wave);
    downsample(next);
    let start = 0,
      end = 3,
      offset = 0;
    for (let level = 5; level >= 0; level--) {
      const w = weights[level]!,
        prev = last[level]!,
        curr = next[level]!;
      let minimum = Infinity;
      for (let candidate = start; candidate < end; candidate++) {
        let error = 0;
        for (let j = 0; j < w.length; j++)
          error += Math.abs(prev[j]! - curr[j + candidate]!) * w[j]!;
        if (error < minimum) {
          minimum = error;
          offset = candidate;
        }
      }
      start = Math.max(0, 2 * offset - 1);
      end = Math.min(96 >> Math.max(0, level - 1), 2 * offset + 3);
    }
    for (let j = 0; j < 480; j++) output[j] = wave[offset + j]!;
    last[0]!.set(wave);
    if (offset) {
      last[0]!.set(output);
      last[0]!.fill(0, 480);
    }
    downsample(last);
  };
}

function spectrumBands() {
  const f = Math.fround,
    pi = f(Math.PI);
  const real = new Float32Array(1024),
    imag = new Float32Array(1024),
    rev = new Uint16Array(1024);
  const weight = new Float32Array(512);
  for (let i = 1; i < 1024; i++) rev[i] = (rev[i >> 1]! >> 1) | ((i & 1) << 9);
  for (let i = 0; i < 512; i++) weight[i] = f(-0.02) * f(Math.log(1 - i / 512));
  return (wave: Float32Array, output: Float32Array) => {
    real.fill(0);
    imag.fill(0);
    for (let i = 0; i < 480; i++)
      real[rev[i]!] = f(0.5 * (wave[i]! + wave[Math.max(0, i - 1)]!)) * fftWindow[i]!;
    for (let size = 2; size <= 1024; size *= 2) {
      const angle = f((-2 * pi) / size),
        cos = f(Math.cos(angle)),
        sin = f(Math.sin(angle));
      let wr = 1,
        wi = 0;
      for (let k = 0; k < size / 2; k++) {
        for (let a = k; a < 1024; a += size) {
          const b = a + size / 2,
            tr = f(f(real[b]! * wr) - f(imag[b]! * wi)),
            ti = f(f(real[b]! * wi) + f(imag[b]! * wr));
          real[b] = real[a]! - tr;
          imag[b] = imag[a]! - ti;
          real[a] = real[a]! + tr;
          imag[a] = imag[a]! + ti;
        }
        const nr = f(f(wr * cos) - f(wi * sin));
        wi = f(f(wr * sin) + f(wi * cos));
        wr = nr;
      }
    }
    for (let i = 0; i < 512; i++) output[i] = weight[i]! * f(Math.hypot(real[i]!, imag[i]!));
  };
}

export function createAnalysis() {
  const left = new Float32Array(576),
    right = new Float32Array(576);
  const lAlign = aligner(),
    rAlign = aligner(),
    transform = spectrumBands();
  const current = new Float32Array(3);
  const f = Math.fround;
  // projectM converts its 30 Hz envelope constants at single precision before smoothing.
  const frameRate = (base: number) => f(Math.pow(f(Math.pow(f(base), 30)), f(1 / 60)));
  const attack = frameRate(0.2),
    release = frameRate(0.5),
    warmup = frameRate(0.9),
    steady = frameRate(0.992);
  const short = new Float32Array(3),
    long = new Float32Array(3);
  const result = {
    left: new Float32Array(480),
    right: new Float32Array(480),
    spectrumLeft: new Float32Array(512),
    spectrumRight: new Float32Array(512),
    immediate: new Float64Array(3),
    attenuated: new Float64Array(3),
    bassAtt: 1,
    volume: 1,
  };
  return {
    update(pcm: Float32Array, tick: number): Signals {
      if (pcm.length !== 1600) throw new RangeError("Expected 800 interleaved stereo frames");
      for (let i = 0; i < 576; i++) {
        left[i] = pcm[(224 + i) * 2]! * 128;
        right[i] = pcm[(224 + i) * 2 + 1]! * 128;
      }
      transform(left, result.spectrumLeft);
      transform(right, result.spectrumRight);
      current.fill(0);
      for (let k = 0; k < 256; k++) {
        const band = k < 85 ? 0 : k < 170 ? 1 : 2;
        current[band] = current[band]! + result.spectrumLeft[k]!;
      }
      let volume = 0;
      for (let i = 0; i < 3; i++) {
        const v = current[i]!;
        const fast = v > short[i]! ? attack : release,
          slow = tick < 50 ? warmup : steady;
        short[i] = fast * short[i]! + f((1 - fast) * v);
        long[i] = slow * long[i]! + f((1 - slow) * v);
        result.immediate[i] = long[i]! < 0.001 ? 1 : f(v / long[i]!);
        result.attenuated[i] = long[i]! < 0.001 ? 1 : f(short[i]! / long[i]!);
        volume = f(volume + result.immediate[i]!);
      }
      // projectM sums and scales the bands as floats.
      result.volume = f(volume * f(0.333));
      result.bassAtt = long[0]! < 0.001 ? 1 : short[0]! / long[0]!;
      lAlign(left, result.left);
      rAlign(right, result.right);
      return result;
    },
  };
}

export {
  levelGain,
  openArrivingTrack,
  openTrack,
  roomFor,
  TrackFailure,
  type Track,
} from "./local-track";
export { decodedPieces, decodes, streamable } from "./arriving-audio";
export { arrivingFrames, sourceFormat, type SourceFormat } from "./encoded-frames";
export { beatSpanAt, estimateBeatOffset, estimateBpm, trackBeats, type BeatSpan } from "./tempo";
export { openLineIn, type LineIn, type LineInFailure } from "./line-in";
export { lowBand } from "./band";
export { openDjMixer, type DjMixer } from "./dj-mixer";
export { colours, type Colour } from "./colour";
export { id3Genres } from "./genres";
export { pictureUrl, readTags, TagFailure } from "./track-tags";
export { pictureFrom } from "./id3";
export { openingBytes } from "./opening";
export type { TrackTags } from "./id3";
