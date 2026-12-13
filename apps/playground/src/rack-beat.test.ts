import * as fc from "fast-check";
import { beatSpanAt, type BeatSpan } from "@mleko/audio";
import { expect, it } from "vitest";
import {
  beatNumber,
  beatRates,
  beatShapes,
  beatSignal,
  followLevel,
  levelSignal,
  onTheBeat,
  type BeatRate,
  type BeatSource,
} from "./rack-beat";

const steady = (bpm: number, beat = 0, count = 1, downbeat: number | null = null) => ({
  spans: [{ from: 0, bpm, beat }],
  count,
  downbeat,
});
const beatsIn: Record<BeatRate, number> = { Beat: 1, "2 beats": 2, Bar: 4, "2 bars": 8 };

// A track's followed beat: spans at least a second apart, each with a tempo and a beat.
const spans = fc
  .array(
    fc.record({
      gap: fc.double({ min: 1, max: 80, noNaN: true }),
      bpm: fc.double({ min: 60, max: 190, noNaN: true }),
      beat: fc.double({ min: 0, max: 400, noNaN: true }),
    }),
    { minLength: 1, maxLength: 6 },
  )
  .map((each): ReadonlyArray<BeatSpan> => {
    let from = 0;
    return each.map(({ gap, bpm, beat }, i) => ({ from: i === 0 ? 0 : (from += gap), bpm, beat }));
  });
const sources = fc.record({
  spans,
  count: fc.constantFrom(0.5, 1, 2),
  downbeat: fc.option(fc.double({ min: 0, max: 400, noNaN: true }), { nil: null }),
});
const seconds = fc.double({ min: -5, max: 420, noNaN: true });

it("stays within -1 and 1, whatever the beat, rate, shape and time", () => {
  fc.assert(
    fc.property(
      sources,
      seconds,
      fc.constantFrom(...beatRates),
      fc.constantFrom(...beatShapes),
      (source, at, rate, shape) => {
        const value = beatSignal(source, at, rate, shape);
        expect(value).toBeGreaterThanOrEqual(-1);
        expect(value).toBeLessThanOrEqual(1);
      },
    ),
  );
});

it("is 0 with no beat found, or no heard time", () => {
  const none: BeatSource = { spans: [], count: 1, downbeat: null };
  for (const shape of beatShapes) expect(beatSignal(none, 12, "Beat", shape)).toBe(0);
  expect(beatSignal(steady(120), Number.NaN, "Bar", "Pulse")).toBe(0);
  expect(onTheBeat(none, 12)).toBe(false);
});

it("counts each beat where the analyser placed it, in whichever span holds", () => {
  fc.assert(
    fc.property(sources, seconds, (source, at) => {
      const into = beatNumber(source, at) - Math.floor(beatNumber(source, at));
      const span = beatSpanAt(source.spans, at)!;
      const beats = ((at - span.beat) * span.bpm * source.count) / 60;
      const phase = beats - Math.floor(beats);
      // The same place in the beat, allowing for one reading 0.9999… and the other 0.
      expect(Math.min(Math.abs(into - phase), 1 - Math.abs(into - phase))).toBeLessThan(1e-6);
    }),
  );
});

it("loses no beat and counts none twice where the tempo changes", () => {
  fc.assert(
    fc.property(sources, (source) => {
      for (const span of source.spans.slice(1)) {
        const jump = beatNumber(source, span.from) - beatNumber(source, span.from - 1e-9);
        expect(Math.abs(jump)).toBeLessThanOrEqual(0.5 + 1e-5);
      }
    }),
  );
});

it("repeats once every rate's length of beats", () => {
  fc.assert(
    fc.property(
      fc.double({ min: 60, max: 190, noNaN: true }),
      fc.constantFrom(0.5, 1, 2),
      fc.constantFrom(...beatRates),
      fc.constantFrom(...beatShapes),
      fc.integer({ min: 0, max: 40 }),
      // Clear of the edges, where Pulse and Ramp jump.
      fc.double({ min: 0.01, max: 0.99, noNaN: true }),
      (bpm, count, rate, shape, swings, into) => {
        const source = steady(bpm, 0.37, count);
        const length = (beatsIn[rate] * 60) / (bpm * count);
        const at = 0.37 + (swings + into) * length;
        expect(beatSignal(source, at + length, rate, shape)).toBeCloseTo(
          beatSignal(source, at, rate, shape),
          6,
        );
      },
    ),
  );
});

it("turns Pulse on at the first beat of each swing, and off for its second half", () => {
  // 120 bpm with a beat at 0.25 s: beats every half second, bars every two.
  const source = steady(120, 0.25);
  for (const rate of beatRates) {
    const length = beatsIn[rate] * 0.5;
    for (let swing = 0; swing < 4; swing++) {
      const start = 0.25 + swing * length;
      expect(beatSignal(source, start, rate, "Pulse"), `${rate} on`).toBe(1);
      expect(beatSignal(source, start - 0.001, rate, "Pulse"), `${rate} off`).toBe(-1);
      expect(beatSignal(source, start + length / 2 + 0.001, rate, "Pulse")).toBe(-1);
    }
  }
  // Swing is at its height on the beat; Ramp starts from its foot there.
  expect(beatSignal(source, 0.25, "Beat", "Swing")).toBeCloseTo(1, 6);
  expect(beatSignal(source, 0.5, "Beat", "Swing")).toBeCloseTo(-1, 6);
  expect(beatSignal(source, 0.25, "Beat", "Ramp")).toBeCloseTo(-1, 6);
  expect(beatSignal(source, 0.5, "Beat", "Ramp")).toBeCloseTo(0, 6);
});

it("counts bars from DJ mode's downbeat, snapped to the nearest beat", () => {
  // Told a bar starts near the beat at 1.25 s, the bar is the four beats from there.
  const source = steady(120, 0.25, 1, 1.27);
  expect(beatSignal(source, 1.25, "Bar", "Pulse")).toBe(1);
  expect(beatSignal(source, 0.25, "Bar", "Pulse")).toBe(-1);
  expect(beatSignal(source, 3.25, "Bar", "Pulse")).toBe(1);
  expect(beatSignal(steady(120, 0.25), 0.25, "Bar", "Pulse")).toBe(1);
});

it("lights the lamp for the first quarter of each beat", () => {
  const source = steady(120, 0.25);
  expect(onTheBeat(source, 0.25)).toBe(true);
  expect(onTheBeat(source, 0.36)).toBe(true);
  expect(onTheBeat(source, 0.4)).toBe(false);
  expect(onTheBeat(source, 0.749)).toBe(false);
  expect(onTheBeat(source, 0.75)).toBe(true);
});

it("follows the Track's level as its meter does: up at once, and sinking back", () => {
  const loud = new Float32Array([0.1, -0.8, 0.3, 0.2]);
  const quiet = new Float32Array(4);
  const up = followLevel(0, loud, 16);
  expect(up).toBeCloseTo(0.8, 6);
  const after = followLevel(up, quiet, 300);
  expect(after).toBeLessThan(up);
  expect(after).toBeGreaterThan(0);
  expect(followLevel(after, quiet, 10_000)).toBe(0);
  expect(levelSignal(0)).toBe(-1);
  expect(levelSignal(0.5)).toBe(0);
  expect(levelSignal(1)).toBe(1);
  expect(levelSignal(3)).toBe(1);
});
