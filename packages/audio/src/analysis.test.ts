import { expect, it } from "vitest";
import { createAnalysis, fillFixture } from "./index";
it("advances the 48kHz cursor by 800 stereo frames, keeping channels distinct and accepting silence", () => {
  const a = createAnalysis(),
    block = new Float32Array(1600);
  fillFixture(0, block);
  expect(block[2]).toBeCloseTo(
    0.3 *
      (0.7 * Math.sin((2 * Math.PI * 110) / 48000) + 0.12 * Math.sin((2 * Math.PI * 5100) / 48000)),
    7,
  );
  const frame = a.update(block, 0);
  expect(frame.left).not.toEqual(frame.right);
  fillFixture(119, block);
  expect(block.every((x) => x === 0)).toBe(true);
  expect(a.update(block, 119).left.every((x) => x === 0)).toBe(true);
});

it("keeps both 512-bin spectra distinct and locates a tone above the band-summary range", () => {
  const pcm = new Float32Array(1600);
  for (let i = 0; i < 800; i++) pcm[2 * i] = Math.sin((2 * Math.PI * 320 * i) / 1024);
  const { spectrumLeft, spectrumRight } = createAnalysis().update(pcm, 0);
  expect(spectrumLeft).toHaveLength(512);
  expect(spectrumLeft.indexOf(Math.max(...spectrumLeft))).toBe(320);
  expect(Math.max(...spectrumRight)).toBe(0);
});

it("retains native band precision when the treble band is weak", () => {
  const pcm = new Float32Array(1600),
    a = createAnalysis();
  for (let frame = 0; frame < 30; frame++) {
    fillFixture(frame, pcm);
    const bands = a.update(pcm, frame).immediate;
    if (frame === 0) expect(bands[0]).toBeCloseTo(19.486818313599, 5);
    // The fixture's treble comes from FFT leakage here. Compare relative error across math libraries.
    if (frame === 29) expect(Math.abs(bands[2]! / 2.0350110530853 - 1)).toBeLessThan(1e-4);
  }
});
