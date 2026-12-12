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

it("samples the prior frame of a retained target only before its writer", () => {
  const prior = { ...warp, auxiliary: "target:blur", auxiliaryFrame: "previous" } as const;
  const write = { target: "target:blur", read: "current" } as const;
  expect(() => validateGraph([prior, write, screen])).not.toThrow();
  expect(() => validateGraph([prior, screen])).toThrow();
  expect(() => validateGraph([warp, write, prior, screen])).toThrow();
});

it("preserves an earlier-frame motion attachment until its consumer has finished", () => {
  const draw = { target: "previous", read: "target:uv", readFrame: "previous" } as const;
  const map = { target: "target:uv", read: "none" } as const;
  expect(() => validateGraph([draw, warp, map, screen])).not.toThrow();
  expect(() => validateGraph([map, draw, warp, screen])).toThrow();
  expect(() => validateGraph([warp, draw, map, screen])).toThrow();
  expect(() => validateGraph([{ target: "previous", read: "previous" }, warp, screen])).toThrow();
});

it("lets an intermediate return its copy of the previous frame before another stage reads it", () => {
  const out = { target: "target:rows", read: "previous" } as const;
  const draw = {
    target: "target:rows",
    read: "target:uv",
    readFrame: "previous",
    loadIntermediate: true,
  } as const;
  const back = { target: "previous", read: "target:rows" } as const;
  const map = { target: "target:uv", read: "none" } as const;
  expect(() => validateGraph([out, draw, back, warp, map, screen])).not.toThrow();
  // Not once the warp has read it, and not from another target.
  expect(() => validateGraph([out, draw, warp, back, map, screen])).toThrow();
  expect(() =>
    validateGraph([out, map, { target: "previous", read: "target:uv" }, warp, screen]),
  ).toThrow();
});

it("checks every auxiliary texture in a multi-texture pass", () => {
  const one = { target: "target:one", read: "current" } as const;
  const two = { target: "target:two", read: "target:one" } as const;
  const both = { ...screen, auxiliary: ["target:one", "target:two"] } as const;
  expect(() => validateGraph([warp, one, two, both])).not.toThrow();
  expect(() => validateGraph([warp, one, both])).toThrow();
});

it("loads an intermediate attachment only after a same-frame writer", () => {
  const seed = { target: "target:waves", read: "current" } as const;
  const draw = { target: "target:waves", read: "none", loadIntermediate: true } as const;
  expect(() => validateGraph([warp, seed, draw, screen])).not.toThrow();
  expect(() => validateGraph([warp, draw, screen])).toThrow();
  expect(() => validateGraph([warp, { ...draw, target: "history" }, screen])).toThrow();
});

it("keeps optional display draws out of required simulation inputs", () => {
  const picture = { target: "target:picture", read: "previous", displayOnly: true } as const;
  const composite = {
    target: "target:composite",
    read: "current",
    displayRead: picture.target,
  } as const;
  const present = { ...screen, auxiliary: composite.target } as const;
  expect(() => validateGraph([picture, warp, composite, present])).not.toThrow();
  for (const stages of [
    [warp, composite, present],
    [picture, { ...warp, read: picture.target }, screen],
    [picture, { ...warp, auxiliary: picture.target }, screen],
    [picture, { ...warp, displayOnly: true }, screen],
    [picture, { ...picture, displayOnly: false }, warp, screen],
  ] as const)
    expect(() => validateGraph(stages)).toThrow();
});

it("isolates retained display feedback from simulation reads, including prior-frame reads", () => {
  const fine = { target: "target:fine", read: "current", displayOnly: true } as const;
  const draw = {
    target: "target:draw",
    read: "target:fine",
    readFrame: "previous",
    displayOnly: true,
    doubleGrid: true,
  } as const;
  expect(() => validateGraph([draw, warp, fine, screen])).not.toThrow();
  expect(() =>
    validateGraph([{ ...warp, read: "target:fine", readFrame: "previous" }, fine, screen]),
  ).toThrow();
  expect(() =>
    validateGraph([
      { ...warp, auxiliary: "target:fine", auxiliaryFrame: "previous" },
      fine,
      screen,
    ]),
  ).toThrow();
  expect(() => validateGraph([{ ...warp, doubleGrid: true }, screen])).toThrow();
});
