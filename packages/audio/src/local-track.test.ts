import { expect, it } from "vitest";
import { filterSetting, levelGain, localTrack } from "./local-track";
import type { PlatterCommand, PlatterReport } from "./platter";

// The smallest Web Audio surface the track touches, recording what it is asked to do.
function open() {
  const wiring: string[] = [];
  const commands: PlatterCommand[] = [];
  const named = (name: string, extra: object = {}) => ({
    name,
    connect: (to: { name: string }) => wiring.push(`${name}>${to.name}`),
    disconnect: () => wiring.push(`${name} off`),
    ...extra,
  });
  const gain = named("gain", { gain: { value: 1 } });
  const filter = named("filter", { type: "", frequency: { value: 0 } });
  const port = {
    onmessage: null as ((event: { data: PlatterReport }) => void) | null,
    postMessage: (command: PlatterCommand) => commands.push(command),
  };
  const node = named("platter", { port });
  const context = {
    destination: { name: "destination" },
    createGain: () => gain,
    createBiquadFilter: () => filter,
  };
  let finished = 0;
  const track = localTrack(
    context as unknown as AudioContext,
    buffer,
    () => finished++,
    () => node as unknown as AudioWorkletNode,
  );
  return {
    track,
    wiring,
    gain: gain as unknown as { gain: { value: number } },
    filter: filter as unknown as { type: string; frequency: { value: number } },
    // Commands since the track was loaded, without the buffer hand-over.
    sent: () => commands.filter((command) => command.type !== "load"),
    loaded: () => commands.find((command) => command.type === "load"),
    report: (report: PlatterReport) => port.onmessage?.({ data: report }),
    position: () => track.read(new Float32Array(1600)),
    finished: () => finished,
  };
}
const seconds = 10;
const samples = Float32Array.from({ length: 48000 * seconds }, (_, index) => index);
const buffer = {
  sampleRate: 48000,
  length: samples.length,
  duration: seconds,
  numberOfChannels: 1,
  getChannelData: () => samples,
} as unknown as AudioBuffer;

it("leaves the sound untouched at rest and sweeps each filter away from it", () => {
  expect(filterSetting(0).type).toBe("allpass");
  const gentle = filterSetting(-0.25);
  const deep = filterSetting(-1);
  expect(gentle.type).toBe("lowpass");
  expect(deep.frequency).toBeLessThan(gentle.frequency);
  expect(deep.frequency).toBeGreaterThan(20);
  const high = filterSetting(0.25);
  const higher = filterSetting(1);
  expect(high.type).toBe("highpass");
  expect(higher.frequency).toBeGreaterThan(high.frequency);
  expect(higher.frequency).toBeLessThan(20000);
  // Out-of-range input is held at the stops.
  expect(filterSetting(5)).toEqual(filterSetting(1));
});

it("gives the fader an audio taper between silence and unity", () => {
  expect(levelGain(0)).toBe(0);
  expect(levelGain(1)).toBe(1);
  expect(levelGain(0.5)).toBeLessThan(0.5);
  expect(levelGain(-1)).toBe(0);
  expect(levelGain(3)).toBe(1);
});

it("plays the platter through the filter and then the fader", () => {
  const { wiring } = open();
  expect(wiring).toEqual(["platter>filter", "filter>gain", "gain>destination"]);
});

it("hands the audio thread its own copy of the samples", () => {
  const { loaded } = open();
  const load = loaded();
  expect(load?.type).toBe("load");
  if (load?.type !== "load") return;
  expect(load.left).not.toBe(samples);
  expect(load.left.length).toBe(samples.length);
  expect(load.left[1234]).toBe(1234);
});

it("applies level and filter to the output chain", () => {
  const { track, gain, filter } = open();
  track.setLevel(0.5);
  expect(gain.gain.value).toBe(levelGain(0.5));
  track.setFilter(-0.5);
  expect(filter.type).toBe("lowpass");
  expect(filter.frequency.value).toBe(filterSetting(-0.5).frequency);
});

it("runs the motor for play and pause, once each", () => {
  const { track, sent } = open();
  track.play();
  track.play();
  track.pause();
  expect(sent()).toEqual([
    { type: "motor", on: true },
    { type: "motor", on: false },
  ]);
});

it("passes a hand's hold and movement to the platter", () => {
  const { track, sent } = open();
  track.hold(true);
  track.scrub(0.25);
  track.scrub(-0.5);
  track.hold(false);
  expect(sent()).toEqual([
    { type: "grab" },
    { type: "move", seconds: 0.25 },
    { type: "move", seconds: -0.5 },
    { type: "release" },
  ]);
});

it("draws from wherever the platter last said the needle was", () => {
  const { track, report, position } = open();
  report({ seconds: 2.5, ended: false, jump: 0 });
  expect(position()).toBe(2.5);
  expect(track.position()).toBe(2.5);
  const pcm = new Float32Array(1600);
  track.read(pcm);
  // The newest sample read is the one just behind the needle.
  expect(pcm[1598]).toBe(2.5 * 48000 - 1);
});

it("steps a paused track by one frame and ignores reports from before the jump", () => {
  const { track, report, position, sent } = open();
  report({ seconds: 1, ended: false, jump: 0 });
  track.step();
  expect(position()).toBeCloseTo(1 + 1 / 60, 9);
  expect(sent().at(-1)).toEqual({ type: "seek", seconds: 1 + 1 / 60, jump: 1 });
  // Still in flight from before the step.
  report({ seconds: 1.004, ended: false, jump: 0 });
  expect(position()).toBeCloseTo(1 + 1 / 60, 9);
  report({ seconds: 1 + 1 / 60, ended: false, jump: 1 });
  track.reset();
  expect(position()).toBe(0);
});

it("finishes once when the platter reaches the end while playing, and restarts from the top", () => {
  const { track, report, position, sent, finished } = open();
  track.play();
  report({ seconds: seconds, ended: true, jump: 0 });
  report({ seconds: seconds, ended: true, jump: 0 });
  expect(finished()).toBe(1);
  expect(position()).toBe(seconds);
  track.play();
  expect(sent().slice(-2)).toEqual([
    { type: "seek", seconds: 0, jump: 1 },
    { type: "motor", on: true },
  ]);
});

it("tells a watcher when the needle moves, not each time it reports the same place", () => {
  const { track, report } = open();
  const seen: number[] = [];
  track.watch((seconds) => seen.push(seconds));
  report({ seconds: 0, ended: false, jump: 0 });
  report({ seconds: 0.5, ended: false, jump: 0 });
  report({ seconds: 0.5, ended: false, jump: 0 });
  report({ seconds: 0.75, ended: false, jump: 0 });
  expect(seen).toEqual([0.5, 0.75]);
  // A jump made from the page is not news to the page.
  track.reset();
  expect(seen).toEqual([0.5, 0.75]);
  track.close();
  report({ seconds: 3, ended: false, jump: 1 });
  expect(seen).toEqual([0.5, 0.75]);
});

it("jumps to a place in the track, held inside it, and keeps playing if it was", () => {
  const { track, report, sent } = open();
  expect(track.duration).toBe(seconds);
  track.play();
  track.seek(4);
  expect(track.position()).toBe(4);
  expect(sent().at(-1)).toEqual({ type: "seek", seconds: 4, jump: 1 });
  // The motor was never touched, so playback carries on from the new place.
  expect(sent().filter((command) => command.type === "motor")).toHaveLength(1);
  track.seek(99);
  expect(track.position()).toBe(seconds);
  track.seek(-5);
  expect(track.position()).toBe(0);
  // A report from before the jumps does not drag the needle back.
  report({ seconds: 4.01, ended: false, jump: 1 });
  expect(track.position()).toBe(0);
});

it("lets go of the audio graph when closed", () => {
  const { track, wiring, report, position } = open();
  track.close();
  expect(wiring.slice(-3)).toEqual(["platter off", "filter off", "gain off"]);
  report({ seconds: 4, ended: false, jump: 0 });
  expect(position()).toBe(0);
});
