import { expect, it } from "vitest";
import { createFramePacing } from "./frame-pacing";

it("renders every nominal 60 Hz callback across a minute of rounded Chrome timestamps", () => {
  const pacing = createFramePacing();
  const start = 378.5;
  const rendered = Array.from({ length: 3600 }, (_, i) =>
    pacing.due(Math.round((start + i * 16.666) * 10) / 10),
  );
  expect(rendered.filter(Boolean)).toHaveLength(3600);
});

it.each([90, 120, 144, 175, 240])(
  "holds 60 logical ticks per second on a %i Hz display",
  (rate) => {
    const pacing = createFramePacing();
    let frames = 0;
    for (let i = 0; i < 10 * rate; i++) {
      if (pacing.due(Math.round((i * 10000) / rate) / 10)) frames++;
    }
    expect(frames).toBe(600);
  },
);

it("resumes immediately and never issues a burst after a long stall", () => {
  const pacing = createFramePacing();
  expect(pacing.due(100)).toBe(true);
  expect(pacing.due(1100)).toBe(true);
  expect(pacing.due(1108)).toBe(false);
  pacing.reset();
  expect(pacing.due(1110)).toBe(true);
  expect(pacing.due(1118)).toBe(false);
});
