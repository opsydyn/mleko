import { expect, it } from "vitest";

import { barBeat } from "./dj-beat";

// Eight beats, an eighth of the track apart, the first a little way in.
const beats = [0.05, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75];

it("has no beat before the first, nor where none was found", () => {
  expect(barBeat(beats, 0)).toBeNull();
  expect(barBeat(beats, 0.049)).toBeNull();
  expect(barBeat([], 0.5)).toBeNull();
});

it("counts four beats to the bar from the first beat", () => {
  expect(barBeat(beats, 0.05)).toBe(0);
  expect(barBeat(beats, 0.149)).toBe(0);
  expect(barBeat(beats, 0.15)).toBe(1);
  expect(barBeat(beats, 0.4)).toBe(3);
  expect(barBeat(beats, 0.45)).toBe(0);
  // Past the last beat found, the track is still in that beat.
  expect(barBeat(beats, 1)).toBe(3);
});

it("counts from where the DJ set bar 1, both ways", () => {
  expect(barBeat(beats, 0.25, 2)).toBe(0);
  expect(barBeat(beats, 0.36, 2)).toBe(1);
  // The two beats before bar 1 are the last two of the bar before it.
  expect(barBeat(beats, 0.05, 2)).toBe(2);
  expect(barBeat(beats, 0.15, 2)).toBe(3);
});
