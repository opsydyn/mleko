// A streaming resampler for a track decoded as it arrives
// (docs/adr/0033-audio-at-the-devices-rate.md): WebCodecs gives samples at the file's own
// rate, and the deck plays at its context's. Each piece goes through one resampler for the
// whole track, which keeps what it needs of the last piece, so the pieces join without a
// seam and give, together, what the whole track resampled at once would give.
//
// It is a windowed-sinc resampler, polyphase: the rates' ratio is a fraction L/M of whole
// numbers, so every output sample falls on one of L places between two input samples, and
// each place has its own taps, worked out once. The taps are a sinc low-pass, windowed by
// Kaiser's window, cut below the lower rate's Nyquist frequency, and scaled so that each
// place's taps sum to one, which carries a constant through unchanged.

/** One run of a track's samples, in order. Mono is one array given as both. */
type Piece = { readonly left: Float32Array; readonly right: Float32Array };

/** Input samples on each side of an output sample, at the lower rate. */
const halfWidth = 32;
/** Kaiser's window's shape: about 80 dB below the passband outside it. */
const beta = 8;
/** The cut, as a share of the lower rate's Nyquist frequency: 0.92 of 22.05 kHz is 20.3 kHz. */
const cut = 0.92;
/** The most places between two input samples a resampler is made for. */
const mostPlaces = 4096;

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/** The zeroth-order modified Bessel function of the first kind, by its series. */
const bessel0 = (x: number) => {
  let sum = 1;
  let term = 1;
  for (let k = 1; term > sum * 1e-17; k++) {
    term *= (x / (2 * k)) ** 2;
    sum += term;
  }
  return sum;
};

const sinc = (x: number) => (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));

/** The rates' ratio in lowest terms, or nothing where it has too many places to keep. */
const ratio = (from: number, to: number) => {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from <= 0 || to <= 0) return undefined;
  const common = gcd(from, to);
  const up = to / common;
  return up > mostPlaces ? undefined : { up, down: from / common };
};

/** Whether a track at `from` can be resampled, as it arrives, to `to`. */
export const resamples = (from: number, to: number) => ratio(from, to) !== undefined;

/**
 * How many samples `length` samples at `from` become at `to`, as Chrome's decodeAudioData
 * counts them: the length over the rates' ratio, in floating point. So 96000 samples at
 * 48 kHz become 88199 at 44.1 kHz, not 88200, and a track decoded as it arrives is as
 * long as the same file decoded whole.
 */
export const resampledLength = (length: number, from: number, to: number) =>
  from === to ? length : Math.floor(length / (from / to));

/** The taps for each of `up` places, in a row of `width` each. */
const tapsFor = (up: number, down: number) => {
  const pass = Math.min(1, up / down);
  const fc = cut * pass;
  const half = Math.ceil(halfWidth / pass);
  const width = 2 * half;
  const taps = new Float64Array(up * width);
  const edge = bessel0(beta);
  for (let place = 0; place < up; place++) {
    const row = place * width;
    let sum = 0;
    for (let tap = 0; tap < width; tap++) {
      // The input sample `tap` stands for, against the output's place between two of them.
      const x = tap - half + 1 - place / up;
      const u = x / half;
      const tapered =
        fc * sinc(fc * x) * (bessel0(beta * Math.sqrt(Math.max(0, 1 - u * u))) / edge);
      taps[row + tap] = tapered;
      sum += tapered;
    }
    for (let tap = 0; tap < width; tap++) taps[row + tap]! /= sum;
  }
  return { taps, half, width };
};

/**
 * A resampler from `from` to `to`, for one track, or nothing where the rates' ratio has
 * too many places to keep. `push` takes each piece in order and gives what can be known of
 * the output so far; `end` gives the rest. Together they give `resampledLength` samples a
 * channel, whatever the pieces' sizes.
 */
export function resampler(from: number, to: number) {
  const terms = ratio(from, to);
  if (terms === undefined) return undefined;
  const { up, down } = terms;
  if (up === down)
    return {
      push: (piece: Piece): Piece => piece,
      end: (): Piece => ({ left: new Float32Array(0), right: new Float32Array(0) }),
    };
  const { taps, half, width } = tapsFor(up, down);
  // What is held of the input, from sample `base`. Before the track, it is silence.
  let left = new Float32Array(half);
  let right = left;
  let base = -half;
  let received = 0;
  let given = 0;
  let mono = true;

  /** The output samples from `given` that can be known, with `to` input samples in hand. */
  /** One channel's output samples from `given`, as many as `out` holds, written into it. */
  const filter = (input: Float32Array, out: Float32Array) => {
    for (let k = 0; k < out.length; k++) {
      const at = (given + k) * down;
      const index = Math.floor(at / up);
      const row = (at - index * up) * width;
      const first = index - half + 1 - base;
      let sum = 0;
      for (let tap = 0; tap < width; tap++) sum += taps[row + tap]! * input[first + tap]!;
      out[k] = sum;
    }
  };

  /** The output samples from `given` that can be known, with what has come in hand. */
  const produce = (ending: boolean): Piece => {
    // Output sample k needs the input up to floor(k * down / up) + half, all but at the end.
    const reach = (received - half) * up;
    const end = ending
      ? resampledLength(received, from, to)
      : reach > 0
        ? Math.floor((reach - 1) / down) + 1
        : 0;
    const count = Math.max(0, end - given);
    const outLeft = new Float32Array(count);
    filter(left, outLeft);
    const outRight = mono ? outLeft : new Float32Array(count);
    if (!mono) filter(right, outRight);
    given += count;
    // Let go of what no output sample still needs.
    const needed = Math.floor((given * down) / up) - half + 1 - base;
    if (needed > 0) {
      left = left.subarray(needed);
      right = mono ? left : right.subarray(needed);
      base += needed;
    }
    return { left: outLeft, right: outRight };
  };

  const held = (kept: Float32Array, more: Float32Array) => {
    const joined = new Float32Array(kept.length + more.length);
    joined.set(kept);
    joined.set(more, kept.length);
    return joined;
  };

  return {
    push: (piece: Piece): Piece => {
      if (mono && piece.right !== piece.left) {
        // A track is stereo from its first piece; a mono one gives one array as both.
        mono = false;
        right = left.slice();
      }
      left = held(left, piece.left);
      right = mono ? left : held(right, piece.right);
      received += piece.left.length;
      return produce(false);
    },
    end: (): Piece => {
      // After the track, silence, as long as the last output sample reaches into it.
      const silence = new Float32Array(2 * half);
      left = held(left, silence);
      right = mono ? left : held(right, silence);
      return produce(true);
    },
  };
}
