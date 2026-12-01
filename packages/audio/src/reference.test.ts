import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { createAnalysis, fillFixture } from "./index";
it("matches native aligned stereo, bass attenuation and volume across all 120 frames", () => {
  const bytes = readFileSync(
    new URL("../../../verification/reference/signals.f32", import.meta.url),
  );
  const trace = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
  expect(trace.length).toBe(120 * 963);
  const a = createAnalysis(),
    pcm = new Float32Array(1600);
  let stereo = 0,
    bass = 0,
    volume = 0;
  for (let tick = 0; tick < 120; tick++) {
    fillFixture(tick, pcm);
    const s = a.update(pcm, tick),
      p = tick * 963;
    bass = Math.max(bass, Math.abs(s.bassAtt - trace[p + 1]!));
    volume = Math.max(volume, Math.abs(s.volume - trace[p + 2]!) / Math.max(1, trace[p + 2]!));
    for (let i = 0; i < 480; i++)
      stereo = Math.max(
        stereo,
        Math.abs(s.left[i]! - trace[p + 3 + i]!),
        Math.abs(s.right[i]! - trace[p + 483 + i]!),
      );
  }
  expect({ stereo, bass, volume }).toEqual({
    stereo: expect.closeTo(0, 3),
    bass: expect.closeTo(0, 3),
    volume: expect.closeTo(0, 2),
  });
});
