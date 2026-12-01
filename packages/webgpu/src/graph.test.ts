import { expect, it } from "vitest";
import fc from "fast-check";
import { validateGraph } from "./graph";
const warp = { target: "history", read: "previous" } as const,
  overlay = { target: "history", read: "none" } as const,
  screen = { target: "screen", read: "current" } as const;
it("rejects attachment hazards, missing history and stages after presentation", () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 12 }), (n) => {
      const layers = Array.from({ length: n }, () => overlay);
      expect(() => validateGraph([warp, ...layers, screen])).not.toThrow();
      for (const order of [
        [screen],
        [warp, ...layers],
        [warp, screen, overlay],
        [warp, { target: "history", read: "current" }, screen],
      ] as const)
        expect(() => validateGraph(order)).toThrow();
    }),
  );
});

it("requires sampled scratch textures to be written before use and forbids attachment aliasing", () => {
  const horizontal = { target: "target:half", read: "current" } as const;
  const bloom = { target: "target:quarter", read: "target:half" } as const;
  const result = { ...screen, auxiliary: "target:quarter" } as const;
  expect(() => validateGraph([warp, horizontal, bloom, overlay, result])).not.toThrow();
  for (const stages of [
    [warp, bloom, result],
    [warp, horizontal, { ...horizontal, read: "target:half" }, screen],
    [warp, horizontal, result],
    [horizontal, screen],
  ] as const)
    expect(() => validateGraph(stages)).toThrow();
});
