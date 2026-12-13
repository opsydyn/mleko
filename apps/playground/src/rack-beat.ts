import { Match } from "effect";
import { meterFall } from "@opsydyn/effect-knobs";
import type { BeatSpan } from "@mleko/audio";

// The Rack's Beat module, as plain functions: the track's followed beat, at the heard time,
// as a control signal from -1 to 1 that the Mix's fade input adds to its fader. And the
// Track's level, for when the Track's own audio goes into that input instead.

/** How long one swing of the Beat lasts. A bar is four beats. */
export const beatRates = ["Beat", "2 beats", "Bar", "2 bars"] as const;
export type BeatRate = (typeof beatRates)[number];
/** Swing is a sine, Pulse is on for the first half, Ramp rises and drops back on the next. */
export const beatShapes = ["Swing", "Pulse", "Ramp"] as const;
export type BeatShape = (typeof beatShapes)[number];

const beatsIn: Readonly<Record<BeatRate, number>> = {
  Beat: 1,
  "2 beats": 2,
  Bar: 4,
  "2 bars": 8,
};

/** The beat as followed through deck A, and how the DJ counts it, as DJ mode keeps them. */
export interface BeatSource {
  readonly spans: ReadonlyArray<BeatSpan>;
  /** The DJ's beats in each beat found: 2 where it found half the tempo, ½ where double. */
  readonly count: number;
  /** Where DJ mode was told a bar starts, in seconds of the track, if it was. */
  readonly downbeat: number | null;
}

const localCount = (span: BeatSpan, count: number, at: number) =>
  ((at - span.beat) * span.bpm * count) / 60;

/**
 * Beats from the grid's first beat to `seconds`, through every change of tempo. Its fraction
 * is how far into its beat `seconds` is, as the span that holds there has it. Each span's
 * count carries on from the beat nearest where the span before left off, so no beat is
 * counted twice or lost at a join. Before the first span, the first counts backwards.
 */
export const beatNumber = (source: BeatSource, seconds: number) => {
  const { spans, count } = source;
  let offset = 0;
  let held = 0;
  for (let i = 1; i < spans.length && spans[i]!.from <= seconds; i++) {
    const left = offset + localCount(spans[i - 1]!, count, spans[i]!.from);
    offset = Math.round(left - localCount(spans[i]!, count, spans[i]!.from));
    held = i;
  }
  return spans.length === 0 ? 0 : offset + localCount(spans[held]!, count, seconds);
};

// Rounded to a millionth of a beat, so a moment that lands on a beat counts as on it.
const steady = (beats: number) => Math.round(beats * 1e6) / 1e6;
const wrapped = (value: number, length: number) => ((value % length) + length) % length;

/**
 * How far through one swing of `rate` the heard time is, from 0 up to 1. Bars are counted
 * from DJ mode's downbeat where it has one, else from the grid's first beat.
 */
const cycleAt = (source: BeatSource, seconds: number, rate: BeatRate) => {
  const length = beatsIn[rate];
  const anchor = source.downbeat === null ? 0 : Math.round(beatNumber(source, source.downbeat));
  return wrapped(steady(beatNumber(source, seconds) - anchor), length) / length;
};

const shaped = (shape: BeatShape, at: number) =>
  Match.value(shape).pipe(
    Match.when("Swing", () => Math.cos(2 * Math.PI * at)),
    Match.when("Pulse", () => (at < 0.5 ? 1 : -1)),
    Match.when("Ramp", () => 2 * at - 1),
    Match.exhaustive,
  );

/**
 * The Beat's output at `seconds` of the track, from -1 to 1. Every shape is at its height
 * on the first beat of its rate, but the Ramp, which starts from its foot there. With no
 * beat found, or no heard time, it is 0, and the fade stays at the fader.
 */
export const beatSignal = (source: BeatSource, seconds: number, rate: BeatRate, shape: BeatShape) =>
  source.spans.length === 0 || !Number.isFinite(seconds)
    ? 0
    : shaped(shape, cycleAt(source, seconds, rate));

/** Whether the Beat's lamp is lit: for the first quarter of each beat, as the Player's is. */
export const onTheBeat = (source: BeatSource, seconds: number) =>
  source.spans.length > 0 &&
  Number.isFinite(seconds) &&
  wrapped(steady(beatNumber(source, seconds)), 1) < 0.25;

/**
 * The Track's level after `deltaMs`, from what it was and a block of interleaved PCM, as
 * the Track module's meter moves: up at once to a louder block, and sinking back after it.
 */
export const followLevel = (shown: number, pcm: Float32Array, deltaMs: number) => {
  let peak = 0;
  for (let i = 0; i < pcm.length; i++) peak = Math.max(peak, Math.abs(pcm[i]!));
  return meterFall(shown, Math.min(1, peak), deltaMs);
};

/** The Track's level as a control signal: silence is -1, full scale is 1. */
export const levelSignal = (level: number) => 2 * Math.max(0, Math.min(1, level)) - 1;
