import { expect, it } from "vitest";
import { lowBand } from "./band";

const rate = 48000;
// A block of interleaved stereo, the same tone on both sides.
const tone = (hertz: number, level: number, frames = 800) => {
  const pcm = new Float32Array(frames * 2);
  for (let i = 0; i < frames; i++) {
    const sample = level * Math.sin((2 * Math.PI * hertz * i) / rate);
    pcm[2 * i] = sample;
    pcm[2 * i + 1] = sample;
  }
  return pcm;
};

it("lets a bass note through nearly whole, and holds a high one back", () => {
  const bass = lowBand(tone(60, 0.8), rate);
  const treble = lowBand(tone(5000, 0.8), rate);
  expect(bass).toBeGreaterThan(0.6);
  expect(bass).toBeLessThanOrEqual(0.8);
  expect(treble).toBeLessThan(0.05);
});

it("reads silence as nothing, and an empty block as nothing", () => {
  expect(lowBand(new Float32Array(1600), rate)).toBe(0);
  expect(lowBand(new Float32Array(0), rate)).toBe(0);
});

it("follows the level of what it is given", () => {
  const quiet = lowBand(tone(80, 0.2), rate);
  const loud = lowBand(tone(80, 0.8), rate);
  expect(loud / quiet).toBeCloseTo(4, 3);
});

it("reads the two sides together: a note on one side is half as much", () => {
  const both = tone(60, 0.8);
  const one = tone(60, 0.8);
  for (let i = 1; i < one.length; i += 2) one[i] = 0;
  expect(lowBand(one, rate) / lowBand(both, rate)).toBeCloseTo(0.5, 5);
});

it("moves its cutoff when asked: a lower one holds back more of the same note", () => {
  const note = tone(200, 0.8);
  expect(lowBand(note, rate, 60)).toBeLessThan(lowBand(note, rate, 400));
});
