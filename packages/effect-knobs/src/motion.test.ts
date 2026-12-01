import fc from "fast-check";
import { expect, it } from "vitest";
import { atRest, snap, spring, toPosition, toValue, type Range } from "./motion.ts";

const linear: Range = { min: -12, max: 12, taper: "Linear" };
const log: Range = { min: 20, max: 20000, taper: "Log" };

it("round-trips positions through both tapers", () => {
  fc.assert(
    fc.property(fc.double({ min: 0, max: 1, noNaN: true }), (position) => {
      expect(toPosition(linear, toValue(linear, position))).toBeCloseTo(position, 9);
      expect(toPosition(log, toValue(log, position))).toBeCloseTo(position, 9);
    }),
  );
});

it("places the geometric middle of a Log range at half travel", () => {
  expect(toValue(log, 0.5)).toBeCloseTo(Math.sqrt(20 * 20000), 6);
  expect(toValue(linear, 0.5)).toBe(0);
});

it("clamps values outside the range and rejects impossible ranges", () => {
  expect(toPosition(linear, 99)).toBe(1);
  expect(toValue(linear, -3)).toBe(-12);
  expect(() => toValue({ min: 0, max: 1, taper: "Log" }, 0.5)).toThrow("positive min");
  expect(() => toValue({ min: 1, max: 1, taper: "Linear" }, 0.5)).toThrow("max greater");
});

it("rests on a detent only inside its width", () => {
  expect(snap(0.51, [0.5], 0.02)).toBe(0.5);
  expect(snap(0.53, [0.5], 0.02)).toBe(0.53);
});

it("overshoots slightly, then settles exactly on the target", () => {
  let motion = { position: 0, velocity: 0 };
  let peak = 0;
  let frames = 0;
  while (!atRest(motion, 1) && frames < 600) {
    motion = spring(motion, 1, 1000 / 60);
    peak = Math.max(peak, motion.position);
    frames++;
  }
  expect(motion).toEqual({ position: 1, velocity: 0 });
  expect(peak).toBeGreaterThan(1);
  expect(peak).toBeLessThan(1.1);
  expect(frames).toBeLessThan(60);
});

it("stays stable across a very long frame", () => {
  const motion = spring({ position: 0, velocity: 0 }, 1, 60_000);
  expect(Math.abs(motion.position)).toBeLessThan(2);
});
