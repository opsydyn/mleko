import { expect, it } from "vitest";
import { filterSetting, levelGain, localTrack } from "./local-track";

// The smallest Web Audio surface the track touches, recording what it is asked to do.
function fakeContext() {
  const log: string[] = [];
  const starts: number[] = [];
  const destination = { name: "destination" };
  const gain = {
    name: "gain",
    gain: { value: 1 },
    connect: (to: { name: string }) => log.push(`gain>${to.name}`),
  };
  const filter = {
    name: "filter",
    type: "allpass",
    frequency: { value: 0 },
    connect: (to: { name: string }) => log.push(`filter>${to.name}`),
  };
  const context = {
    currentTime: 0,
    destination,
    createGain: () => gain,
    createBiquadFilter: () => filter,
    createBufferSource: () => ({
      buffer: null,
      onended: null,
      connect: (to: { name: string }) => log.push(`source>${to.name}`),
      disconnect: () => {},
      stop: () => {},
      start: (_when: number, offset: number) => starts.push(offset),
    }),
  };
  return { context, gain, filter, log, starts };
}
const seconds = 10;
const buffer = {
  sampleRate: 48000,
  length: 48000 * seconds,
  duration: seconds,
  numberOfChannels: 1,
  getChannelData: () => new Float32Array(48000 * seconds),
} as unknown as AudioBuffer;
const open = () => {
  const fake = fakeContext();
  const track = localTrack(fake.context as unknown as AudioContext, buffer, () => {});
  return { ...fake, track, position: () => track.read(new Float32Array(1600)) };
};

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

it("plays through the filter and then the fader", () => {
  const { track, log } = open();
  track.play();
  expect(log).toEqual(["filter>gain", "gain>destination", "source>filter"]);
});

it("applies level and filter to the output chain", () => {
  const { track, gain, filter } = open();
  track.setLevel(0.5);
  expect(gain.gain.value).toBe(levelGain(0.5));
  track.setFilter(-0.5);
  expect(filter.type).toBe("lowpass");
  expect(filter.frequency.value).toBe(filterSetting(-0.5).frequency);
});

it("scrubs a paused track and stops at either end", () => {
  const { track, position, starts } = open();
  track.scrub(2.5);
  expect(position()).toBe(2.5);
  track.scrub(-9);
  expect(position()).toBe(0);
  track.scrub(99);
  expect(position()).toBe(seconds);
  expect(starts).toEqual([]);
});

it("keeps playing from the new place when scrubbed during playback", () => {
  const { track, starts } = open();
  track.play();
  track.scrub(3);
  expect(starts).toEqual([0, 3]);
});
