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
// The same for the steadied loudness, whose rises are spread over several frames and so
// are each smaller.
const steadyGate = 0.03;
// How well the rises must line up with themselves, one beat apart, to be called a beat.
const confidence = 0.3;
// Below this a tempo is slower than dance music is played, and may be a faster one
// counted on every other beat.
const slowDance = 80;
// How well the rises must line up half a beat apart, against how well they line up a
// whole one, for the faster tempo to be the beat.
const halfway = 0.2;

// Loudness measured a few milliseconds at a time rises and falls with the wave of a bass
// note itself, many times between one beat and the next, and each rise looks like a hit.
// So before hits are looked for, the loudness is averaged over this many frames, about
// one wave of the lowest notes, and then held, falling away slowly, so that only a new
// sound raises it.
const steadyFrames = 8;
const steadyFall = 0.99;
function steadied(level: Float32Array): Float32Array {
  const out = new Float32Array(level.length);
  let power = 0;
  let held = 0;
  for (let frame = 0; frame < level.length; frame++) {
    power += level[frame]! ** 2;
    if (frame >= steadyFrames) power -= level[frame - steadyFrames]! ** 2;
    held = Math.max(Math.sqrt(Math.max(0, power) / steadyFrames), held * steadyFall);
    out[frame] = held;
  }
  return out;
}
// A hit raises the steadied loudness over the frames it is averaged across, most in the
// first of them, so its rise is found a couple of frames late.
const steadyLag = 2;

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
function onsets(samples: Float32Array, sampleRate: number, steady = false): Onsets | undefined {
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
  const heard = steady ? steadied(level) : level;
  const floor = steady ? steadyGate : gate;
  const rise = new Float32Array(frames);
  // The average fills over its first frames, which is not a hit.
  for (let frame = steady ? steadyFrames : 1; frame < frames; frame++) {
    const step = heard[frame]! - heard[frame - 1]!;
    if (step > floor * peak) rise[frame] = step;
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

  // Every other beat of a dance record is often the stronger: a kick under a clap, or a
  // bar ducked by its own bass. The two-beat spacing then lines up far better than the
  // one-beat, and is read as a beat at half the tempo. So a beat slower than dance music
  // goes is taken at double where hits do fall halfway between its beats.
  const half = Math.round(beat / 2);
  if ((rate * 60) / beat < slowDance && half > shortest) {
    let between = half;
    for (const near of [half - 1, half + 1]) if (scores[near]! > scores[between]!) between = near;
    if (scores[between]! >= halfway * best) beat = between;
  }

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
  const heard = onsets(samples, sampleRate, true);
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
  const phase = (((centre - steadyLag) % period) + period) % period;
  return Math.round((phase / rate) * 1000) / 1000;
}

// Following the beat through a track. One tempo and one beat, taken as fixed, drift off
// the music: the tempo is only known to a tenth, and tracks change. So the track is
// listened to in short overlapping stretches, each giving the tempo and a beat near its
// middle, and each trusted only for the few seconds around that middle.

/** The tempo over a stretch of a track, and a time a beat falls on within it. */
export interface BeatSpan {
  /** The time in the track from which this holds, until the next span's. */
  readonly from: number;
  readonly bpm: number;
  /** A time, in seconds, that a beat falls on. Beats come every `60 / bpm` from it. */
  readonly beat: number;
}

const stretchSeconds = 12;
const stepSeconds = 6;
// A stretch this much quieter than the track's loudest is a break, not a beat.
const quiet = 0.05;
// How far the tempo is looked for either side of the last one, and how finely.
const reach = 0.08;
const coarse = 0.004;
const fine = 0.0005;
// Share of the hits on the beat at which the tempo near the last one is taken without
// looking further afield.
const sure = 0.5;
// How much better a tempo from further afield must fit to be taken over one nearby.
const better = 1.25;

interface Hit {
  readonly frame: number;
  readonly weight: number;
}
interface Fit {
  readonly bpm: number;
  /** The share of the hits that fall on the beat. */
  readonly share: number;
  /** How far into its beat the gathering of hits is, in frames. */
  readonly phase: number;
}

// How well `hits` keep a beat of `bpm`: where in the beat most of them gather, and how
// much of the hitting is there. `width` is how many frames either side count as there.
function fit(hits: ReadonlyArray<Hit>, total: number, rate: number, bpm: number, width: number) {
  const period = (rate * 60) / bpm;
  const bins = Math.ceil(period);
  const weight = new Float32Array(bins);
  for (const hit of hits) weight[Math.min(bins - 1, Math.floor(hit.frame % period))]! += hit.weight;
  let best = 0;
  let top = -1;
  let sum = 0;
  for (let near = -width; near <= width; near++) sum += weight[(near + bins) % bins]!;
  for (let bin = 0; bin < bins; bin++) {
    if (sum > top) {
      top = sum;
      best = bin;
    }
    sum += weight[(bin + width + 1) % bins]! - weight[(bin - width + bins) % bins]!;
  }
  // The middle of the gathering, measured round the beat.
  let lean = 0;
  let mass = 0;
  for (const hit of hits) {
    let from = (hit.frame % period) - (best + 0.5);
    if (from > period / 2) from -= period;
    if (from < -period / 2) from += period;
    if (Math.abs(from) > width + 0.5) continue;
    lean += hit.weight * from;
    mass += hit.weight;
  }
  const centre = best + 0.5 + (mass === 0 ? 0 : lean / mass);
  return { bpm, share: top / total, phase: ((centre % period) + period) % period };
}

// The tempo within `reach` of `around` that the hits keep best, found coarsely and then
// finely. Among tempos that fit as well as each other, the one nearest `around`.
function nearest(hits: ReadonlyArray<Hit>, total: number, rate: number, around: number): Fit {
  const sweep = (centre: number, span: number, step: number, width: number) => {
    let best = fit(hits, total, rate, centre, width);
    for (let off = step; off <= span + 1e-9; off += step) {
      for (const bpm of [centre * (1 + off), centre * (1 - off)]) {
        const next = fit(hits, total, rate, bpm, width);
        if (next.share > best.share + 1e-6) best = next;
      }
    }
    return best;
  };
  const roughly = sweep(around, reach, coarse, spread);
  const closely = sweep(roughly.bpm, coarse, fine, 1);
  return fit(hits, total, rate, closely.bpm, spread);
}

// A tempo twice or half the last is the same beat counted differently, not a change.
const sameBeat = (bpm: number, last: number) =>
  [0.5, 2].some((times) => Math.abs(bpm / (last * times) - 1) < 0.04);

/**
 * The beat of a track as it goes: spans in order, each with the tempo and a beat that
 * hold from its `from` to the next. `bpm` is the track's tempo overall, as `estimateBpm`
 * gives it, and is where the listening starts. Empty where there is no beat to follow.
 */
export function trackBeats(
  samples: Float32Array,
  sampleRate: number,
  bpm: number,
): ReadonlyArray<BeatSpan> {
  if (!Number.isFinite(bpm) || bpm <= 0) return [];
  if (samples.length < minSeconds * sampleRate) return [];
  const hop = Math.round(sampleRate / framesPerSecond);
  const rate = sampleRate / hop;
  const frames = Math.floor(samples.length / hop);
  const level = new Float32Array(frames);
  let loudest = 0;
  for (let frame = 0; frame < frames; frame++) {
    let sum = 0;
    const from = frame * hop;
    for (let i = 0; i < hop; i++) sum += samples[from + i]! ** 2;
    level[frame] = Math.sqrt(sum / hop);
    loudest = Math.max(loudest, level[frame]!);
  }
  if (loudest < 1e-4) return [];
  const heard = steadied(level);

  const stretch = Math.round(stretchSeconds * rate);
  const step = Math.round(stepSeconds * rate);
  const spans: Array<BeatSpan> = [];
  let last = bpm;
  for (let start = 0; start + minSeconds * rate <= frames; start += step) {
    const end = Math.min(frames, start + stretch);
    let peak = 0;
    for (let frame = start; frame < end; frame++) peak = Math.max(peak, heard[frame]!);
    if (peak < quiet * loudest) continue;
    const hits: Array<Hit> = [];
    let total = 0;
    // The average fills over the track's first frames, which is not a hit.
    for (let frame = Math.max(steadyFrames, start); frame < end; frame++) {
      const rise = heard[frame]! - heard[frame - 1]!;
      if (rise > steadyGate * peak) {
        hits.push({ frame, weight: rise });
        total += rise;
      }
    }
    if (total === 0) continue;

    let found = nearest(hits, total, rate, last);
    if (found.share < sure) {
      // Not clearly the last tempo: listen to this stretch afresh, as after a cut.
      const afresh = estimateBpm(samples.subarray(start * hop, end * hop), sampleRate);
      if (afresh !== undefined && !sameBeat(afresh, last)) {
        const other = nearest(hits, total, rate, afresh);
        if (other.share > found.share * better) found = other;
      }
    }
    if (found.share < onBeat) continue;
    last = found.bpm;

    // The beat nearest the middle of the stretch, where this tempo is most to be trusted.
    const period = (rate * 60) / found.bpm;
    const middle = (start + end) / 2;
    const phase = found.phase - steadyLag;
    const beat = phase + Math.round((middle - phase) / period) * period;
    spans.push({
      from: spans.length === 0 ? 0 : (start + step / 2) / rate,
      bpm: Math.round(found.bpm * 100) / 100,
      beat: Math.round((beat / rate) * 1000) / 1000,
    });
  }
  return spans;
}

/** The span that holds at `seconds`. Before the first, the first, counted backwards. */
export function beatSpanAt(spans: ReadonlyArray<BeatSpan>, seconds: number): BeatSpan | undefined {
  let held = spans[0];
  for (const span of spans) {
    if (span.from > seconds) break;
    held = span;
  }
  return held;
}
