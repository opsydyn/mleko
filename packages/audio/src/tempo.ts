// Tempo from the audio itself: how loudness rises through the track, and the spacing at
// which those rises repeat.

const framesPerSecond = 400;
const slowest = 60;
const fastest = 200;
// Shorter than this there are too few beats to tell a tempo from a coincidence.
const minSeconds = 6;
// Long tracks are judged on a stretch from a fifth of the way in, past any intro.
const windowSeconds = 90;
// A rise counts as a hit only if it is this much of the loudest level, which leaves
// out the ripple in a steady tone.
const gate = 0.1;
// How well the rises must line up with themselves, one beat apart, to be called a beat.
const confidence = 0.3;

interface Onsets {
  /** How much louder each frame is than the one before, where that is a hit. */
  readonly rise: Float32Array;
  readonly frames: number;
  /** Frames a second, exactly: the hop is a whole number of samples. */
  readonly rate: number;
  /** The frame of the track that `rise[0]` is. */
  readonly first: number;
}
// Where the loudness jumps, over the stretch of the track that is listened to.
function onsets(samples: Float32Array, sampleRate: number): Onsets | undefined {
  if (samples.length < minSeconds * sampleRate) return undefined;
  const hop = Math.round(sampleRate / framesPerSecond);
  const long = samples.length > (windowSeconds + 10) * sampleRate;
  // The stretch starts on a whole frame of the track, so its frames count from zero.
  const first = long ? Math.floor((samples.length * 0.2) / hop) : 0;
  const start = first * hop;
  const end = long ? Math.min(samples.length, start + windowSeconds * sampleRate) : samples.length;
  const frames = Math.floor((end - start) / hop);

  // Loudness per frame, then only where it jumps.
  const level = new Float32Array(frames);
  let peak = 0;
  for (let frame = 0; frame < frames; frame++) {
    let sum = 0;
    const from = start + frame * hop;
    for (let i = 0; i < hop; i++) sum += samples[from + i]! ** 2;
    level[frame] = Math.sqrt(sum / hop);
    peak = Math.max(peak, level[frame]!);
  }
  if (peak < 1e-4) return undefined;
  const rise = new Float32Array(frames);
  for (let frame = 1; frame < frames; frame++) {
    const step = level[frame]! - level[frame - 1]!;
    if (step > gate * peak) rise[frame] = step;
  }
  return { rise, frames, rate: sampleRate / hop, first };
}

/**
 * The tempo of `samples` in beats per minute, to a tenth, or undefined where there is
 * no steady beat to find: silence, a held tone, or too short a clip.
 */
export function estimateBpm(samples: Float32Array, sampleRate: number): number | undefined {
  const heard = onsets(samples, sampleRate);
  if (heard === undefined) return undefined;
  const { rise, frames, rate } = heard;

  // How strongly the rises repeat `lag` frames later.
  const repeat = (lag: number) => {
    let sum = 0;
    for (let frame = 0; frame + lag < frames; frame++) sum += rise[frame]! * rise[frame + lag]!;
    return sum / (frames - lag);
  };
  const power = repeat(0);
  if (power === 0) return undefined;

  const shortest = Math.floor((rate * 60) / fastest);
  const longest = Math.ceil((rate * 60) / slowest);
  const scores = new Float32Array(longest + 2);
  let best = 0;
  for (let lag = shortest; lag <= longest; lag++) {
    // Hits land a frame early or late, so a beat's repeat is spread over neighbours.
    scores[lag] = (repeat(lag - 1) + repeat(lag) + repeat(lag + 1)) / power;
    best = Math.max(best, scores[lag]!);
  }
  if (best < confidence) return undefined;
  // Two beats apart lines up as well as one, so the shortest strong spacing is the beat.
  let beat = shortest;
  while (scores[beat]! < 0.9 * best) beat++;
  while (beat < longest && scores[beat + 1]! > scores[beat]!) beat++;

  // One beat is too coarse a ruler at this frame rate. Several beats apart, the same
  // spacing is measured against a longer distance.
  const span = Math.max(1, Math.min(8, Math.floor(frames / 3 / beat)));
  let lag = beat * span;
  let top = -1;
  for (let near = beat * span - span; near <= beat * span + span; near++) {
    const score = repeat(near);
    if (score > top) {
      top = score;
      lag = near;
    }
  }
  // The true spacing usually falls between two frames.
  const before = repeat(lag - 1),
    after = repeat(lag + 1);
  const curve = before - 2 * top + after;
  const exact = lag + (curve === 0 ? 0 : (0.5 * (before - after)) / curve);
  const bpm = (rate * 60 * span) / exact;
  return Math.round(bpm * 10) / 10;
}

// A hit lands within a few frames of its beat, and a tempo a little out smears the
// beats of a long stretch across a few more.
const spread = 3;
// The share of all the hits that must fall on the beat for it to be called one. Hits
// scattered at random would put about a fiftieth there.
const onBeat = 0.15;

/**
 * Where the beat falls: the time in seconds, within the first beat, that a beat of
 * `bpm` lands on, so that beats come at this and every `60 / bpm` after. Undefined where
 * there is no beat to stand on.
 */
export function estimateBeatOffset(
  samples: Float32Array,
  sampleRate: number,
  bpm: number,
): number | undefined {
  if (!Number.isFinite(bpm) || bpm <= 0) return undefined;
  const heard = onsets(samples, sampleRate);
  if (heard === undefined) return undefined;
  const { rise, frames, rate, first } = heard;
  const period = (rate * 60) / bpm;
  const bins = Math.ceil(period);
  // Each hit, by how far into its beat it comes, counted from the start of the track.
  const phaseOf = (frame: number) => (first + frame) % period;
  const weight = new Float32Array(bins);
  let total = 0;
  for (let frame = 0; frame < frames; frame++) {
    const hit = rise[frame]!;
    if (hit === 0) continue;
    weight[Math.min(bins - 1, Math.floor(phaseOf(frame)))]! += hit;
    total += hit;
  }
  if (total === 0) return undefined;

  // The beat is where the most hitting gathers, a few frames either side taken together.
  const around = (bin: number) => {
    let sum = 0;
    for (let near = -spread; near <= spread; near++) sum += weight[(bin + near + bins) % bins]!;
    return sum;
  };
  let best = 0;
  let top = -1;
  for (let bin = 0; bin < bins; bin++) {
    const sum = around(bin);
    if (sum > top) {
      top = sum;
      best = bin;
    }
  }
  if (top < onBeat * total) return undefined;

  // The middle of that gathering, measured round the beat so one at the very start of
  // the beat is not split between its two ends.
  let lean = 0;
  let mass = 0;
  for (let frame = 0; frame < frames; frame++) {
    const hit = rise[frame]!;
    if (hit === 0) continue;
    let from = phaseOf(frame) - (best + 0.5);
    if (from > period / 2) from -= period;
    if (from < -period / 2) from += period;
    if (Math.abs(from) > spread + 0.5) continue;
    lean += hit * from;
    mass += hit;
  }
  const centre = best + 0.5 + (mass === 0 ? 0 : lean / mass);
  // A rise is measured in the frame the hit begins in, so the frame's start is the beat
  // to within a frame.
  const phase = ((centre % period) + period) % period;
  return Math.round((phase / rate) * 1000) / 1000;
}
