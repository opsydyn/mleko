import { expect, it } from "vitest";

import { loudest, rest, shown } from "./dj-meters";

it("reads each side of interleaved stereo by its loudest sample, whatever its sign", () => {
  const samples = new Float32Array([0.1, -0.9, -0.4, 0.2, 0.3, 0.5]);
  expect(loudest(samples, 0)).toBeCloseTo(0.4, 6);
  expect(loudest(samples, 1)).toBeCloseTo(0.9, 6);
  expect(loudest(new Float32Array(0), 0)).toBe(0);
});

it("jumps to a hit, sinks back from it, and holds the peak above the level", () => {
  let reading = shown(rest(), 0.8, 100);
  expect(reading.level).toBe(0.8);
  expect(reading.peak.level).toBe(0.8);
  // The signal has gone: the level sinks at once, and the peak stays for its hold.
  reading = shown(reading, 0, 100);
  expect(reading.level).toBeLessThan(0.8);
  expect(reading.level).toBeGreaterThan(0.4);
  expect(reading.peak.level).toBe(0.8);
  // Long after, both have come down to nothing.
  for (let look = 0; look < 100; look++) reading = shown(reading, 0, 100);
  expect(reading.level).toBe(0);
  expect(reading.peak.level).toBe(0);
});

it("lights its over lamp on a sample at full scale, and holds it after the level has sunk", () => {
  expect(shown(rest(), 0.99, 100).over.lit).toBe(false);
  let reading = shown(rest(), 1.2, 100);
  expect(reading.over.lit).toBe(true);
  // A second on, the level has sunk well under full scale and the lamp is still lit.
  for (let look = 0; look < 10; look++) reading = shown(reading, 0.3, 100);
  expect(reading.level).toBeLessThan(0.5);
  expect(reading.over.lit).toBe(true);
  for (let look = 0; look < 10; look++) reading = shown(reading, 0.3, 100);
  expect(reading.over.lit).toBe(false);
});

it("takes a louder hit at once, level and peak both", () => {
  const quiet = shown(rest(), 0.2, 100);
  const loud = shown(quiet, 0.9, 100);
  expect(loud.level).toBe(0.9);
  expect(loud.peak).toEqual({ level: 0.9, age: 0 });
});
