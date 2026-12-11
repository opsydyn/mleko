import {
  holdOver,
  holdPeak,
  meterFall,
  notOver,
  type Over,
  type Peak,
} from "@opsydyn/effect-knobs";

// What one of the desk's meters shows between two looks at the signal: its level, which
// jumps to a louder signal and sinks back from it, the peak it holds above that, and its
// over lamp, lit by a sample at full scale and held after it.
interface Reading {
  readonly level: number;
  readonly peak: Peak;
  readonly over: Over;
}

/** A meter with nothing on it. */
export const rest = (): Reading => ({ level: 0, peak: { level: 0, age: 0 }, over: notOver });

/** The reading `deltaMs` after `was`, with `measured` the loudest sample since, as an amplitude. */
export const shown = (was: Reading, measured: number, deltaMs: number): Reading => {
  const level = meterFall(was.level, measured, deltaMs);
  return {
    level,
    peak: holdPeak(was.peak, level, deltaMs),
    // By the sample itself, not the level drawn: the lamp is for what the signal did.
    over: holdOver(was.over, measured, deltaMs),
  };
};

/** The loudest sample on one side of interleaved stereo: `offset` 0 is the left, 1 the right. */
export const loudest = (samples: Float32Array, offset: 0 | 1) => {
  let level = 0;
  for (let i = offset; i < samples.length; i += 2) level = Math.max(level, Math.abs(samples[i]!));
  return level;
};
