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
