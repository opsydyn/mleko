import { expect, it } from "vitest";
import { beatSpanAt, estimateBeatOffset, estimateBpm, trackBeats, type BeatSpan } from "./tempo";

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

// Every other beat struck at `weak` of the strength of the ones between.
function accented(bpm: number, seconds: number, weak: number) {
  const samples = pattern(bpm / 2, seconds);
  const beat = (60 / bpm) * rate;
  pattern(bpm / 2, seconds).forEach((value, index) => {
    const at = index + Math.floor(beat);
    if (at < samples.length) samples[at]! += value * weak;
  });
  return samples;
}

it("reads a dance beat whose every other hit is the stronger at its own tempo, not half", () => {
  // A kick under a clap, or a sidechained bar: half the beats rise much less than the rest.
  for (const bpm of [126, 138, 143.4])
    for (const weak of [0.5, 0.3, 0.2]) {
      const found = estimateBpm(accented(bpm, 30, weak), rate);
      expect(Math.abs(found! - bpm), `${bpm} BPM at ${weak} read as ${found}`).toBeLessThan(1);
    }
});

it("still reads a slow beat as slow where nothing falls between its beats", () => {
  for (const bpm of [64, 72, 78]) {
    const found = estimateBpm(pattern(bpm, 30), rate);
    expect(Math.abs(found! - bpm), `${bpm} BPM read as ${found}`).toBeLessThan(1);
  }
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

// A track with a hit at each of `times`, in seconds.
function struckAt(times: ReadonlyArray<number>, seconds: number, level = 0.9) {
  const samples = new Float32Array(rate * seconds);
  for (const time of times) {
    const start = Math.floor(time * rate);
    for (let i = 0; i < 2400 && start + i < samples.length; i++) {
      samples[start + i]! += level * Math.sin(i * 0.91) * Math.exp(-i / 500);
    }
  }
  return samples;
}
// Beat times from `from` to `until`, at a tempo that may change as it goes.
function beatTimes(from: number, until: number, bpmAt: (seconds: number) => number) {
  const times: Array<number> = [];
  for (let at = from; at < until; at += 60 / bpmAt(at)) times.push(at);
  return times;
}
// How far from a beat the spans put each of `times`, at worst, in seconds.
function worstMiss(spans: ReadonlyArray<BeatSpan>, times: ReadonlyArray<number>) {
  let worst = 0;
  for (const time of times) {
    const span = beatSpanAt(spans, time)!;
    worst = Math.max(worst, offBeat(time, span.beat, span.bpm));
  }
  return worst;
}

it("follows a steady beat from the start of a track to its end", () => {
  const times = beatTimes(0.21, 60, () => 120);
  const spans = trackBeats(struckAt(times, 60), rate, 120);
  expect(spans.length).toBeGreaterThan(3);
  expect(spans[0]!.from).toBe(0);
  expect(spans.map((span) => span.from)).toEqual(
    [...spans.map((span) => span.from)].sort((a, b) => a - b),
  );
  for (const span of spans) expect(Math.abs(span.bpm - 120)).toBeLessThan(0.3);
  expect(worstMiss(spans, times)).toBeLessThan(0.01);
});

it("stays on the beat of a long track whose tempo is a little off the one it was given", () => {
  // The tempo is only known to a tenth. Counted from one fixed beat, 120.07 taken as
  // 120 is a tenth of a second out after three minutes.
  const times = beatTimes(0.1, 180, () => 120.07);
  const samples = struckAt(times, 180);
  const fixed = estimateBeatOffset(samples, rate, 120)!;
  expect(Math.max(...times.map((time) => offBeat(time, fixed, 120)))).toBeGreaterThan(0.04);
  expect(worstMiss(trackBeats(samples, rate, 120), times)).toBeLessThan(0.015);
});

it("follows a tempo that drifts as the track goes", () => {
  const times = beatTimes(0.3, 120, (at) => 120 + (6 * at) / 120);
  const spans = trackBeats(struckAt(times, 120), rate, 123);
  expect(worstMiss(spans, times)).toBeLessThan(0.025);
  expect(spans.at(-1)!.bpm).toBeGreaterThan(spans[0]!.bpm + 3);
});

it("picks up a new tempo within a few seconds of a change", () => {
  const times = beatTimes(0, 80, (at) => (at < 40 ? 120 : 128));
  const spans = trackBeats(struckAt(times, 80), rate, 120);
  const settled = times.filter((time) => time < 33 || time > 47);
  expect(worstMiss(spans, settled)).toBeLessThan(0.015);
  expect(Math.abs(beatSpanAt(spans, 20)!.bpm - 120)).toBeLessThan(0.5);
  expect(Math.abs(beatSpanAt(spans, 70)!.bpm - 128)).toBeLessThan(0.5);
});

it("picks up a tempo far from the last one, as after a cut in a mix", () => {
  const times = beatTimes(0, 90, (at) => (at < 45 ? 100 : 140));
  const spans = trackBeats(struckAt(times, 90), rate, 100);
  expect(Math.abs(beatSpanAt(spans, 80)!.bpm - 140)).toBeLessThan(1);
  expect(
    worstMiss(
      spans,
      times.filter((time) => time > 60),
    ),
  ).toBeLessThan(0.015);
});

it("keeps counting through a break, and is on the beat when it comes back", () => {
  const all = beatTimes(0.15, 70, () => 126);
  const played = all.filter((time) => time < 25 || time > 39);
  const spans = trackBeats(struckAt(played, 70), rate, 126);
  expect(worstMiss(spans, all)).toBeLessThan(0.02);
});

it("keeps to the beat where quieter hits fall between the beats", () => {
  const beats = beatTimes(0.1, 60, () => 124);
  const between = beats.map((time) => time + 30 / 124);
  const samples = struckAt(beats, 60);
  struckAt(between, 60, 0.35).forEach((value, index) => (samples[index]! += value));
  expect(worstMiss(trackBeats(samples, rate, 124), beats)).toBeLessThan(0.01);
});

it("counts back from the first beat it finds, where a track opens without one", () => {
  const times = beatTimes(20.2, 70, () => 120);
  const spans = trackBeats(struckAt(times, 70), rate, 120);
  const early = beatSpanAt(spans, 5)!;
  expect(offBeat(5, early.beat, early.bpm)).toBeCloseTo(offBeat(5, 20.2, 120), 2);
});

it("finds no beats to follow in silence, a tone, a short clip or without a tempo", () => {
  expect(trackBeats(new Float32Array(rate * 30), rate, 120)).toEqual([]);
  const tone = Float32Array.from({ length: rate * 30 }, (_, i) => 0.5 * Math.sin(i * 0.0576));
  expect(trackBeats(tone, rate, 120)).toEqual([]);
  expect(trackBeats(pattern(120, 2), rate, 120)).toEqual([]);
  expect(trackBeats(pattern(120, 30), rate, 0)).toEqual([]);
  expect(beatSpanAt([], 10)).toBeUndefined();
});

// Nearer to a record than a drum machine's clicks: a kick that is mostly low end, a bass
// note held under it, and hats on every quarter of the beat. The loudness of the bass
// rises and falls with its own wave, many times between one beat and the next.
function record(bpm: number, seconds: number, lead: number) {
  const samples = new Float32Array(rate * seconds);
  const beat = 60 / bpm;
  for (let i = 0; i < samples.length; i++) {
    samples[i] = 0.35 * Math.sin((2 * Math.PI * 47 * i) / rate);
  }
  for (let at = lead; at < seconds; at += beat) {
    const start = Math.floor(at * rate);
    for (let i = 0; i < 9600 && start + i < samples.length; i++) {
      samples[start + i]! += 0.6 * Math.sin((2 * Math.PI * 58 * i) / rate) * Math.exp(-i / 2400);
    }
    for (let quarter = 0; quarter < 4; quarter++) {
      const hat = Math.floor((at + (quarter * beat) / 4) * rate);
      for (let i = 0; i < 1200 && hat + i < samples.length; i++) {
        samples[hat + i]! += 0.12 * Math.sin(i * 2.1) * Math.exp(-i / 200);
      }
    }
  }
  return samples;
}

it("follows the kick of a record, under a held bass note and hats between the beats", () => {
  const samples = record(138, 90, 0.26);
  const times = beatTimes(0.26, 90, () => 138);
  const spans = trackBeats(samples, rate, 138);
  // A span for nearly every six seconds: it does not lose the beat after the first.
  expect(spans.length).toBeGreaterThanOrEqual(12);
  expect(worstMiss(spans, times)).toBeLessThan(0.015);
  const found = estimateBeatOffset(samples, rate, 138);
  expect(found).toBeDefined();
  expect(offBeat(found!, 0.26, 138)).toBeLessThan(0.015);
});
