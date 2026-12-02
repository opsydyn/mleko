import { expect, it } from "@effect/vitest";
import { Effect, Fiber, Schema, Stream } from "effect";

import {
  clockHeard,
  clockTempo,
  emptyClock,
  type ClockBeat,
  type ClockState,
} from "./midi-clock.ts";
import { midiEvents, parse, type MidiEvent } from "./midi.ts";

const tick = parse([0xf8]);
const start = parse([0xfa]);
const resume = parse([0xfb]);
const stop = parse([0xfc]);
// A clock sends 24 ticks to the beat.
const gap = (bpm: number) => 60000 / bpm / 24;

interface Run {
  readonly clock: ClockState;
  readonly beats: ReadonlyArray<ClockBeat>;
  readonly at: number;
}
const fresh = (at = 1000): Run => ({ clock: emptyClock, beats: [], at });
const hear = (run: Run, message: typeof tick, at = run.at): Run => {
  const heard = clockHeard(run.clock, message, at);
  return {
    clock: heard.clock,
    beats: [...run.beats, ...[heard.beat].filter((beat) => beat !== undefined)],
    at,
  };
};
// `count` ticks at `bpm`, each `wobble(index)` milliseconds off its true time.
const ticking = (run: Run, bpm: number, count: number, wobble = (_index: number) => 0): Run => {
  let next = run;
  const from = run.at;
  for (let index = 1; index <= count; index++) {
    next = hear(next, tick, from + index * gap(bpm) + wobble(index));
  }
  return { ...next, at: from + count * gap(bpm) };
};

it("reads the clock and transport bytes, which come with no data", () => {
  expect(tick).toEqual({ _tag: "Clock" });
  expect(start).toEqual({ _tag: "Start" });
  expect(resume).toEqual({ _tag: "Continue" });
  expect(stop).toEqual({ _tag: "Stop" });
  // Active sensing is set aside with everything else.
  expect(parse([0xfe])).toEqual({ _tag: "Other" });
  // A voice message cut short is still not a message.
  expect(parse([0xb0, 7])).toEqual({ _tag: "Other" });
});

it("knows no tempo until two ticks have come", () => {
  expect(clockTempo(emptyClock)).toBeUndefined();
  expect(clockTempo(hear(fresh(), tick).clock)).toBeUndefined();
  expect(clockTempo(ticking(fresh(), 120, 2).clock)).toBeCloseTo(120, 6);
});

it("measures the tempo of a steady clock", () => {
  expect(clockTempo(ticking(fresh(), 120, 48).clock)).toBeCloseTo(120, 6);
  expect(clockTempo(ticking(fresh(), 174.5, 96).clock)).toBeCloseTo(174.5, 6);
});

it("follows a change of tempo within two beats", () => {
  const changed = ticking(ticking(fresh(), 120, 96), 140, 48);
  expect(clockTempo(changed.clock)).toBeCloseTo(140, 6);
});

it("does not count the silence when a clock stops and comes back", () => {
  const before = ticking(fresh(), 120, 48);
  const after = ticking({ ...before, at: before.at + 5000 }, 120, 24);
  expect(clockTempo(after.clock)).toBeCloseTo(120, 6);
});

it("counts beats from start, lit for the first quarter of each", () => {
  const run = ticking(hear(fresh(), start), 120, 49);
  // Start itself, then the light going on and off through two beats and into a third.
  expect(run.beats.map(({ beat, lit, running }) => [beat, lit, running])).toEqual([
    [1, false, true],
    [1, true, true],
    [1, false, true],
    [2, true, true],
    [2, false, true],
    [3, true, true],
  ]);
  expect(run.beats.at(-1)?.bpm).toBeCloseTo(120, 6);
  // The first tick after start has no tempo yet.
  expect(run.beats[1]?.bpm).toBeUndefined();
});

it("holds its place on stop, goes on from it on continue, and starts over on start", () => {
  const stopped = hear(ticking(hear(fresh(), start), 120, 31), stop);
  expect(stopped.beats.at(-1)).toMatchObject({ beat: 2, lit: false, running: false });
  // Many devices keep sending the clock while stopped: the tempo is still told, once a
  // beat, but the beat does not move and the light stays out.
  const idle = ticking({ ...stopped, beats: [] }, 100, 48);
  expect(idle.beats.map(({ beat, lit, running }) => [beat, lit, running])).toEqual([
    [2, false, false],
    [2, false, false],
  ]);
  expect(idle.beats.at(-1)?.bpm).toBeCloseTo(100, 6);
  const resumed = ticking(hear({ ...idle, beats: [] }, resume), 100, 18);
  // Seven ticks into beat two when it stopped; seventeen more finish it.
  expect(resumed.beats.map(({ beat, lit, running }) => [beat, lit, running])).toEqual([
    [2, false, true],
    [3, true, true],
  ]);
  const restarted = ticking(hear({ ...resumed, beats: [] }, start), 100, 1);
  expect(restarted.beats.map(({ beat, lit }) => [beat, lit])).toEqual([
    [1, false],
    [1, true],
  ]);
});

it("counts beats for a clock that never says start", () => {
  const run = ticking(fresh(), 120, 25);
  expect(run.beats.map(({ beat, lit, running }) => [beat, lit, running])).toEqual([
    [1, true, true],
    [1, false, true],
    [2, true, true],
  ]);
});

it("ignores everything that is not clock or transport", () => {
  const run = ticking(hear(fresh(), start), 120, 10);
  const heard = clockHeard(run.clock, parse([0xb0, 7, 64]), run.at + 1);
  expect(heard.clock).toEqual(run.clock);
  expect(heard.beat).toBeUndefined();
});

it.prop(
  "stays within half a beat per minute of a clock that wobbles by a millisecond",
  {
    bpm: Schema.Number.check(Schema.isBetween({ minimum: 60, maximum: 200 })),
    wobbles: Schema.Array(Schema.Number.check(Schema.isBetween({ minimum: -1, maximum: 1 }))),
  },
  ({ bpm, wobbles }) => {
    const run = ticking(fresh(), bpm, 96, (index) => wobbles[index % (wobbles.length || 1)] ?? 0);
    const tempo = clockTempo(run.clock) ?? 0;
    // Two milliseconds across a two-beat window is under a fifth of one percent at 60,
    // and two thirds of one percent at 200.
    expect(Math.abs(tempo - bpm)).toBeLessThan(bpm * 0.007 + 0.01);
  },
);

// A port that says what it is given, at the time it is given.
const port = (name: string) => {
  const target = new EventTarget();
  return Object.assign(target, {
    name,
    send: () => undefined,
    sayAt: (bytes: ReadonlyArray<number>, at: number) => {
      const event = Object.assign(new Event("midimessage"), { data: Uint8Array.from(bytes) });
      Object.defineProperty(event, "timeStamp", { value: at });
      target.dispatchEvent(event);
    },
  });
};
const access = (input: ReturnType<typeof port>) =>
  Object.assign(new EventTarget(), {
    inputs: new Map([[input.name, input]]),
    outputs: new Map(),
  }) as unknown as MIDIAccess;
const settle = Effect.promise(() => new Promise<void>((done) => setTimeout(done, 5)));

it.effect("reports a clock as its beats, not as fifty messages a second", () =>
  Effect.gen(function* () {
    const keys = port("Keys");
    const events: Array<MidiEvent> = [];
    const reading = yield* Effect.forkChild(
      Stream.runForEach(
        midiEvents(() => Promise.resolve(access(keys)), Stream.empty),
        (event) => Effect.sync(() => events.push(event)),
      ),
    );
    yield* settle;
    keys.sayAt([0xfa], 1000);
    keys.sayAt([0xfe], 1001);
    Array.from({ length: 25 }, (_, index) => keys.sayAt([0xf8], 1010 + index * gap(120)));
    keys.sayAt([0xb0, 7, 64], 2000);
    yield* settle;
    yield* Fiber.interrupt(reading);
    const [, ...after] = events;
    expect(after.map((event) => event._tag)).toEqual([
      "Clocked",
      "Clocked",
      "Clocked",
      "Clocked",
      "Received",
    ]);
    expect(after[3]).toMatchObject({ _tag: "Clocked", beat: 2, lit: true, running: true });
    expect((after[3] as { bpm?: number }).bpm).toBeCloseTo(120, 6);
    expect(after[4]).toEqual({ _tag: "Received", bytes: [0xb0, 7, 64] });
  }),
);
