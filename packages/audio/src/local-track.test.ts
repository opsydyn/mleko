import { expect, it } from "@effect/vitest";
import { Effect, Exit, Layer, Scope, Stream } from "effect";
import { vi } from "vitest";
import { filterSetting, levelGain, makeTrack, roomFor, TrackAudio } from "./local-track";
import type { PlatterCommand, PlatterReport } from "./platter-protocol";

const seconds = 10;
const samples = Float32Array.from({ length: 48000 * seconds }, (_, index) => index);
const buffer = {
  sampleRate: 48000,
  length: samples.length,
  duration: seconds,
  numberOfChannels: 1,
  getChannelData: () => samples,
};

// Record connections separately from audio samples. Each side of the output tap can
// be fed a known signal, independently of what was decoded or where the needle moved.
const fixture = (
  decoded: Parameters<typeof makeTrack>[0] = buffer,
  { beats = false, complete = true, arrived = false } = {},
) => {
  const wiring: string[] = [];
  const commands: PlatterCommand[] = [];
  const named = (name: string) => ({
    name,
    connect: (to: { name: string }, output?: number) =>
      wiring.push(`${name}${output === undefined ? "" : output}>${to.name}`),
    disconnect: (to?: { name: string }) =>
      wiring.push(to ? `${name} off ${to.name}` : `${name} off`),
  });
  const gain = { ...named("gain"), gain: { value: 1 } };
  const filter = { ...named("filter"), type: "", frequency: { value: 0 } };
  const port = {
    onmessage: null as ((event: { data: PlatterReport }) => void) | null,
    postMessage: (command: PlatterCommand) => commands.push(command),
    close: () => wiring.push("port closed"),
  };
  const node = { ...named("platter"), port };
  const windows: Float32Array[] = [];
  const signal = { chronological: false };
  const analyser = (name: string, polarity: number) => ({
    ...named(name),
    fftSize: 0,
    getFloatTimeDomainData: (array: Float32Array) => {
      windows.push(array);
      for (let i = 0; i < array.length; i++)
        array[i] = signal.chronological
          ? polarity * (context.currentTime * 48000 - array.length + i)
          : 0;
    },
  });
  let side = 0;
  const context = {
    sampleRate: 48000,
    state: "running",
    sinkId: "" as string | { type: "none" },
    currentTime: 10,
    getOutputTimestamp: () => ({ contextTime: 0, performanceTime: 0 }),
    destination: named("destination"),
    createGain: () => gain,
    createBiquadFilter: () => filter,
    createChannelSplitter: () => named("split"),
    createAnalyser: () => (side++ === 0 ? analyser("left", 1) : analyser("right", -1)),
  };
  const layer = Layer.succeed(TrackAudio, {
    context: context as unknown as AudioContext,
    createPlatter: () => node as unknown as AudioWorkletNode,
    ...(beats ? { beats: named("beats") as unknown as AudioNode } : {}),
  });
  return {
    open: makeTrack(decoded, complete, arrived ? "pieces" : undefined).pipe(Effect.provide(layer)),
    context,
    gain,
    filter,
    port,
    wiring,
    signal,
    windows,
    sent: () =>
      commands.filter(
        (command) =>
          command._tag !== "Load" && command._tag !== "Open" && command._tag !== "Append",
      ),
    /** What an arriving track has sent the audio thread of its samples. */
    pieces: (): Array<unknown> =>
      commands.flatMap((command): Array<unknown> =>
        command._tag === "Open"
          ? [["Open", command.length]]
          : command._tag === "Append"
            ? [["Append", [...command.left], [...command.right], command.last]]
            : [],
      ),
    loaded: () => commands.find((command) => command._tag === "Load"),
    loads: () => commands.filter((command) => command._tag === "Load"),
    report: (
      seconds: number,
      jump = 0,
      ended = false,
      contextTime = context.currentTime,
      underruns = 0,
    ) =>
      port.onmessage?.({
        data: { seconds, jump, _tag: ended ? "Ended" : "Position", contextTime, underruns },
      }),
  };
};

it("bypasses at rest and sweeps each filter away from it", () => {
  expect(filterSetting(0).type).toBe("bypass");
  const gentle = filterSetting(-0.25),
    deep = filterSetting(-1);
  expect(gentle.type).toBe("lowpass");
  expect(deep.frequency).toBeLessThan(gentle.frequency);
  expect(deep.frequency).toBeGreaterThan(20);
  const high = filterSetting(0.25),
    higher = filterSetting(1);
  expect(high.type).toBe("highpass");
  expect(higher.frequency).toBeGreaterThan(high.frequency);
  expect(higher.frequency).toBeLessThan(20000);
  expect(filterSetting(5)).toEqual(filterSetting(1));
});

it("gives the fader an audio taper between silence and unity", () => {
  expect(levelGain(0)).toBe(0);
  expect(levelGain(1)).toBe(1);
  expect(levelGain(0.5)).toBeLessThan(0.5);
  expect(levelGain(-1)).toBe(0);
  expect(levelGain(3)).toBe(1);
});

it.effect(
  "sends the unfiltered platter to the fader, and splits its destination feed for analysis",
  () =>
    Effect.gen(function* () {
      const { open, wiring } = fixture();
      const track = yield* open;
      track.setFilter(0);
      expect(wiring).toEqual([
        "platter>gain",
        "gain>destination",
        "gain>split",
        "split0>left",
        "split1>right",
      ]);
      track.setFilter(1);
      track.setFilter(0.1);
      track.setFilter(-0.8);
      track.setFilter(0);
      expect(wiring.slice(5)).toEqual([
        "platter off gain",
        "platter>filter",
        "filter>gain",
        "platter off filter",
        "filter off gain",
        "platter>gain",
      ]);
    }),
);

it.effect("sends where the needle is in the beat to the mixer, by the beat the DJ counts", () =>
  Effect.gen(function* () {
    const { open, wiring, sent } = fixture(buffer, { beats: true });
    const track = yield* open;
    expect(wiring).toContain("platter1>beats");
    const spans = [
      { from: 0, bpm: 124, beat: 0.1 },
      { from: 6, bpm: 124.2, beat: 6.05 },
    ];
    track.setGrid(spans);
    expect(sent().at(-1)).toEqual({ _tag: "Grid", spans, count: 1 });
    // The DJ's beat count changes how the beats found are counted, not where they are.
    track.setBeatCount(2);
    expect(sent().at(-1)).toEqual({ _tag: "Grid", spans, count: 2 });
    track.setGrid([]);
    expect(sent().at(-1)).toEqual({ _tag: "Grid", spans: [], count: 2 });
    // A count that is not a count is not sent.
    for (const nonsense of [0, -1, Number.NaN]) track.setBeatCount(nonsense);
    expect(sent().at(-1)).toEqual({ _tag: "Grid", spans: [], count: 2 });
  }),
);

it.effect("leaves the beat output unconnected when nothing listens for it", () =>
  Effect.gen(function* () {
    const { open, wiring } = fixture();
    yield* open;
    expect(wiring.some((edge) => edge.includes("beats"))).toBe(false);
  }),
);

it.effect("hands the audio thread its own copy of the samples", () =>
  Effect.gen(function* () {
    const { open, loaded } = fixture();
    yield* open;
    const load = loaded();
    expect(load?._tag).toBe("Load");
    expect(load?.left).not.toBe(samples);
    expect(load?.left.length).toBe(samples.length);
    expect(load?.left[1234]).toBe(1234);
  }),
);

it.effect("plays an opening while the rest decodes, then goes on through the whole", () =>
  Effect.gen(function* () {
    const opening = {
      ...buffer,
      length: 48000,
      duration: 1,
      getChannelData: () => samples.subarray(0, 48000),
    };
    const { open, loads, sent, report } = fixture(opening, { complete: false });
    const track = yield* open;
    expect(loads().map((load) => [load.left.length, load.complete])).toEqual([[48000, false]]);
    expect(track.duration).toBe(1);
    track.play();
    report(0.5);
    yield* track.extend(buffer);
    // The whole goes to the audio thread, and the transport is left as it was.
    expect(loads().map((load) => [load.left.length, load.complete])).toEqual([
      [48000, false],
      [samples.length, true],
    ]);
    expect(sent().map((command) => command._tag)).toEqual(["Motor"]);
    expect(track.duration).toBe(seconds);
    expect(track.position()).toBe(0.5);
    track.seek(8);
    expect(track.position()).toBe(8);
  }),
);

it.effect("ends at its opening where the rest will never come, and stops waiting for it", () =>
  Effect.gen(function* () {
    const { open, loads, sent } = fixture(buffer, { complete: false });
    const track = yield* open;
    track.play();
    yield* track.endAtOpening;
    // The same samples, now said to be all of it; the transport is left as it was.
    expect(loads().map((load) => [load.left.length, load.complete])).toEqual([
      [buffer.length, false],
      [buffer.length, true],
    ]);
    expect(sent().map((command) => command._tag)).toEqual(["Motor"]);
    expect(track.duration).toBe(buffer.duration);
  }),
);

it.effect("opens room for a track arriving in pieces, and gives each piece once, as it comes", () =>
  Effect.gen(function* () {
    const room = roomFor(6, 48000, true);
    const { open, pieces, sent, loads } = fixture(room, { complete: false, arrived: true });
    const track = yield* open;
    // As long as its file says from the start, with nothing of it come.
    expect(track.duration).toBe(6 / 48000);
    expect(track.arrived()).toBe(0);
    expect(loads()).toEqual([]);
    yield* track.append({ left: Float32Array.of(1, 2), right: Float32Array.of(-1, -2) });
    track.play();
    yield* track.append({
      left: Float32Array.of(3, 4, 5, 6, 7),
      right: Float32Array.of(-3, -4, -5, -6, -7),
    });
    // Only each piece goes to the audio thread, cut to the room, and the last says so.
    expect(pieces()).toEqual([
      ["Open", 6],
      ["Append", [1, 2], [-1, -2], false],
      ["Append", [3, 4, 5, 6], [-3, -4, -5, -6], true],
    ]);
    expect(sent().map((command) => command._tag)).toEqual(["Motor"]);
    // The page keeps its own copy, for the picture and the analysis.
    expect([...room.getChannelData(0)]).toEqual([1, 2, 3, 4, 5, 6]);
    expect([...room.getChannelData(1)]).toEqual([-1, -2, -3, -4, -5, -6]);
    expect(track.arrived()).toBe(6 / 48000);
    // Once whole, it takes no more.
    expect(
      (yield* Effect.flip(track.append({ left: Float32Array.of(8), right: Float32Array.of(8) })))
        ._tag,
    ).toBe("TrackFailure");
  }),
);

it.effect(
  "seeks an arriving track anywhere in it, past what has come, and no further than its end",
  () =>
    Effect.gen(function* () {
      const { open, sent } = fixture(roomFor(48000 * 4, 48000, false), {
        complete: false,
        arrived: true,
      });
      const track = yield* open;
      const second = new Float32Array(48000);
      yield* track.append({ left: second, right: second });
      // Past what has come: the needle goes there, and waits for it.
      track.seek(3);
      expect(track.position()).toBe(3);
      expect(sent().at(-1)).toMatchObject({ _tag: "Seek", seconds: 3 });
      track.seek(9);
      expect(track.position()).toBe(4);
      track.seek(1.5);
      expect(track.position()).toBe(1.5);
    }),
);

// A deck sought past what has come waits there, silent, and says so, until the audio
// reaches the place (docs/adr/0032-listening-like-a-streaming-service.md).
it.effect("says it waits at a place sought past what has come, until the audio reaches it", () =>
  Effect.gen(function* () {
    const { open } = fixture(roomFor(48000 * 4, 48000, false), { complete: false, arrived: true });
    const track = yield* open;
    const second = new Float32Array(48000);
    yield* track.append({ left: second, right: second });
    expect(track.waiting()).toBe(false);
    track.seek(3);
    expect(track.waiting()).toBe(true);
    // Two more seconds come: still short of the third.
    yield* track.append({ left: second, right: second });
    expect(track.waiting()).toBe(true);
    // The third comes, and the place with it.
    const more = new Float32Array(48000 + 1);
    yield* track.append({ left: more, right: more });
    expect(track.waiting()).toBe(false);
    // Sought on past it, it waits again; sought back within what has come, it does not.
    track.seek(3.5);
    expect(track.waiting()).toBe(true);
    track.seek(1);
    expect(track.waiting()).toBe(false);
    // Once the track is whole, nothing is to come: it never waits.
    yield* track.append({ left: new Float32Array(0), right: new Float32Array(0) }, true);
    track.seek(3.9);
    expect(track.waiting()).toBe(false);
  }),
);

it.effect("ends an arriving track where it stopped, when the rest will never come", () =>
  Effect.gen(function* () {
    const { open, pieces } = fixture(roomFor(10, 48000, false), { complete: false, arrived: true });
    const track = yield* open;
    yield* track.append({ left: Float32Array.of(1, 2, 3), right: Float32Array.of(1, 2, 3) });
    yield* track.endAtOpening;
    expect(pieces().at(-1)).toEqual(["Append", [], [], true]);
    // It is as long as what came, and a seek reaches all of it.
    expect(track.duration).toBe(3 / 48000);
    track.seek(1);
    expect(track.position()).toBe(3 / 48000);
  }),
);

it.effect("refuses a whole track shorter than the opening it has", () =>
  Effect.gen(function* () {
    const { open, loads } = fixture(buffer, { complete: false });
    const track = yield* open;
    const shorter = { ...buffer, length: 10, duration: 10 / 48000 };
    const failure = yield* Effect.flip(track.extend(shorter));
    expect(failure._tag).toBe("TrackFailure");
    expect(loads()).toHaveLength(1);
  }),
);

it.effect("applies level and filter to the output chain", () =>
  Effect.gen(function* () {
    const { open, gain, filter } = fixture();
    const track = yield* open;
    track.setLevel(0.5);
    expect(gain.gain.value).toBe(levelGain(0.5));
    track.setFilter(-0.5);
    expect(filter.type).toBe("lowpass");
    expect(filter.frequency.value).toBe(filterSetting(-0.5).frequency);
  }),
);

it.effect("runs the motor for play and pause, once each", () =>
  Effect.gen(function* () {
    const { open, sent } = fixture();
    const track = yield* open;
    track.play();
    track.play();
    track.pause();
    expect(sent()).toEqual([
      { _tag: "Motor", on: true },
      { _tag: "Motor", on: false },
    ]);
    expect(track.playing()).toBe(false);
  }),
);

it.effect("passes a hand's hold and movement to the platter", () =>
  Effect.gen(function* () {
    const { open, sent } = fixture();
    const track = yield* open;
    track.hold(true);
    track.scrub(0.25);
    track.scrub(-0.5);
    track.hold(false);
    expect(sent()).toEqual([
      { _tag: "Grab" },
      { _tag: "Move", seconds: 0.25 },
      { _tag: "Move", seconds: -0.5 },
      { _tag: "Release" },
    ]);
  }),
);

it.effect(
  "reads silence from a muted output while the source playhead moves; cue previews still inspect the source",
  () =>
    Effect.gen(function* () {
      const { open, report } = fixture();
      const track = yield* open;
      track.play();
      track.setLevel(0);
      report(2.5);
      const pcm = new Float32Array(1600);
      expect(track.read(pcm)).toBe(2.5);
      expect(Math.max(...pcm)).toBe(0);
      expect(track.preview(pcm)).toBe(2.5);
      expect(pcm[1598]).toBe(2.5 * 48000 - 1);
    }),
);

it.effect("tells of a starved needle that has not moved, once for each new count", () =>
  Effect.gen(function* () {
    const { open, report } = fixture();
    const track = yield* open;
    const seen: Array<{ seconds: number; underruns: number }> = [];
    yield* track.reports.pipe(
      Stream.runForEach(({ seconds, underruns }) =>
        Effect.sync(() => {
          seen.push({ seconds, underruns });
        }),
      ),
      Effect.forkScoped({ startImmediately: true }),
    );
    track.play();
    report(0.5);
    report(0.5, 0, false, undefined, 1);
    report(0.5, 0, false, undefined, 1);
    report(0.5, 0, false, undefined, 2);
    yield* Effect.yieldNow;
    expect(seen).toEqual([
      { seconds: 0.5, underruns: 0 },
      { seconds: 0.5, underruns: 1 },
      { seconds: 0.5, underruns: 2 },
    ]);
  }),
);

it.effect("steps a paused track by one frame and ignores stale transport reports", () =>
  Effect.gen(function* () {
    const { open, report, sent } = fixture();
    const track = yield* open;
    report(1);
    track.step();
    expect(track.position()).toBeCloseTo(1 + 1 / 60, 9);
    expect(sent().at(-1)).toEqual({ _tag: "Seek", seconds: 1 + 1 / 60, jump: 1 });
    report(1.004);
    expect(track.position()).toBeCloseTo(1 + 1 / 60, 9);
    report(1 + 1 / 60, 1);
    track.reset();
    expect(track.position()).toBe(0);
  }),
);

it.effect("streams each movement and finish once, and restarts from the top", () =>
  Effect.gen(function* () {
    const { open, report, sent } = fixture();
    const track = yield* open;
    const seen: { seconds: number; ended: boolean }[] = [];
    yield* track.reports.pipe(
      Stream.runForEach(({ seconds, _tag }) =>
        Effect.sync(() => {
          seen.push({ seconds, ended: _tag === "Ended" });
        }),
      ),
      Effect.forkScoped({ startImmediately: true }),
    );
    track.play();
    report(0);
    report(0.5);
    report(0.5);
    report(0.75);
    report(seconds, 0, true);
    report(seconds, 0, true);
    yield* Effect.yieldNow;
    expect(seen).toEqual([
      { seconds: 0.5, ended: false },
      { seconds: 0.75, ended: false },
      { seconds, ended: true },
    ]);
    expect(track.position()).toBe(seconds);
    expect(track.playing()).toBe(false);
    track.play();
    expect(sent().slice(-2)).toEqual([
      { _tag: "Seek", seconds: 0, jump: 1 },
      { _tag: "Motor", on: true },
    ]);
  }),
);

it.effect("jumps inside the track without stopping its motor", () =>
  Effect.gen(function* () {
    const { open, report, sent } = fixture();
    const track = yield* open;
    expect(track.duration).toBe(seconds);
    track.play();
    track.seek(4);
    expect(track.position()).toBe(4);
    expect(sent().at(-1)).toEqual({ _tag: "Seek", seconds: 4, jump: 1 });
    expect(sent().filter((command) => command._tag === "Motor")).toHaveLength(1);
    track.seek(99);
    expect(track.position()).toBe(seconds);
    track.seek(-5);
    report(4.01, 1);
    expect(track.position()).toBe(0);
    expect(track.playing()).toBe(true);
  }),
);

it.effect("releases every node and its worklet when the track scope closes", () =>
  Effect.gen(function* () {
    const { open, report, wiring, sent } = fixture();
    const scope = yield* Scope.make();
    const track = yield* Scope.provide(open, scope);
    yield* Scope.close(scope, Exit.void);
    expect(wiring.slice(-7).sort()).toEqual(
      [
        "port closed",
        "platter off",
        "gain off",
        "filter off",
        "split off",
        "left off",
        "right off",
      ].sort(),
    );
    expect(sent().at(-1)).toEqual({ _tag: "Dispose" });
    report(4);
    expect(track.position()).toBe(0);
  }),
);

it.effect("rejects audio at another rate than its context, through the typed error channel", () =>
  Effect.gen(function* () {
    const { open, wiring } = fixture({ ...buffer, sampleRate: 44100 });
    expect((yield* Effect.flip(open))._tag).toBe("TrackFailure");
    expect(wiring).toEqual([]);
  }),
);

it.effect(
  "reads both output channels and interpolates a reversing playhead at the device's audible frame",
  () =>
    Effect.gen(function* () {
      const { open, report, context, signal, windows } = fixture();
      const track = yield* open;
      const now = vi.spyOn(performance, "now").mockReturnValue(10000);
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          now.mockRestore();
        }),
      );
      // The device was at 9.95 when sampled 10 ms ago. Its estimated head is 9.96.
      context.getOutputTimestamp = () => ({ contextTime: 9.95, performanceTime: 9990 });
      signal.chronological = true;
      report(5, 0, false, 9.94);
      report(4.96, 0, false, 9.98);
      const pcm = new Float32Array(1600);
      expect(track.audiblePosition()).toBeCloseTo(4.98, 8);
      expect(windows).toHaveLength(0);
      expect(track.read(pcm)).toBeCloseTo(4.98, 8);
      expect([...pcm.slice(0, 2)]).toEqual([477280, -477280]);
      expect([...pcm.slice(-2)]).toEqual([478079, -478079]);
      track.read(pcm);
      expect(windows).toHaveLength(2);
      context.currentTime += 128 / 48000;
      track.read(pcm);
      expect(windows[0]).toBe(windows[2]);
      expect(windows[1]).toBe(windows[3]);
    }),
);

it.effect("never interpolates across a cue jump and uses the newest audio on a silent sink", () =>
  Effect.gen(function* () {
    const { open, report, context, signal } = fixture();
    const track = yield* open;
    const now = vi.spyOn(performance, "now").mockReturnValue(10000);
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        now.mockRestore();
      }),
    );
    context.getOutputTimestamp = () => ({ contextTime: 9.96, performanceTime: 10000 });
    signal.chronological = true;
    report(3, 0, false, 9.94);
    track.seek(8);
    report(8, 1, false, 9.98);
    const pcm = new Float32Array(1600);
    expect(track.audiblePosition()).toBe(3);
    expect(track.read(pcm)).toBe(3);
    context.sinkId = { type: "none" };
    context.currentTime += 1;
    expect(track.read(pcm)).toBe(8);
    expect(pcm[1598]).toBe(11 * 48000 - 1);
    context.sinkId = "";
    context.currentTime += 1;
    context.getOutputTimestamp = () => ({ contextTime: 0, performanceTime: 0 });
    track.read(pcm);
    expect(pcm[1598]).toBe(12 * 48000 - 1);
    context.currentTime += 1;
    context.getOutputTimestamp = () => ({ contextTime: 3, performanceTime: 10000 });
    track.read(pcm);
    expect(pcm[0]).toBe(13 * 48000 - 32768);
  }),
);

it.effect(
  "finishes when the output clock reaches the last rendered quantum, including for a late subscriber",
  () =>
    Effect.gen(function* () {
      const { open, context, report } = fixture();
      const track = yield* open;
      const now = vi.spyOn(performance, "now").mockReturnValue(10000);
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          now.mockRestore();
        }),
      );
      let heard = 9.9;
      context.getOutputTimestamp = () => ({ contextTime: heard, performanceTime: 10000 });
      track.play();
      report(seconds, 0, true, 10);
      expect(track.playing()).toBe(true);
      heard = 9.99;
      context.currentTime += 0.09;
      report(seconds, 0, false, 10.09);
      expect(track.playing()).toBe(true);
      heard = 10;
      context.currentTime += 0.01;
      report(seconds, 0, false, 10.1);
      expect(track.playing()).toBe(false);
      const last = yield* track.reports.pipe(Stream.take(1), Stream.runCollect);
      expect(last[0]).toMatchObject({ seconds, contextTime: 10 });
    }),
);

it.effect("cancels a queued finish on seek and on replay before it can stop the new playback", () =>
  Effect.gen(function* () {
    const { open, context, report } = fixture();
    const track = yield* open;
    const now = vi.spyOn(performance, "now").mockReturnValue(10000);
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        now.mockRestore();
      }),
    );
    let heard = 9.9;
    context.getOutputTimestamp = () => ({ contextTime: heard, performanceTime: 10000 });
    track.play();
    report(seconds, 0, true, 10);
    track.seek(2);
    heard = 10;
    report(seconds, 0, false, 10.1);
    report(2.02, 1, false, 10.12);
    expect(track.playing()).toBe(true);
    expect(track.position()).toBe(2.02);
    context.currentTime = 20;
    heard = 19.9;
    report(seconds, 1, true, 20);
    track.play();
    heard = 20;
    report(seconds, 1, false, 20.1);
    report(0.02, 2, false, 20.12);
    expect(track.playing()).toBe(true);
    expect(track.position()).toBe(0.02);
  }),
);

it.effect("can pull the record back after EOF and updates the stopped cue as the hand moves", () =>
  Effect.gen(function* () {
    const { open, report, sent } = fixture();
    const track = yield* open;
    track.play();
    report(seconds, 0, true);
    track.hold(true);
    track.scrub(-0.25);
    const seek = sent().findLast((command) => command._tag === "Seek");
    report(seconds - 0.18, seek?.jump ?? 0);
    expect(track.position()).toBe(seconds - 0.18);
    expect(track.playing()).toBe(false);
  }),
);

it.effect("replays from the start if a paused platter coasts to the last sample", () =>
  Effect.gen(function* () {
    const { open, report, sent } = fixture();
    const track = yield* open;
    track.play();
    track.pause();
    report(seconds - 1 / 48000, 0, true);
    track.play();
    expect(sent().slice(-2)).toEqual([
      { _tag: "Seek", seconds: 0, jump: 1 },
      { _tag: "Motor", on: true },
    ]);
  }),
);
