// Where the needle is in the beat. The audio thread works this out for every sample, so
// that what keeps time with the record, such as a gate, follows it through pitch, nudge
// and scratch. Nothing here may import a runtime: it is bundled into the worklet.
import { beatSpanAt, type BeatSpan } from "./tempo";

/** The beat as the analyser followed it through a track, and how the DJ counts it. */
export interface BeatGrid {
  readonly spans: ReadonlyArray<BeatSpan>;
  /** The DJ's beats in each beat found: 2 where it found half the tempo, ½ where double. */
  readonly count: number;
}

// Beats of the DJ's per second of track, and how many have passed at `seconds`.
function beatsAt(grid: BeatGrid, seconds: number) {
  const span = beatSpanAt(grid.spans, seconds);
  if (!span) return undefined;
  const perSecond = (span.bpm * grid.count) / 60;
  return { perSecond, passed: (seconds - span.beat) * perSecond };
}

/** How far into its beat `seconds` of the track is, from 0 up to 1. With no beat found, 0. */
export function beatPhase(grid: BeatGrid, seconds: number) {
  const beats = beatsAt(grid, seconds);
  if (!beats) return 0;
  // A hair before a beat rounds to 1, which is that beat's start.
  const phase = beats.passed - Math.floor(beats.passed);
  return phase < 1 ? phase : 0;
}

/**
 * Fills `out` with the beat phase of each sample of a block in which the needle moved from
 * sample `from` of the track to sample `to`, taken as an even move. A block lasts a few
 * milliseconds and a span seconds, so the block keeps to the span it began in.
 */
export function fillBeatPhase(
  out: Float32Array,
  grid: BeatGrid,
  from: number,
  to: number,
  sampleRate: number,
) {
  const beats = beatsAt(grid, from / sampleRate);
  if (!beats) return void out.fill(0);
  const step = ((to - from) / out.length / sampleRate) * beats.perSecond;
  for (let i = 0; i < out.length; i++) {
    const passed = beats.passed + (i + 1) * step;
    out[i] = passed - Math.floor(passed);
  }
}
