import { expect, it } from "vitest";
import { matchPitch } from "./tempo-match";

it("gives the pitch that brings one tempo onto another", () => {
  expect(matchPitch(134.8, 138)?.pitch).toBeCloseTo(2.374, 2);
  expect(matchPitch(138, 134.8)?.pitch).toBeCloseTo(-2.319, 2);
  expect(matchPitch(128, 128)).toEqual({ pitch: 0, counted: 1 });
});

it("matches a deck counted at half or double time to the same beat", () => {
  // 71.7 is 143.4 counted every other beat: the decks are 3.9% apart, not 48%.
  const up = matchPitch(138, 71.7);
  expect(up?.counted).toBe(2);
  expect(up?.pitch).toBeCloseTo(3.913, 2);
  const down = matchPitch(71.7, 138);
  expect(down?.counted).toBe(0.5);
  expect(down?.pitch).toBeCloseTo(-3.766, 2);
});

it("takes the tempo as counted where that is in reach, though another count is nearer", () => {
  expect(matchPitch(100, 100)?.counted).toBe(1);
  expect(matchPitch(120, 126)?.counted).toBe(1);
});

it("reaches the two ends of the fader, and no further", () => {
  expect(matchPitch(100, 108)?.pitch).toBeCloseTo(8, 9);
  expect(matchPitch(100, 92)?.pitch).toBeCloseTo(-8, 9);
  expect(matchPitch(100, 108.2)).toBeUndefined();
  // Out of reach as counted, and at half and double too.
  expect(matchPitch(120, 150)).toBeUndefined();
});

it("has no answer without a tempo on both sides", () => {
  for (const [base, target] of [
    [0, 128],
    [128, 0],
    [Number.NaN, 128],
    [128, Number.POSITIVE_INFINITY],
  ] as const)
    expect(matchPitch(base, target)).toBeUndefined();
});
