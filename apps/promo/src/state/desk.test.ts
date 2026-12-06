import { expect, it } from "@effect/vitest";
import { Schema } from "effect";

import {
  advance,
  barAt,
  barBeats,
  barStart,
  barSteps,
  counter,
  gains,
  heldMix,
  heldTempo,
  levelAt,
  loopBars,
  onBeat,
  progress,
  scrubbed,
  sideOf,
  stepAt,
  tempoRange,
} from "./desk.ts";

// The desk's arithmetic, held to its rules for any input a control or a clock can give,
// including the ones they should not: infinities and not-a-number.

const between = (minimum: number, maximum: number) =>
  Schema.Finite.check(Schema.isBetween({ minimum, maximum }));
const Anything = Schema.Number;
const Position = between(-1000, 1000);
const Bpm = between(tempoRange.min, tempoRange.max);
// A frame's length as a browser reports it: usually short, sometimes very long.
const Delta = between(0, 5000);
const Steps = Schema.Array(Schema.Boolean).check(Schema.isMinLength(barSteps));
const Bar = Schema.Literals([0, 1, 2, 3]);
const loopBeats = barBeats * loopBars;

it.prop("the tempo is always on the knob's travel", { bpm: Anything }, ({ bpm }) => {
  expect(heldTempo(bpm)).toBeGreaterThanOrEqual(tempoRange.min);
  expect(heldTempo(bpm)).toBeLessThanOrEqual(tempoRange.max);
});

it.prop("a tempo already on the travel is kept", { bpm: Bpm }, ({ bpm }) => {
  expect(heldTempo(bpm)).toBe(bpm);
});

it.prop(
  "the loop's place is always inside the loop, however it got there",
  { position: Anything, bpm: Anything, delta: Anything, beats: Anything },
  ({ position, bpm, delta, beats }) => {
    for (const place of [advance(position, bpm, delta), scrubbed(position, beats)]) {
      expect(place).toBeGreaterThanOrEqual(0);
      expect(place).toBeLessThan(loopBeats);
    }
  },
);

it.prop(
  "no time passing leaves the loop where it was",
  { position: between(0, loopBeats - 0.001), bpm: Bpm },
  ({ position, bpm }) => {
    expect(advance(position, bpm, 0)).toBeCloseTo(position, 9);
    expect(advance(position, bpm, -50)).toBeCloseTo(position, 9);
  },
);

it.prop("a minute at any tempo moves the loop by that many beats", { bpm: Bpm }, ({ bpm }) => {
  const moved = Array.from({ length: 60 }, () => 1000).reduce(
    (place, delta) => advance(place, bpm, delta),
    0,
  );
  expect(moved).toBeCloseTo(bpm % loopBeats, 6);
});

it.prop(
  "two frames move the loop as far as one frame of their length together",
  { position: Position, bpm: Bpm, first: Delta, second: Delta },
  ({ position, bpm, first, second }) => {
    const apart = advance(advance(position, bpm, first), bpm, second);
    const together = advance(position, bpm, first + second);
    // Either side of the loop's end the two can differ by a whole loop.
    const gap = Math.abs(apart - together);
    expect(Math.min(gap, loopBeats - gap)).toBeLessThan(1e-6);
  },
);

it.prop(
  "a scrub one way and back returns the loop to its place",
  { position: between(0, loopBeats - 0.001), beats: between(-64, 64) },
  ({ position, beats }) => {
    const gap = Math.abs(scrubbed(scrubbed(position, beats), -beats) - position);
    expect(Math.min(gap, loopBeats - gap)).toBeLessThan(1e-6);
  },
);

it.prop(
  "every place has a bar, a step and a counter that exist",
  { position: Anything },
  ({ position }) => {
    expect(barAt(position)).toBeGreaterThanOrEqual(0);
    expect(barAt(position)).toBeLessThan(loopBars);
    expect(Number.isInteger(stepAt(position))).toBe(true);
    expect(stepAt(position)).toBeGreaterThanOrEqual(0);
    expect(stepAt(position)).toBeLessThan(barSteps);
    expect(progress(position)).toBeGreaterThanOrEqual(0);
    expect(progress(position)).toBeLessThan(1);
    const { bar, beat } = counter(position);
    expect(bar).toBeGreaterThanOrEqual(1);
    expect(bar).toBeLessThanOrEqual(loopBars);
    expect(beat).toBeGreaterThanOrEqual(1);
    expect(beat).toBeLessThanOrEqual(barBeats);
  },
);

it.prop("a cue lands on the first step of its own bar", { bar: Bar }, ({ bar }) => {
  expect(barAt(barStart(bar))).toBe(bar);
  expect(stepAt(barStart(bar))).toBe(0);
  expect(onBeat(barStart(bar))).toBe(true);
});

it.prop(
  "the meter stays between nothing and full, and reads nothing with no steps on",
  { position: Anything, steps: Steps },
  ({ position, steps }) => {
    expect(levelAt(position, steps)).toBeGreaterThanOrEqual(0);
    expect(levelAt(position, steps)).toBeLessThanOrEqual(1);
    expect(
      levelAt(
        position,
        steps.map(() => false),
      ),
    ).toBe(0);
  },
);

it("the meter is full on a step that is on, and falls until the next", () => {
  const steps = Array.from({ length: barSteps }, (_, index) => index % 4 === 0);
  expect(levelAt(0, steps)).toBe(1);
  expect(levelAt(0.5, steps)).toBeLessThan(levelAt(0.25, steps));
  expect(levelAt(1, steps)).toBe(1);
});

it.prop(
  "the crossfader never lifts a deck above full, and never silences both",
  { mix: Anything },
  ({ mix }) => {
    const { a, b } = gains(mix);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThanOrEqual(1);
    expect(b).toBeGreaterThanOrEqual(0);
    expect(b).toBeLessThanOrEqual(1);
    expect(Math.max(a, b)).toBe(1);
  },
);

it.prop(
  "moving the crossfader toward B never raises A or lowers B",
  { from: between(-1, 1), to: between(-1, 1) },
  ({ from, to }) => {
    const [left, right] = [Math.min(from, to), Math.max(from, to)];
    expect(gains(right).a).toBeLessThanOrEqual(gains(left).a);
    expect(gains(right).b).toBeGreaterThanOrEqual(gains(left).b);
  },
);

it.prop("the favoured deck is the louder one", { mix: Anything }, ({ mix }) => {
  const { a, b } = gains(mix);
  const louder = { A: a > b, B: b > a, Both: true };
  expect(louder[sideOf(mix)]).toBe(true);
  expect(sideOf(-heldMix(mix))).toBe(({ A: "B", B: "A", Both: "Both" } as const)[sideOf(mix)]);
});

it("the ends and the centre of the crossfader favour what they say", () => {
  expect(sideOf(-1)).toBe("A");
  expect(sideOf(0)).toBe("Both");
  expect(sideOf(1)).toBe("B");
  expect(gains(0)).toEqual({ a: 1, b: 1 });
  expect(gains(-1)).toEqual({ a: 1, b: 0 });
});
