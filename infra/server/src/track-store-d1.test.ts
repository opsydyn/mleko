import { expect, it } from "vitest";

import { holding } from "./track-store-d1.ts";

it("matches a text anywhere in a title, whatever its case or the space around it", () => {
  expect(holding(" Tone ")).toBe("%tone%");
  expect(holding("")).toBe("%%");
});

it("takes a text's own wildcards as plain characters", () => {
  expect(holding("100%")).toBe("%100\\%%");
  expect(holding("a_b")).toBe("%a\\_b%");
  expect(holding("back\\slash")).toBe("%back\\\\slash%");
});
