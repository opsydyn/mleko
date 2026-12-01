import { expect, it } from "vitest";
import { estimateBpm } from "./tempo";

const rate = 48000;
// A drum-machine pattern: a loud hit on each beat, with optional quieter hits between.
function pattern(bpm: number, seconds: number, offbeat = 0) {
  const samples = new Float32Array(rate * seconds);
  const beat = (60 / bpm) * rate;
  const hit = (start: number, level: number) => {
    for (let i = 0; i < 2400 && start + i < samples.length; i++) {
      // A decaying burst of a fixed, noise-like waveform.
      samples[Math.floor(start) + i]! += level * Math.sin(i * 0.91) * Math.exp(-i / 500);
    }
  };
  for (let at = 0; at < samples.length; at += beat) {
    hit(at, 0.9);
    if (offbeat > 0) hit(at + beat / 2, offbeat);
  }
  return samples;
}

it("finds the tempo of a steady beat across the usual range", () => {
  for (const bpm of [90, 120, 128, 140, 174]) {
    const found = estimateBpm(pattern(bpm, 20), rate);
    expect(found, `${bpm} BPM`).toBeDefined();
    expect(Math.abs(found! - bpm), `${bpm} BPM read as ${found}`).toBeLessThan(1);
  }
});

it("reads the beat, not the quieter hits between the beats", () => {
  const found = estimateBpm(pattern(124, 20, 0.35), rate);
  expect(Math.abs(found! - 124)).toBeLessThan(1);
});

it("is not thrown by a track that starts after a silence", () => {
  const lead = new Float32Array(rate * 3);
  const body = pattern(132, 20);
  const track = new Float32Array(lead.length + body.length);
  track.set(body, lead.length);
  expect(Math.abs(estimateBpm(track, rate)! - 132)).toBeLessThan(1);
});

it("declines to name a tempo for silence, a steady tone or a clip too short to tell", () => {
  expect(estimateBpm(new Float32Array(rate * 10), rate)).toBeUndefined();
  const tone = Float32Array.from({ length: rate * 10 }, (_, i) => 0.5 * Math.sin(i * 0.0576));
  expect(estimateBpm(tone, rate)).toBeUndefined();
  expect(estimateBpm(pattern(120, 2), rate)).toBeUndefined();
});
