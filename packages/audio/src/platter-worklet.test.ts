import { fileURLToPath } from "node:url";
import { build } from "vite";
import { expect, it, vi } from "vitest";
import type { PlatterCommand } from "./platter-protocol";

import "./platter-processor";

interface Worklet {
  port: { onmessage: (message: { data: PlatterCommand }) => void };
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
}
const registration = vi.hoisted(() => {
  const registered: { processor?: new () => Worklet } = {};
  vi.stubGlobal(
    "AudioWorkletProcessor",
    class {
      port = { postMessage() {} };
    },
  );
  vi.stubGlobal("registerProcessor", (_name: string, type: new () => Worklet) => {
    registered.processor = type;
  });
  return registered;
});
vi.unstubAllGlobals();

it("bundles the platter worklet without any runtime dependencies", async () => {
  const bundle = await build({
    configFile: false,
    logLevel: "silent",
    build: {
      write: false,
      lib: {
        entry: fileURLToPath(new URL("./platter-processor.ts", import.meta.url)),
        formats: ["es"],
        fileName: "platter",
      },
      minify: true,
    },
  });
  const [result] = Array.isArray(bundle) ? bundle : [bundle];
  if (!result || !("output" in result)) throw new Error("Expected a worklet build");
  const chunks = result.output.filter((item) => item.type === "chunk");
  expect(chunks).toHaveLength(1);
  const chunk = chunks[0]!;
  expect(Object.keys(chunk.modules).filter((name) => name.includes("/node_modules/"))).toEqual([]);
  expect(chunk.imports).toEqual([]);
  // Unminified whitespace counts too. The beat output took it past 4 KiB, a track
  // opened and appended to in pieces past 5 KiB, and a track queued to follow past 6 KiB.
  expect(Buffer.byteLength(chunk.code)).toBeLessThan(7168);
});

it("plays where the needle is in the beat on a second output, as the needle moves", () => {
  vi.stubGlobal("sampleRate", 48000);
  vi.stubGlobal("currentFrame", 0);
  try {
    if (!registration.processor) throw new Error("No platter worklet registered");
    const unit = new registration.processor();
    const send = (data: PlatterCommand) => unit.port.onmessage({ data });
    // 6000 BPM is a beat every 480 samples: several beats in a block or two.
    const samplesPerBeat = 480;
    const block = () => {
      const left = new Float32Array(128),
        right = new Float32Array(128),
        phase = new Float32Array(128);
      unit.process([], [[left, right], [phase]]);
      return phase;
    };
    const tone = new Float32Array(48000).fill(0.5);
    send({ _tag: "Load", left: tone, right: tone, complete: true });
    // Before a grid arrives, every sample is at the start of a beat.
    send({ _tag: "Transport", on: true });
    expect([...new Set(block())]).toEqual([0]);
    send({ _tag: "Grid", spans: [{ from: 0, bpm: 6000, beat: 0 }], count: 1 });
    send({ _tag: "Seek", seconds: 0, jump: 1 });
    // The needle's place in the beat climbs a beat's worth of samples, then starts again.
    // A block is drawn as an even move from where it began to where it ended, which is
    // a sample out at most where the motor's first sample holds still.
    const follows = (phases: number[], perBeat: number) => {
      for (const [i, phase] of phases.entries()) {
        const apart = (((phase - (i + 1) / perBeat) % 1) + 1) % 1;
        expect(Math.min(apart, 1 - apart)).toBeLessThan(1.5 / perBeat);
      }
    };
    follows([...block(), ...block()], samplesPerBeat);
    // Counting each beat found as two of the DJ's, the gate runs twice as fast.
    send({ _tag: "Grid", spans: [{ from: 0, bpm: 6000, beat: 0 }], count: 2 });
    send({ _tag: "Seek", seconds: 0, jump: 2 });
    follows([...block(), ...block()], samplesPerBeat / 2);
    // A stopped record stays where it is in the beat.
    send({ _tag: "Transport", on: false });
    const held = block();
    expect(new Set(held).size).toBe(1);
    // A host that wants only the sound is given only the sound.
    expect(() => unit.process([], [[new Float32Array(128), new Float32Array(128)]])).not.toThrow();
  } finally {
    vi.unstubAllGlobals();
  }
});

it("bridges a stereo cue jump and immediate stop without an isolated full-scale step", () => {
  vi.stubGlobal("sampleRate", 48000);
  vi.stubGlobal("currentFrame", 0);
  try {
    if (!registration.processor) throw new Error("No platter worklet registered");
    const unit = new registration.processor();
    const send = (data: PlatterCommand) => unit.port.onmessage({ data });
    const block = () => {
      const left = new Float32Array(128),
        right = new Float32Array(128);
      unit.process([], [[left, right]]);
      for (let i = 0; i < left.length; i++) expect(right[i]! + left[i]!).toBe(0);
      return left;
    };
    const signal = new Float32Array(4096).fill(0.8);
    signal.fill(-0.8, 2048);
    send({
      _tag: "Load",
      left: signal,
      right: Float32Array.from(signal, (v) => -v),
      complete: true,
    });
    send({ _tag: "Transport", on: true });
    const start = block();
    send({ _tag: "Seek", seconds: 2048 / 48000, jump: 1 });
    const jump = block();
    send({ _tag: "Transport", on: false });
    const stop = block();
    const whole = [0, ...start, ...jump, ...stop];
    const maxJump = Math.max(...whole.slice(1).map((v, i) => Math.abs(v - whole[i]!)));
    expect(maxJump).toBeLessThan(0.026);
    expect(start[63]).toBeCloseTo(0.8, 6);
    expect(jump[63]).toBeCloseTo(-0.8, 6);
    expect(stop[63]).toBe(0);
    send({ _tag: "Dispose" });
    expect(unit.process([], [])).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("plays a track sent in pieces as Open and Append exactly as one Load of it", () => {
  vi.stubGlobal("sampleRate", 48000);
  vi.stubGlobal("currentFrame", 0);
  try {
    if (!registration.processor) throw new Error("No platter worklet registered");
    const left = Float32Array.from({ length: 4000 }, (_, i) => Math.sin(i * 0.37) * 0.8);
    const right = Float32Array.from(left, (v) => -v / 2);
    const play = (send: (data: PlatterCommand) => void, unit: Worklet) => {
      send({ _tag: "Transport", on: true });
      const heard: number[] = [];
      for (let blocks = 0; blocks < 40; blocks++) {
        const outLeft = new Float32Array(128),
          outRight = new Float32Array(128);
        unit.process([], [[outLeft, outRight]]);
        heard.push(...outLeft, ...outRight);
      }
      return heard;
    };
    const whole = new registration.processor();
    const toWhole = (data: PlatterCommand) => whole.port.onmessage({ data });
    toWhole({ _tag: "Load", left, right, complete: true });
    const pieces = new registration.processor();
    const toPieces = (data: PlatterCommand) => pieces.port.onmessage({ data });
    toPieces({ _tag: "Open", length: left.length });
    for (const [from, to] of [
      [0, 1],
      [1, 1000],
      [1000, 1001],
      [1001, 4000],
    ] as const)
      toPieces({
        _tag: "Append",
        left: left.slice(from, to),
        right: right.slice(from, to),
        last: to === left.length,
      });
    expect(play(toPieces, pieces)).toEqual(play(toWhole, whole));
  } finally {
    vi.unstubAllGlobals();
  }
});

// Playing on: a track queued to follow takes the needle at the sample the playing one
// ends on (docs/adr/0032-listening-like-a-streaming-service.md, slice 3c).
const playOn = (first: number, queued: number, filled = queued) => {
  vi.stubGlobal("sampleRate", 48000);
  vi.stubGlobal("currentFrame", 0);
  try {
    if (!registration.processor) throw new Error("No platter worklet registered");
    const unit = new registration.processor();
    const reports: Array<{ _tag: string; seconds: number }> = [];
    (unit.port as unknown as { postMessage: (report: never) => void }).postMessage = (report) =>
      void reports.push(report);
    const send = (data: PlatterCommand) => unit.port.onmessage({ data });
    // One ramp, cut in two: each sample says where it is in the whole.
    const ramp = (from: number, length: number) =>
      Float32Array.from({ length }, (_, i) => from + i);
    send({ _tag: "Load", left: ramp(0, first), right: ramp(0, first), complete: true });
    send({ _tag: "Queue", length: queued });
    const second = ramp(first, filled);
    send({
      _tag: "Append",
      left: second,
      right: second.slice(),
      last: filled === queued,
      next: true,
    });
    send({ _tag: "Transport", on: true });
    const played: Array<number> = [];
    for (let block = 0; block * 128 < first + 256; block++) {
      const left = new Float32Array(128),
        right = new Float32Array(128);
      unit.process([], [[left, right]]);
      played.push(...left);
    }
    return { played, reports };
  } finally {
    vi.unstubAllGlobals();
  }
};

it("plays a queued track from the sample after the last one's end, wherever in a block it falls", () => {
  for (let place = 0; place < 128; place++) {
    const first = 256 + place;
    const { played, reports } = playOn(first, 1000);
    // The first block eases in from silence as any start does; after it, the ramp runs on
    // unbroken across the join: no sample repeated, none left out, no silence.
    expect(played.slice(128, first + 200), `join at ${place}`).toEqual(
      Array.from({ length: first + 72 }, (_, i) => 128 + i),
    );
    // Said once, in the block the join falls in, and never as an end.
    expect(
      reports.filter((report) => report._tag === "Turned"),
      `join at ${place}`,
    ).toHaveLength(1);
    expect(reports.filter((report) => report._tag === "Ended")).toEqual([]);
  }
});

it("ends where the queued track has not come far enough to fill the block, and plays nothing of it", () => {
  const { played, reports } = playOn(300, 1000, 10);
  expect(reports.filter((report) => report._tag === "Turned")).toEqual([]);
  expect(reports.filter((report) => report._tag === "Ended")).toHaveLength(1);
  expect(played.slice(300).every((sample) => sample === 0)).toBe(true);
});

it("lets a queued track go when it is queued with no length", () => {
  vi.stubGlobal("sampleRate", 48000);
  vi.stubGlobal("currentFrame", 0);
  try {
    if (!registration.processor) throw new Error("No platter worklet registered");
    const unit = new registration.processor();
    const reports: Array<{ _tag: string }> = [];
    (unit.port as unknown as { postMessage: (report: never) => void }).postMessage = (report) =>
      void reports.push(report);
    const send = (data: PlatterCommand) => unit.port.onmessage({ data });
    const tone = new Float32Array(300).fill(0.5);
    send({ _tag: "Load", left: tone, right: tone, complete: true });
    send({ _tag: "Queue", length: 300 });
    send({ _tag: "Append", left: tone, right: tone, last: true, next: true });
    send({ _tag: "Queue", length: 0 });
    send({ _tag: "Transport", on: true });
    for (let block = 0; block < 4; block++)
      unit.process([], [[new Float32Array(128), new Float32Array(128)]]);
    expect(reports.map((report) => report._tag)).toContain("Ended");
    expect(reports.map((report) => report._tag)).not.toContain("Turned");
  } finally {
    vi.unstubAllGlobals();
  }
});
