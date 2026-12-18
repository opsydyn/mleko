import { describe, expect, it } from "@effect/vitest";
import fc from "fast-check";

import { resampledLength, resampler, resamples } from "./resampler";

type Piece = { readonly left: Float32Array; readonly right: Float32Array };

/** Everything a resampler gives for `pieces`, joined, a channel at a time. */
const through = (from: number, to: number, pieces: ReadonlyArray<Piece>) => {
  const resampling = resampler(from, to)!;
  const out = [...pieces.map((piece) => resampling.push(piece)), resampling.end()];
  const join = (side: "left" | "right") => {
    const all = new Float32Array(out.reduce((sum, piece) => sum + piece[side].length, 0));
    let at = 0;
    for (const piece of out) {
      all.set(piece[side], at);
      at += piece[side].length;
    }
    return all;
  };
  return { left: join("left"), right: join("right"), out };
};

/** A tone of `hertz` at `rate`, `length` samples, starting at sample `from`. */
const tone = (hertz: number, rate: number, length: number, from = 0, gain = 0.5) =>
  Float32Array.from(
    { length },
    (_, i) => gain * Math.sin((2 * Math.PI * hertz * (from + i)) / rate),
  );

/** The largest difference between two runs, as decibels below full scale. */
const worst = (a: Float32Array, b: Float32Array) => {
  let most = 0;
  for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i]! - b[i]!));
  return 20 * Math.log10(most);
};

/** Cuts `samples` into pieces where `cuts` say, each a share of its length. */
const cutAt = (samples: Float32Array, cuts: ReadonlyArray<number>) => {
  const at = [...new Set(cuts.map((cut) => Math.floor(cut * samples.length)))].sort(
    (a, b) => a - b,
  );
  return [0, ...at, samples.length]
    .slice(1)
    .map((to, index, ends) => samples.subarray(index === 0 ? 0 : ends[index - 1], to));
};

const rates = [22050, 32000, 44100, 48000, 88200, 96000] as const;

describe("a streaming resampler", () => {
  it("gives the same samples however the track is cut into pieces", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...rates),
        fc.constantFrom(...rates),
        fc.integer({ min: 0, max: 3000 }),
        fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { maxLength: 12 }),
        fc.boolean(),
        (from, to, length, cuts, stereo) => {
          const left = tone(997, from, length);
          const right = stereo ? tone(3001, from, length, 7, 0.3) : left;
          const whole = through(from, to, [{ left, right }]);
          const lefts = cutAt(left, cuts);
          const rights = stereo ? cutAt(right, cuts) : lefts;
          const cut = through(
            from,
            to,
            lefts.map((piece, index) => ({ left: piece, right: rights[index]! })),
          );
          expect(cut.left).toEqual(whole.left);
          expect(cut.right).toEqual(whole.right);
          expect(whole.left.length).toBe(resampledLength(length, from, to));
          expect(whole.right.length).toBe(whole.left.length);
        },
      ),
      { numRuns: 300 },
    );
  });

  it("gives a sample as soon as the input it reaches over has come", () => {
    const resampling = resampler(44100, 48000)!;
    const input = tone(1000, 44100, 44100);
    let given = 0;
    for (let at = 0; at < input.length; at += 441) {
      const piece = input.subarray(at, at + 441);
      given += resampling.push({ left: piece, right: piece }).left.length;
      // Every output sample whose taps end before what has come is given: about 32 samples back.
      expect(Math.floor((at + 441 - 32) * (48000 / 44100)) - given).toBeLessThanOrEqual(2);
    }
  });

  it("gives a mono track as one array for both sides", () => {
    const resampling = resampler(44100, 48000)!;
    const piece = tone(440, 44100, 4410);
    const out = resampling.push({ left: piece, right: piece });
    expect(out.right).toBe(out.left);
    const rest = resampling.end();
    expect(rest.right).toBe(rest.left);
  });

  it("passes a track at the same rate through untouched", () => {
    const left = tone(440, 48000, 1000);
    const right = tone(660, 48000, 1000);
    const out = through(48000, 48000, [{ left, right }]);
    expect(out.left).toEqual(left);
    expect(out.right).toEqual(right);
  });

  // Each tone is resampled and set against the same tone made at the new rate. The ends,
  // where the track starts and stops against silence, are left out.
  // Each floor is what was measured on 18 December 2026, less 5 dB.
  for (const [from, to, hertz, floor] of [
    [44100, 48000, 1000, -92],
    [44100, 48000, 10000, -93],
    [44100, 48000, 18000, -81],
    [48000, 44100, 1000, -93],
    [48000, 44100, 18000, -83],
    [96000, 44100, 5000, -99],
    [22050, 48000, 5000, -93],
  ] as const)
    it(`resamples a ${hertz} Hz tone from ${from} to ${to} Hz within ${floor} dB`, () => {
      const out = through(from, to, [
        { left: tone(hertz, from, from), right: tone(hertz, from, from) },
      ]);
      const edge = 200;
      const truth = tone(hertz, to, out.left.length - 2 * edge, edge);
      expect(worst(out.left.subarray(edge, out.left.length - edge), truth)).toBeLessThan(floor);
    });

  it("carries a constant through unchanged", () => {
    const level = new Float32Array(44100).fill(0.5);
    const out = through(44100, 48000, [{ left: level, right: level }]).left.subarray(100, -100);
    for (const sample of out) expect(Math.abs(sample - 0.5)).toBeLessThan(1e-6);
  });

  it("keeps out what the lower rate cannot hold", () => {
    // 30 kHz is above 44.1 kHz's Nyquist frequency; left in, it would fold down to 14.1 kHz.
    const out = through(96000, 44100, [
      { left: tone(30000, 96000, 96000), right: tone(30000, 96000, 96000) },
    ]);
    const middle = out.left.subarray(200, -200);
    expect(worst(middle, new Float32Array(middle.length))).toBeLessThan(-95);
  });

  it("refuses rates whose ratio has too many places to keep", () => {
    expect(resamples(44100, 48000)).toBe(true);
    expect(resamples(96000, 44100)).toBe(true);
    expect(resamples(44100, 44101)).toBe(false);
    expect(resampler(44100, 44101)).toBeUndefined();
    expect(resamples(0, 48000)).toBe(false);
  });
});
