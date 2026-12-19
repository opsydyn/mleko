import { expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { PlatterCommand, PlatterReport } from "./platter-protocol";
import fc from "fast-check";
import { append, createPlatter, loaded, opened, render, step, type Platter } from "./platter";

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

it.each(["play", "scratch release", "fractional seek"])(
  "reproduces the decoded stereo samples exactly once %s settles",
  (action) => {
    let platter = at(1);
    platter.motor = 1;
    if (action === "scratch release") {
      platter = step(platter, { _tag: "Grab" }, rate);
      platter = step(platter, { _tag: "Move", seconds: -0.25 + 0.375 / rate }, rate);
      play(platter, 0.1);
      platter = step(platter, { _tag: "Release" }, rate);
    } else if (action === "fractional seek") {
      play(platter, 1);
      platter = step(platter, { _tag: "Seek", seconds: 1 + 0.375 / rate, jump: 1 }, rate);
    }
    play(platter, 1);
    const left = Float32Array.from(
      { length },
      (_, i) => 0.5 * Math.sin((2 * Math.PI * i * 20000) / rate),
    );
    const right = Float32Array.from(
      { length },
      (_, i) => 0.8 * Math.cos((2 * Math.PI * i * 15000) / rate),
    );
    const outLeft = new Float32Array(block),
      outRight = new Float32Array(block);
    render(platter, left, right, outLeft, outRight, rate);
    const end = Math.round(platter.position) + 1;
    expect(outLeft).toEqual(left.subarray(end - block, end));
    expect(outRight).toEqual(right.subarray(end - block, end));
  },
);

it("approaches the settled sample grid without a discontinuity in the read position", () => {
  const platter = createPlatter();
  platter.motor = platter.rate = 1;
  platter.position = 0.49;
  const positions = Float32Array.from({ length: 4096 }, (_, i) => i);
  const out = new Float32Array(2048);
  render(platter, positions, positions, out, out, rate);
  let previous = 0.49;
  for (const position of out) {
    expect(Math.abs(position - previous - 1)).toBeLessThan(0.01);
    previous = position;
  }
  expect(previous).toBe(Math.round(previous));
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
  let platter = at(1);
  platter.motor = 1;
  platter = step(platter, { _tag: "Grab" }, rate);
  platter = step(platter, { _tag: "Move", seconds: 0.5 }, rate);
  play(platter, 0.5);
  expect(platter.position).toBeCloseTo(1.5 * rate, -1);
  // The motor is on, but a hand on the record wins.
  expect(Math.abs(platter.rate)).toBeLessThan(0.01);
});

it("plays backwards when the hand pulls the record back", () => {
  let platter = at(2);
  platter = step(platter, { _tag: "Grab" }, rate);
  platter = step(platter, { _tag: "Move", seconds: -0.5 }, rate);
  const heard = play(platter, 0.05);
  expect(platter.rate).toBeLessThan(0);
  expect(platter.position).toBeLessThan(2 * rate);
  const moving = heard.filter((sample) => sample !== 0);
  expect(moving.length).toBeGreaterThan(100);
  expect(moving.at(-1)!).toBeLessThan(moving[0]!);
});

it("returns to the motor's speed once the hand lets go and the record has caught up", () => {
  let platter = at(1);
  platter.motor = 1;
  platter = step(platter, { _tag: "Grab" }, rate);
  platter = step(platter, { _tag: "Move", seconds: 0.2 }, rate);
  play(platter, 0.5);
  platter = step(platter, { _tag: "Release" }, rate);
  play(platter, 1);
  expect(platter.rate).toBeCloseTo(1, 3);
  expect(platter.position).toBeGreaterThan(2 * rate);
});

it("keeps following a target set after release, as a coasting wheel does", () => {
  let platter = at(1);
  platter = step(platter, { _tag: "Move", seconds: 0.5 }, rate);
  play(platter, 0.5);
  expect(platter.following).toBe(false);
  expect(platter.position).toBeCloseTo(1.5 * rate, -1);
});

it("stops at either end of the buffer and reports reaching the end once", () => {
  let start = at(0.01);
  start = step(start, { _tag: "Grab" }, rate);
  start = step(start, { _tag: "Move", seconds: -5 }, rate);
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

it("plays the final decoded sample once at normal speed before falling silent", () => {
  const platter = createPlatter();
  platter.motor = platter.rate = 1;
  const source = Float32Array.of(0, 0.25, -0.5, 0.75);
  const out = new Float32Array(5);
  render(platter, source, source, out, out, rate);
  expect(out).toEqual(Float32Array.of(0.25, -0.5, 0.75, 0, 0));
  expect(platter.ended).toBe(true);
});

it("waits, silent and still at speed, at the edge of a track still decoding", () => {
  const platter = createPlatter();
  platter.motor = platter.rate = 1;
  const opening = Float32Array.of(0, 0.25, -0.5, 0.75);
  const out = new Float32Array(5);
  render(platter, opening, opening, out, out, rate, false);
  expect(out).toEqual(Float32Array.of(0.25, -0.5, 0.75, 0, 0));
  expect(platter.ended).toBe(false);
  expect(platter.rate).toBe(1);
  // The rest arrives: the needle goes on from the sample after the last it had, at once.
  const whole = Float32Array.of(0, 0.25, -0.5, 0.75, 0.125, -0.375, 0.5, 0, 0);
  const next = new Float32Array(3);
  render(platter, whole, whole, next, next, rate, true);
  expect(next).toEqual(Float32Array.of(0.125, -0.375, 0.5));
});

it("counts each block the moving needle starves in, and only those", () => {
  const platter = createPlatter();
  platter.motor = platter.rate = 1;
  const opening = Float32Array.of(0, 0.25, -0.5, 0.75);
  const out = new Float32Array(3);
  // The opening still has samples to give: nothing starves.
  render(platter, opening, opening, out, out, rate, false);
  expect(platter.underruns).toBe(0);
  // Every sample of the next three blocks is past the edge; a block counts once.
  for (let blocks = 0; blocks < 3; blocks++)
    render(platter, opening, opening, out, out, rate, false);
  expect(platter.underruns).toBe(3);
  // The rest arrives, and the needle plays on: the count stands.
  const whole = Float32Array.of(0, 0.25, -0.5, 0.75, 0.125, -0.375, 0.5, 0, 0);
  render(platter, whole, whole, out, out, rate, true);
  expect(platter.underruns).toBe(3);
});

it("does not count a track's end, a needle at rest at the edge, or one in a hand", () => {
  const opening = Float32Array.of(0, 0.25, -0.5, 0.75);
  const out = new Float32Array(8);
  // A whole track that ends is not starved.
  const ending = createPlatter();
  ending.motor = ending.rate = 1;
  render(ending, opening, opening, out, out, rate, true);
  render(ending, opening, opening, out, out, rate, true);
  expect(ending.underruns).toBe(0);
  // A stopped record at the edge of an opening is waiting, not starved.
  const resting = createPlatter();
  resting.position = 3;
  render(resting, opening, opening, out, out, rate, false);
  expect(resting.underruns).toBe(0);
  // A count survives the deck's commands.
  const counted = { ...createPlatter(), underruns: 2 };
  expect(step(counted, { _tag: "Seek", seconds: 0, jump: 1 }, rate).underruns).toBe(2);
  expect(step(counted, { _tag: "Transport", on: true }, rate).underruns).toBe(2);
});

it("plays an opening exactly as the whole track plays it, swapped in mid-flight", () => {
  const whole = createPlatter();
  const opened = createPlatter();
  whole.motor = opened.motor = 1;
  const out = new Float32Array(block);
  const heardWhole: number[] = [];
  const heardOpened: number[] = [];
  const opening = ramp.subarray(0, rate);
  for (let done = 0; done < 2 * rate; done += block) {
    render(whole, ramp, ramp, out, out, rate);
    heardWhole.push(...out);
    // The rest arrives half a second in, well before the opening's second runs out.
    const arrived = done >= rate / 2;
    render(opened, arrived ? ramp : opening, arrived ? ramp : opening, out, out, rate, arrived);
    heardOpened.push(...out);
  }
  expect(heardOpened).toEqual(heardWhole);
});

it.each(["start", "end"])("returns control to the motor after dragging beyond the %s", (edge) => {
  let platter = at(2);
  platter.motor = 1;
  platter = step(platter, { _tag: "Grab" }, rate);
  platter = step(platter, { _tag: "Move", seconds: edge === "start" ? -3 : 3 }, rate);
  play(platter, 0.5);
  expect(platter.ended).toBe(false);
  platter = step(platter, { _tag: "Release" }, rate);
  play(platter, 1);
  if (edge === "start") {
    expect(platter.position).toBeGreaterThan(rate * 0.9);
    expect(platter.rate).toBe(1);
  } else {
    expect(platter.ended).toBe(true);
    expect(platter.position).toBe(length - 1);
  }
});

it("reads between samples at a fractional speed", () => {
  let platter = at(1);
  platter = step(platter, { _tag: "Grab" }, rate);
  platter = step(platter, { _tag: "Move", seconds: 10 / rate }, rate);
  const heard = play(platter, 0.01).filter((sample) => sample !== 0);
  // Ten samples of travel spread over many output samples, each step under a sample.
  const steps = heard.slice(1).map((sample, index) => (sample - heard[index]!) * length);
  expect(steps.every((step) => step >= 0 && step < 1)).toBe(true);
});

it("stays exactly where a stopped record is put down, even while spinning down", () => {
  let platter = at(0);
  platter.motor = 1;
  play(platter, 1);
  platter.motor = 0;
  play(platter, 0.01);
  expect(platter.rate).toBeGreaterThan(0);
  platter = step(platter, { _tag: "Seek", seconds: 2, jump: 1 }, rate);
  play(platter, 0.2);
  expect(platter.position).toBe(2 * rate);
});

it("keeps playing from a jump made while the motor is on", () => {
  let platter = at(0);
  platter.motor = 1;
  play(platter, 1);
  platter = step(platter, { _tag: "Seek", seconds: 3, jump: 1 }, rate);
  play(platter, 0.1);
  expect(platter.position).toBeGreaterThan(3 * rate + 0.09 * rate);
});

it("adds successive hand movements together before the record has caught up", () => {
  let platter = at(1);
  platter = step(platter, { _tag: "Grab" }, rate);
  platter = step(platter, { _tag: "Move", seconds: 0.2 }, rate);
  platter = step(platter, { _tag: "Move", seconds: 0.3 }, rate);
  expect(platter.target).toBeCloseTo(1.5 * rate, 6);
  play(platter, 0.5);
  expect(platter.position).toBeCloseTo(1.5 * rate, -1);
});

const motion = PlatterCommand.cases;

it.prop(
  "a motion command produces a new platter and preserves the previous state",
  { command: Schema.Union([motion.Motor, motion.Grab, motion.Release, motion.Move, motion.Seek]) },
  ({ command }) => {
    const original = Object.freeze(at(1));
    expect(step(original, command, rate)).not.toBe(original);
  },
);

it("accepts structured-cloned stereo loads and timestamped end reports", () => {
  const load = {
    _tag: "Load",
    left: Float32Array.of(-1),
    right: Float32Array.of(0.5),
    complete: false,
  };
  const report = { _tag: "Ended", seconds: 1, contextTime: 1.25, jump: 2, underruns: 3 };
  expect(Schema.is(PlatterCommand)(structuredClone(load))).toBe(true);
  expect(Schema.is(PlatterReport)(structuredClone(report))).toBe(true);
  expect(Schema.is(PlatterReport)({ ...report, contextTime: undefined })).toBe(false);
  expect(Schema.is(PlatterReport)({ ...report, underruns: -1 })).toBe(false);
  expect(Schema.is(PlatterReport)({ ...report, underruns: undefined })).toBe(false);
  const grid = { _tag: "Grid", spans: [{ from: 0, bpm: 124, beat: 0.2 }], count: 2 };
  expect(Schema.is(PlatterCommand)(structuredClone(grid))).toBe(true);
  expect(Schema.is(PlatterCommand)({ ...grid, count: 0 })).toBe(false);
  expect(Schema.is(PlatterCommand)({ ...grid, spans: [{ from: 0, bpm: -1, beat: 0 }] })).toBe(
    false,
  );
});

it("starts and stops the DJ transport immediately and returns to its persistent tempo after a nudge", () => {
  let p = step(at(1), { _tag: "Tempo", ratio: 1.25 }, rate);
  p = step(p, { _tag: "Transport", on: true }, rate);
  play(p, 0.01);
  expect(p.position - rate).toBeCloseTo(511 * 1.25, 6);
  p = step(p, { _tag: "Nudge", bend: -0.04 }, rate);
  play(p, 0.5);
  expect(p.rate).toBeCloseTo(1.2, 4);
  p = step(p, { _tag: "Nudge", bend: 0 }, rate);
  play(p, 0.5);
  expect(p.rate).toBeCloseTo(1.25, 4);
  p = step(p, { _tag: "Transport", on: false }, rate);
  const end = p.position;
  expect(play(p, 0.1).every((v) => v === 0)).toBe(true);
  expect(p.position).toBe(end);
});

it("keeps treble at fractional DJ tempo and rejects ultrasonic source content when speeding up", () => {
  const measure = (hz: number, ratio: number) => {
    const source = Float32Array.from({ length: rate }, (_, i) =>
      Math.sin((2 * Math.PI * hz * i) / rate),
    );
    let p = step(at(0.11), { _tag: "Tempo", ratio }, rate);
    p = step(p, { _tag: "Transport", on: true }, rate);
    const out = new Float32Array(rate / 10);
    render(p, source, source, out, out, rate);
    return 10 * Math.log10((2 * out.reduce((sum, v) => sum + v * v, 0)) / out.length);
  };
  expect(Math.abs(measure(18000, 1.08))).toBeLessThan(0.1);
  expect(Math.abs(measure(20000, 0.92))).toBeLessThan(0.1);
  expect(measure(20000, 1.5)).toBeLessThan(-65);
  expect(measure(20000, 2)).toBeLessThan(-65);
});

/** A track whose every sample differs from its neighbours, and its two channels apart. */
const track = (length: number) => ({
  left: Float32Array.from({ length }, (_, index) => Math.sin(index * 0.37) * 0.8),
  right: Float32Array.from({ length }, (_, index) => Math.cos(index * 0.11) * 0.6),
});

// A seek past what has arrived goes there and waits, silent, for the audio to come
// (docs/adr/0032-listening-like-a-streaming-service.md). It is not a starved deck.
it("waits where it was sought past what has come, uncounted, and plays from there once it comes", () => {
  const whole = track(1000);
  const room = opened(1000);
  append(room, whole.left.subarray(0, 100), whole.right.subarray(0, 100), false);
  const platter = step(
    { ...createPlatter(), motor: 1, rate: 1 },
    { _tag: "Seek", seconds: 600 / rate, jump: 1 },
    rate,
  );
  const out = new Float32Array(32).fill(1);
  for (let blocks = 0; blocks < 3; blocks++)
    render(platter, room.left, room.right, out, out, rate, room.complete, room.filled);
  expect(out).toEqual(new Float32Array(32));
  expect(platter.position).toBe(600);
  expect(platter.underruns).toBe(0);
  expect(platter.ended).toBe(false);
  // The audio reaches the sought place: the needle plays on from it, at speed.
  append(room, whole.left.subarray(100, 700), whole.right.subarray(100, 700), false);
  const heardLeft = new Float32Array(4);
  const heardRight = new Float32Array(4);
  render(platter, room.left, room.right, heardLeft, heardRight, rate, room.complete, room.filled);
  expect(heardLeft).toEqual(whole.left.subarray(600, 604));
  expect(heardRight).toEqual(whole.right.subarray(600, 604));
});

it("counts a needle that runs off the edge once it has played on from a sought place", () => {
  const whole = track(1000);
  const room = opened(1000);
  append(room, whole.left.subarray(0, 610), whole.right.subarray(0, 610), false);
  const platter = step(
    { ...createPlatter(), motor: 1, rate: 1 },
    { _tag: "Seek", seconds: 600 / rate, jump: 1 },
    rate,
  );
  const out = new Float32Array(32);
  // It plays the ten samples from the sought place, then runs off the edge: that starves.
  render(platter, room.left, room.right, out, out, rate, room.complete, room.filled);
  render(platter, room.left, room.right, out, out, rate, room.complete, room.filled);
  expect(platter.underruns).toBe(2);
  expect(platter.position).toBe(609);
});

// A hand on the jog wheel drags the record only as far as has come: the edge of what has
// arrived stops it, as a track's end does. It is the hand, not a starved deck, and is not
// counted. Let go, the motor plays on from there as the audio comes
// (docs/adr/0032-listening-like-a-streaming-service.md).
it("stops a hand dragging past what has come at its edge, uncounted, and plays on once it comes", () => {
  const whole = track(1000);
  const room = opened(1000);
  append(room, whole.left.subarray(0, 100), whole.right.subarray(0, 100), false);
  let platter = step({ ...createPlatter(), motor: 1, rate: 1 }, { _tag: "Grab" }, rate);
  platter = step(platter, { _tag: "Move", seconds: 600 / rate }, rate);
  const out = new Float32Array(32);
  for (let blocks = 0; blocks < 8; blocks++)
    render(platter, room.left, room.right, out, out, rate, room.complete, room.filled);
  expect(platter.position).toBe(99);
  expect(platter.target).toBe(99);
  expect(platter.underruns).toBe(0);
  // Let go: the motor spins the held record up from the edge, as the rest arrives. It
  // does not run on to where the hand had reached for.
  platter = step(platter, { _tag: "Release" }, rate);
  append(room, whole.left.subarray(100, 700), whole.right.subarray(100, 700), false);
  for (let blocks = 0; blocks < 8; blocks++)
    render(platter, room.left, room.right, out, out, rate, room.complete, room.filled);
  expect(platter.position).toBeGreaterThan(105);
  expect(platter.position).toBeLessThan(99 + 8 * 32);
  expect(platter.following).toBe(false);
  expect(platter.underruns).toBe(0);
});

it("ends where a track stopped short, when it was sought past where it stopped", () => {
  const whole = track(1000);
  const room = opened(1000);
  append(room, whole.left.subarray(0, 100), whole.right.subarray(0, 100), false);
  const platter = step(
    { ...createPlatter(), motor: 1, rate: 1 },
    { _tag: "Seek", seconds: 600 / rate, jump: 1 },
    rate,
  );
  const out = new Float32Array(32);
  render(platter, room.left, room.right, out, out, rate, room.complete, room.filled);
  // The rest will never come: the track is as long as what came, and the needle ends.
  append(room, new Float32Array(0), new Float32Array(0), true);
  render(platter, room.left, room.right, out, out, rate, room.complete, room.filled);
  expect(platter.ended).toBe(true);
  expect(platter.position).toBe(99);
});

it("plays a track appended in pieces exactly as a Load of what has come, whenever they come", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 3000 }),
      fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { maxLength: 30 }),
      // Before each block, how many of the pieces still to come arrive.
      fc.array(fc.integer({ min: 0, max: 3 }), { minLength: 1, maxLength: 60 }),
      fc.constantFrom(1, 0.93, 1.5),
      fc.integer({ min: 1, max: 200 }),
      (length, cuts, arrivals, tempo, size) => {
        const whole = track(length);
        const at = [...new Set(cuts.map((cut) => Math.floor(cut * length)))].sort((a, b) => a - b);
        const ends = [...at, length].filter((end, index, all) => end > (all[index - 1] ?? 0));
        const pieces = ends.map((end, index) => [ends[index - 1] ?? 0, end] as const);
        const appended = opened(length);
        const growing = { ...createPlatter(), motor: 1, rate: tempo, tempo };
        const reference = { ...growing };
        const outA = new Float32Array(size),
          outB = new Float32Array(size);
        const outC = new Float32Array(size),
          outD = new Float32Array(size);
        let given = 0;
        for (const arriving of [...arrivals, pieces.length]) {
          for (const [from, to] of pieces.slice(given, given + arriving))
            append(
              appended,
              whole.left.slice(from, to),
              whole.right.slice(from, to),
              to === length,
            );
          given = Math.min(pieces.length, given + arriving);
          const filled = pieces[given - 1]?.[1] ?? 0;
          render(
            growing,
            appended.left,
            appended.right,
            outA,
            outB,
            rate,
            appended.complete,
            appended.filled,
          );
          // Today's path: the whole of what has come, sent again as one Load.
          const sent = loaded(
            whole.left.slice(0, filled),
            whole.right.slice(0, filled),
            filled === length,
          );
          render(reference, sent.left, sent.right, outC, outD, rate, sent.complete);
          expect(appended.filled).toBe(filled);
          expect(outA).toEqual(outC);
          expect(outB).toEqual(outD);
          expect(growing).toEqual(reference);
        }
        expect(appended.complete).toBe(true);
        expect(appended.left).toEqual(whole.left);
        expect(appended.right).toEqual(whole.right);
      },
    ),
    { numRuns: 300 },
  );
});

it("keeps a piece to the room the track was opened with, and ends a shorter one where it stops", () => {
  const whole = track(10);
  const room = opened(6);
  append(room, whole.left.subarray(0, 4), whole.right.subarray(0, 4), false);
  expect(room.complete).toBe(false);
  // More than there is room for: what fits is kept, and the track is whole.
  append(room, whole.left.subarray(4), whole.right.subarray(4), false);
  expect(room.filled).toBe(6);
  expect(room.complete).toBe(true);
  expect(room.left).toEqual(whole.left.subarray(0, 6));
  // A track that stops short of its room is whole at what came: the needle ends there.
  const short = opened(10);
  append(short, whole.left.subarray(0, 3), whole.right.subarray(0, 3), true);
  expect(short.complete).toBe(true);
  const platter = { ...createPlatter(), motor: 1, rate: 1 };
  const out = new Float32Array(5);
  render(platter, short.left, short.right, out, out, rate, short.complete, short.filled);
  expect(platter.ended).toBe(true);
  expect(platter.position).toBe(2);
});

it("waits at the start, counting the blocks it starves, while nothing of an opened track has come", () => {
  const empty = opened(100);
  const platter = { ...createPlatter(), motor: 1, rate: 1 };
  const out = new Float32Array(8).fill(1);
  render(platter, empty.left, empty.right, out, out, rate, empty.complete, empty.filled);
  render(platter, empty.left, empty.right, out, out, rate, empty.complete, empty.filled);
  expect(out).toEqual(new Float32Array(8));
  expect(platter.position).toBe(0);
  expect(platter.underruns).toBe(2);
  expect(platter.ended).toBe(false);
});
