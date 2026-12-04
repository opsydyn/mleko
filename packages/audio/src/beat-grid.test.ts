import { expect, it } from "@effect/vitest";
import fc from "fast-check";
import { beatPhase, fillBeatPhase, type BeatGrid } from "./beat-grid";

// A test that `check` holds for every value fast-check draws from `values`.
const prop = <T>(name: string, values: fc.Arbitrary<T>, check: (value: T) => void) =>
  it(name, () => fc.assert(fc.property(values, check)));
const rate = 48000;
const counts = fc.constantFrom(0.5, 1, 2);
const span = fc.record({
  from: fc.double({ min: 0, max: 600, noNaN: true }),
  bpm: fc.double({ min: 40, max: 220, noNaN: true }),
  beat: fc.double({ min: 0, max: 2, noNaN: true }),
});
const grid = fc
  .record({ spans: fc.array(span, { minLength: 1, maxLength: 6 }), count: counts })
  .map(({ spans, count }): BeatGrid => ({
    spans: [...spans].sort((a, b) => a.from - b.from),
    count,
  }));
// How far apart two places in a beat are, going round the beat: 0.95 is close to 0.05.
const wrapped = (a: number, b: number) => {
  const apart = (((a - b) % 1) + 1) % 1;
  return Math.min(apart, 1 - apart);
};

it("is at the start of a beat on the beat, and halfway between two beats halfway", () => {
  const steady: BeatGrid = { spans: [{ from: 0, bpm: 120, beat: 0.25 }], count: 1 };
  expect(beatPhase(steady, 0.25)).toBe(0);
  expect(beatPhase(steady, 0.25 + 0.5 * 7)).toBeCloseTo(0, 12);
  expect(beatPhase(steady, 0.5)).toBeCloseTo(0.5, 12);
  // Before the first beat found, the beats run on back to the start of the track.
  expect(beatPhase(steady, 0)).toBeCloseTo(0.5, 12);
});

it("stands still at the start of a beat where no beat was found", () => {
  expect(beatPhase({ spans: [], count: 1 }, 12.3)).toBe(0);
  const out = new Float32Array(128).fill(0.5);
  fillBeatPhase(out, { spans: [], count: 2 }, 0, 4800, rate);
  expect([...new Set(out)]).toEqual([0]);
});

prop(
  "goes from 0 up to 1 through each beat, and is where it was one beat later",
  fc.record({ grid, at: fc.double({ min: 0, max: 600, noNaN: true }) }),
  ({ grid, at }) => {
    const phase = beatPhase(grid, at);
    expect(phase).toBeGreaterThanOrEqual(0);
    expect(phase).toBeLessThan(1);
    // A beat later in the same span: the analyser's beat is 60 / bpm, the DJ's that over
    // the beat count.
    const held = [...grid.spans].reverse().find((s) => s.from <= at) ?? grid.spans[0]!;
    const next = grid.spans.find((s) => s.from > at)?.from ?? Infinity;
    const beat = 60 / (held.bpm * grid.count);
    if (at + beat < next) expect(wrapped(beatPhase(grid, at + beat), phase)).toBeLessThan(1e-6);
  },
);

prop(
  "counts the DJ's beats: twice as many when the beat count is two",
  fc.record({
    bpm: fc.double({ min: 40, max: 220, noNaN: true }),
    at: fc.double({ min: 0, max: 600, noNaN: true }),
  }),
  ({ bpm, at }) => {
    const spans = [{ from: 0, bpm, beat: 0 }];
    const once = beatPhase({ spans, count: 1 }, at);
    const twice = beatPhase({ spans, count: 2 }, at);
    expect(wrapped(twice, (2 * once) % 1)).toBeLessThan(1e-6);
  },
);

it("follows the span the needle is in, not the first one", () => {
  const changing: BeatGrid = {
    spans: [
      { from: 0, bpm: 120, beat: 0 },
      { from: 6, bpm: 120, beat: 6.1 },
    ],
    count: 1,
  };
  expect(beatPhase(changing, 6.1)).toBe(0);
  expect(beatPhase(changing, 5.9)).toBeCloseTo(0.8, 9);
});

prop(
  "fills a block of the needle's movement sample by sample, ending where the needle ended",
  fc.record({
    grid,
    from: fc.double({ min: 0, max: 600 * rate, noNaN: true }),
    // Samples of track per sample of output: a hand can pull it back, a motor runs it on.
    speed: fc.double({ min: -4, max: 4, noNaN: true }),
  }),
  ({ grid, from, speed }) => {
    const out = new Float32Array(128);
    const to = from + speed * out.length;
    fillBeatPhase(out, grid, from, to, rate);
    for (const phase of out) {
      expect(phase).toBeGreaterThanOrEqual(0);
      expect(phase).toBeLessThanOrEqual(1);
    }
    // The block keeps to the span it began in, which lasts seconds, not 2.7 milliseconds.
    const begun = beatPhase(grid, from / rate);
    const held = [...grid.spans].reverse().find((s) => s.from <= from / rate) ?? grid.spans[0]!;
    const perSample = (held.bpm * grid.count) / 60 / rate;
    for (const i of [0, 63, 127])
      expect(wrapped(out[i]!, (begun + (i + 1) * speed * perSample) % 1)).toBeLessThan(1e-5);
  },
);
