import { expect, it } from "vitest";
import {
  apply,
  createPlatter,
  grab,
  moveHand,
  release,
  render,
  seek,
  type Platter,
} from "./platter";

const rate = 48000;
// A buffer whose every sample is its own index, scaled, so output shows where it was read.
const length = rate * 4;
const ramp = Float32Array.from({ length }, (_, index) => index / length);
const block = 128;

function play(platter: Platter, seconds: number) {
  const out = new Float32Array(block);
  const heard: number[] = [];
  for (let done = 0; done < seconds * rate; done += block) {
    render(platter, ramp, ramp, out, out, rate);
    heard.push(...out);
  }
  return heard;
}
const at = (seconds: number) => {
  const platter = createPlatter();
  platter.position = seconds * rate;
  return platter;
};

it("stays silent and still while the motor is off", () => {
  const platter = at(1);
  const heard = play(platter, 0.2);
  expect(platter.position).toBe(rate);
  expect(heard.every((sample) => sample === 0)).toBe(true);
});

it("spins up to speed and then plays the buffer in step with time", () => {
  const platter = at(0);
  platter.motor = 1;
  play(platter, 1);
  expect(platter.rate).toBeCloseTo(1, 3);
  // A short spin-up costs a little distance, not much.
  expect(platter.position).toBeGreaterThan(0.9 * rate);
  expect(platter.position).toBeLessThan(rate);
  const before = platter.position;
  const heard = play(platter, 0.5);
  // Whole blocks are rendered, so compare against what was actually produced.
  expect(platter.position - before).toBeCloseTo(heard.length, 0);
  expect(heard.at(-1)!).toBeCloseTo(platter.position / length, 4);
});

it("slows to a stop when the motor is switched off", () => {
  const platter = at(0);
  platter.motor = 1;
  play(platter, 1);
  platter.motor = 0;
  play(platter, 1);
  expect(platter.rate).toBe(0);
  const rested = platter.position;
  play(platter, 0.2);
  expect(platter.position).toBe(rested);
});

it("follows a hand forwards to where it was put, and holds there", () => {
  const platter = at(1);
  platter.motor = 1;
  grab(platter);
  moveHand(platter, 1.5 * rate);
  play(platter, 0.5);
  expect(platter.position).toBeCloseTo(1.5 * rate, -1);
  // The motor is on, but a hand on the record wins.
  expect(Math.abs(platter.rate)).toBeLessThan(0.01);
});

it("plays backwards when the hand pulls the record back", () => {
  const platter = at(2);
  grab(platter);
  moveHand(platter, 1.5 * rate);
  const heard = play(platter, 0.05);
  expect(platter.rate).toBeLessThan(0);
  expect(platter.position).toBeLessThan(2 * rate);
  const moving = heard.filter((sample) => sample !== 0);
  expect(moving.length).toBeGreaterThan(100);
  expect(moving.at(-1)!).toBeLessThan(moving[0]!);
});

it("returns to the motor's speed once the hand lets go and the record has caught up", () => {
  const platter = at(1);
  platter.motor = 1;
  grab(platter);
  moveHand(platter, 1.2 * rate);
  play(platter, 0.5);
  release(platter);
  play(platter, 1);
  expect(platter.rate).toBeCloseTo(1, 3);
  expect(platter.position).toBeGreaterThan(2 * rate);
});

it("keeps following a target set after release, as a coasting wheel does", () => {
  const platter = at(1);
  moveHand(platter, 1.5 * rate);
  play(platter, 0.5);
  expect(platter.following).toBe(false);
  expect(platter.position).toBeCloseTo(1.5 * rate, -1);
});

it("stops at either end of the buffer and reports reaching the end once", () => {
  const start = at(0.01);
  grab(start);
  moveHand(start, -5 * rate);
  play(start, 0.5);
  expect(start.position).toBe(0);
  expect(start.ended).toBe(false);

  const end = at(3.9);
  end.motor = 1;
  const heard = play(end, 1);
  expect(end.position).toBe(length - 1);
  expect(end.ended).toBe(true);
  expect(end.rate).toBe(0);
  expect(heard.at(-1)).toBe(0);
  expect(heard.every(Number.isFinite)).toBe(true);
});

it("reads between samples at a fractional speed", () => {
  const platter = at(1);
  grab(platter);
  moveHand(platter, rate + 10);
  const heard = play(platter, 0.01).filter((sample) => sample !== 0);
  // Ten samples of travel spread over many output samples, each step under a sample.
  const steps = heard.slice(1).map((sample, index) => (sample - heard[index]!) * length);
  expect(steps.every((step) => step >= 0 && step < 1)).toBe(true);
});

it("stays exactly where a stopped record is put down, even while spinning down", () => {
  const platter = at(0);
  platter.motor = 1;
  play(platter, 1);
  platter.motor = 0;
  play(platter, 0.01);
  expect(platter.rate).toBeGreaterThan(0);
  seek(platter, 2 * rate);
  play(platter, 0.2);
  expect(platter.position).toBe(2 * rate);
});

it("keeps playing from a jump made while the motor is on", () => {
  const platter = at(0);
  platter.motor = 1;
  play(platter, 1);
  seek(platter, 3 * rate);
  play(platter, 0.1);
  expect(platter.position).toBeGreaterThan(3 * rate + 0.09 * rate);
});

it("adds successive hand movements together before the record has caught up", () => {
  const platter = at(1);
  apply(platter, { type: "grab" }, rate);
  apply(platter, { type: "move", seconds: 0.2 }, rate);
  apply(platter, { type: "move", seconds: 0.3 }, rate);
  expect(platter.target).toBeCloseTo(1.5 * rate, 6);
  play(platter, 0.5);
  expect(platter.position).toBeCloseTo(1.5 * rate, -1);
});
