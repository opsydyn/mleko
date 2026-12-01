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

/**
 * The tempo of `samples` in beats per minute, to a tenth, or undefined where there is
 * no steady beat to find: silence, a held tone, or too short a clip.
 */
export function estimateBpm(samples: Float32Array, sampleRate: number): number | undefined {
  if (samples.length < minSeconds * sampleRate) return undefined;
  const hop = Math.round(sampleRate / framesPerSecond);
  const long = samples.length > (windowSeconds + 10) * sampleRate;
  const start = long ? Math.floor(samples.length * 0.2) : 0;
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

  // How strongly the rises repeat `lag` frames later.
  const repeat = (lag: number) => {
    let sum = 0;
    for (let frame = 0; frame + lag < frames; frame++) sum += rise[frame]! * rise[frame + lag]!;
    return sum / (frames - lag);
  };
  const power = repeat(0);
  if (power === 0) return undefined;

  const shortest = Math.floor((framesPerSecond * 60) / fastest);
  const longest = Math.ceil((framesPerSecond * 60) / slowest);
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
  const bpm = (framesPerSecond * 60 * span) / exact;
  return Math.round(bpm * 10) / 10;
}
