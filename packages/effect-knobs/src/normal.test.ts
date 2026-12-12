import { expect, it } from "@effect/vitest";

import { normalTowards } from "./normal.ts";

// A normalling line points in from where its default comes from, along the signal.

it("points down from a row above, up from a row below, and along a row from the source's side", () => {
  const at = (row: number, index: number) => ({ row, index });
  expect(normalTowards(at(0, 3), at(1, 0))).toBe("Down");
  expect(normalTowards(at(1, 0), at(0, 3))).toBe("Up");
  expect(normalTowards(at(0, 0), at(0, 2))).toBe("Right");
  expect(normalTowards(at(0, 2), at(0, 0))).toBe("Left");
});
