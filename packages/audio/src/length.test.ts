import fc from "fast-check";
import { expect, it } from "vitest";
import { secondsIn } from "./length";

// --- Writers, for these tests only: MPEG audio frames and a FLAC file's opening, as
// --- their format documents describe them, with silence where the sound would be.

const join = (...parts: ReadonlyArray<ArrayLike<number>>) => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};
const ascii = (text: string) => Array.from(text, (letter) => letter.charCodeAt(0));
const big = (value: number) => [24, 16, 8, 0].map((shift) => (value >>> shift) & 0xff);

// MPEG 1 layer III at 44.1 kHz, by the header's index: 5 is 64 kbit/s, 9 is 128, 14 is 320.
const kilobits = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const frame = (index = 9, inside: ReadonlyArray<number> = []) => {
  const out = new Uint8Array(Math.floor((144 * kilobits[index]! * 1000) / 44100));
  out.set([0xff, 0xfb, index << 4, 0x00]);
  // After the header and what a stereo frame says of its two channels.
  out.set(inside, 4 + 32);
  return out;
};
const frames = (count: number, index = 9) => Array.from({ length: count }, () => frame(index));
const perFrame = 1152 / 44100;

const id3 = (size: number) =>
  join(ascii("ID3"), [4, 0, 0], [0, 0, (size >> 7) & 0x7f, size & 0x7f], new Uint8Array(size));

const flac = (rate: number, samples: number) => {
  const info = new Uint8Array(34);
  info.set([rate >> 12, (rate >> 4) & 0xff, ((rate & 0x0f) << 4) | 0x02], 10);
  info.set([0xf0 | Math.floor(samples / 0x100000000), ...big(samples % 0x100000000)], 13);
  return join(ascii("fLaC"), [0x80, 0, 0, 34], info);
};

it("gives a FLAC file's length as the samples it counts at the rate it gives", () => {
  expect(secondsIn(flac(44100, 44100 * 215))).toBe(215);
  expect(secondsIn(flac(96000, 48000))).toBe(0.5);
  // More samples than thirty-two bits count: over a day at 96 kHz.
  expect(secondsIn(flac(96000, 96000 * 90000))).toBe(90000);
});

it("gives no length for a FLAC file that counts no samples, or is cut short", () => {
  expect(secondsIn(flac(44100, 0))).toBeUndefined();
  expect(secondsIn(flac(44100, 44100).subarray(0, 20))).toBeUndefined();
});

it("counts an MP3's frames where its encoder did not", () => {
  expect(secondsIn(join(...frames(100)))).toBeCloseTo(100 * perFrame, 9);
});

it("counts frames of differing bitrates each at its own length", () => {
  const mixed = [...frames(10, 5), ...frames(10, 14), ...frames(10, 9)];
  expect(secondsIn(join(...mixed))).toBeCloseTo(30 * perFrame, 9);
});

it("takes the count an encoder wrote in the first frame, under either of its names", () => {
  for (const name of ["Xing", "Info"]) {
    const first = frame(9, [...ascii(name), 0, 0, 0, 1, ...big(9000)]);
    expect(secondsIn(join(first, ...frames(3)))).toBeCloseTo(9000 * perFrame, 9);
  }
  const vbri = frame(9, [...ascii("VBRI"), 0, 1, 0, 0, 0, 0, ...big(0), ...big(7000)]);
  expect(secondsIn(join(vbri, ...frames(3)))).toBeCloseTo(7000 * perFrame, 9);
});

it("counts the frames where the first one names an encoder and gives no count", () => {
  const first = frame(9, [...ascii("Xing"), 0, 0, 0, 0]);
  expect(secondsIn(join(first, ...frames(9)))).toBeCloseTo(10 * perFrame, 9);
});

it("starts after a file's tag, and after what pads it, and stops at what follows the sound", () => {
  const tail = join(ascii("TAG"), new Uint8Array(125));
  const file = join(id3(300), new Uint8Array(700), ...frames(50), tail);
  expect(secondsIn(file)).toBeCloseTo(50 * perFrame, 9);
});

it("gives no length for one frame alone, for no frames, and for files of other kinds", () => {
  expect(secondsIn(frame())).toBeUndefined();
  expect(secondsIn(new Uint8Array(0))).toBeUndefined();
  expect(secondsIn(new Uint8Array(5000))).toBeUndefined();
  // Sound in another wrapping can hold what looks like frames; it is not asked.
  const looksLike = join(...frames(4));
  expect(secondsIn(join(ascii("RIFF"), [0, 0, 0, 0], ascii("WAVE"), looksLike))).toBeUndefined();
  expect(secondsIn(join(ascii("OggS"), looksLike))).toBeUndefined();
  expect(secondsIn(join([0, 0, 0, 24], ascii("ftypM4A "), looksLike))).toBeUndefined();
});

it("answers any bytes at all with nothing or a length above zero", () => {
  fc.assert(
    fc.property(fc.uint8Array({ maxLength: 4096 }), (bytes) => {
      const seconds = secondsIn(bytes);
      return seconds === undefined || (Number.isFinite(seconds) && seconds > 0);
    }),
  );
  // And bytes that open as a file of each kind, with anything after.
  fc.assert(
    fc.property(fc.uint8Array({ maxLength: 2048 }), fc.boolean(), (bytes, asFlac) => {
      const opened = asFlac ? join(ascii("fLaC"), bytes) : join([0xff, 0xfb, 0x90, 0], bytes);
      const seconds = secondsIn(opened);
      return seconds === undefined || (Number.isFinite(seconds) && seconds > 0);
    }),
  );
});
