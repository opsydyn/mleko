import { expect, it } from "vitest";
import { estimateBeatOffset, estimateBpm } from "./tempo";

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

// How far `found` is from a beat that falls at `lead` and every `60 / bpm` after, in seconds.
function offBeat(found: number, lead: number, bpm: number) {
  const period = 60 / bpm;
  const apart = (((found - lead) % period) + period) % period;
  return Math.min(apart, period - apart);
}
// `body` after `seconds` of silence.
function delayed(body: Float32Array, seconds: number, sampleRate = rate) {
  const track = new Float32Array(Math.round(seconds * sampleRate) + body.length);
  track.set(body, track.length - body.length);
  return track;
}

it("finds a beat that falls on zero", () => {
  for (const bpm of [90, 120, 128, 174]) {
    const found = estimateBeatOffset(pattern(bpm, 20), rate, bpm);
    expect(found, `${bpm} BPM`).toBeDefined();
    expect(offBeat(found!, 0, bpm), `${bpm} BPM read as ${found}`).toBeLessThan(0.01);
  }
});

it("finds where the beat falls when the track does not start on one", () => {
  for (const [bpm, lead] of [
    [120, 0.137],
    [120, 0.31],
    [96, 0.5],
    [128, 0.05],
    [140, 1.234],
    [174, 0.2],
  ] as const) {
    const found = estimateBeatOffset(delayed(pattern(bpm, 20), lead), rate, bpm);
    expect(found, `${bpm} BPM from ${lead}`).toBeDefined();
    expect(offBeat(found!, lead, bpm), `${bpm} BPM from ${lead} read as ${found}`).toBeLessThan(
      0.01,
    );
  }
});

it("gives the offset as a time within the first beat", () => {
  const found = estimateBeatOffset(delayed(pattern(120, 20), 1.234), rate, 120)!;
  expect(found).toBeGreaterThanOrEqual(0);
  expect(found).toBeLessThan(0.5);
});

it("keeps to the beat, not the quieter hits between the beats", () => {
  const found = estimateBeatOffset(delayed(pattern(124, 20, 0.35), 0.1), rate, 124)!;
  expect(offBeat(found, 0.1, 124)).toBeLessThan(0.01);
});

it("counts from the start of a long track, though it listens to a stretch in the middle", () => {
  const found = estimateBeatOffset(delayed(pattern(120, 140), 0.21), rate, 120)!;
  expect(offBeat(found, 0.21, 120)).toBeLessThan(0.01);
});

it("lines up with the tempo it is given by the estimate, on a clip", () => {
  const track = delayed(pattern(126, 20), 0.18);
  const bpm = estimateBpm(track, rate)!;
  const found = estimateBeatOffset(track, rate, bpm)!;
  // Judged in the middle of the clip, where a tenth of a beat a minute has not drifted.
  const beats = Math.round((10 - found) / (60 / bpm));
  expect(offBeat(found + beats * (60 / bpm), 0.18, 126)).toBeLessThan(0.015);
});

it("finds no beat to stand on in silence, a tone, or without a tempo", () => {
  expect(estimateBeatOffset(new Float32Array(rate * 10), rate, 120)).toBeUndefined();
  const tone = Float32Array.from({ length: rate * 10 }, (_, i) => 0.5 * Math.sin(i * 0.0576));
  expect(estimateBeatOffset(tone, rate, 120)).toBeUndefined();
  expect(estimateBeatOffset(pattern(120, 20), rate, 0)).toBeUndefined();
  expect(estimateBeatOffset(pattern(120, 20), rate, Number.NaN)).toBeUndefined();
});

it("reads the same tempo and beat at 44.1 kHz as at 48", () => {
  const cd = 44100;
  const samples = new Float32Array(cd * 20);
  const beat = (60 / 120) * cd;
  for (let at = 0.25 * cd; at < samples.length; at += beat) {
    for (let i = 0; i < 2200 && at + i < samples.length; i++) {
      samples[Math.floor(at) + i]! += 0.9 * Math.sin(i * 0.99) * Math.exp(-i / 460);
    }
  }
  expect(Math.abs(estimateBpm(samples, cd)! - 120)).toBeLessThan(0.15);
  expect(offBeat(estimateBeatOffset(samples, cd, 120)!, 0.25, 120)).toBeLessThan(0.01);
});
