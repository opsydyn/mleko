import fc from "fast-check";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect, Schema, Boolean as Bool } from "effect";

import { Led } from "./led.ts";
import { nextStep, StepEvent, StepFocus, StepRow } from "./steps.ts";

it("moves between steps with the arrow keys and stops at either end", () => {
  expect(nextStep("ArrowRight", 3, 16)).toBe(4);
  expect(nextStep("ArrowLeft", 3, 16)).toBe(2);
  expect(nextStep("ArrowRight", 15, 16)).toBe(15);
  expect(nextStep("ArrowLeft", 0, 16)).toBe(0);
  expect(nextStep("Home", 9, 16)).toBe(0);
  expect(nextStep("End", 9, 16)).toBe(15);
  // In one row, down and up move along it as right and left do.
  expect(nextStep("ArrowDown", 3, 16)).toBe(4);
  expect(nextStep("ArrowUp", 3, 16)).toBe(2);
  expect(nextStep("ArrowDown", 15, 16)).toBe(15);
  expect(nextStep("ArrowUp", 0, 16)).toBe(0);
  // Any other key leaves focus where it is.
  expect(nextStep("a", 9, 16)).toBeUndefined();
});

it("moves to the step above or below where the steps stand in rows", () => {
  // Ten in two rows of five.
  expect(nextStep("ArrowDown", 2, 10, 5)).toBe(7);
  expect(nextStep("ArrowUp", 7, 10, 5)).toBe(2);
  // There is none under the last row, nor over the first: focus stays, and the key is
  // still the row's.
  expect(nextStep("ArrowDown", 7, 10, 5)).toBe(7);
  expect(nextStep("ArrowUp", 2, 10, 5)).toBe(2);
  // Nor under a step the last row is too short to reach.
  expect(nextStep("ArrowDown", 4, 9, 5)).toBe(4);
  expect(nextStep("ArrowDown", 3, 9, 5)).toBe(8);
  // Left and right run on from one row into the next.
  expect(nextStep("ArrowRight", 4, 10, 5)).toBe(5);
  expect(nextStep("ArrowLeft", 5, 10, 5)).toBe(4);
  fc.assert(
    fc.property(
      fc.integer({ min: 2, max: 64 }),
      fc.nat(),
      fc.nat(),
      fc.constantFrom("ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"),
      (count, wide, seed, key) => {
        // Fewer to a row than there are steps, so they stand in more than one.
        const columns = 1 + (wide % (count - 1));
        const current = seed % count;
        const next = nextStep(key, current, count, columns)!;
        // Always a step of the row.
        expect(next).toBeGreaterThanOrEqual(0);
        expect(next).toBeLessThan(count);
        // Up and down keep to their column, and move one row or none.
        const vertical = nextStep("ArrowDown", current, count, columns)!;
        expect(vertical % columns).toBe(current % columns);
        expect([0, columns]).toContain(vertical - current);
      },
    ),
  );
});

const Lamps = Html.component({ name: "Lamps", message: Schema.Never, model: Schema.Null }).make({
  init: () => null,
  update: {},
  view: (h) =>
    h.div(
      Led(h, { on: true, label: "Sync" }),
      Led(h, { on: false, label: "Record" }),
      Led(h, { on: true }),
    ),
});

it.effect("says whether a named lamp is on, and keeps an unnamed one out of the way", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Lamps, {});
    s.expect(HtmlLocator.role("img", { name: "Sync, on" })).toExist();
    s.expect(HtmlLocator.role("img", { name: "Record, off" })).toExist();
    // Two lamps are lit, and only the two named ones are images.
    expect(s.all(Locator.attr("data-lit"))).toHaveLength(2);
    expect(s.all(HtmlLocator.role("img"))).toHaveLength(2);
  }),
);

const pattern = [true, false, false, false, true, false, false, false];
const props = { label: "Bass drum", steps: pattern, playing: 4 };
const step = (number: number, on: boolean) =>
  HtmlLocator.role("button", {
    name: `Step ${number}, ${Bool.match(on, { onTrue: () => "on", onFalse: () => "off" })}`,
  });

it.effect("shows each step as a toggle and marks the one being played", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(StepRow, props);
    s.expectMount(StepFocus());
    s.expect(HtmlLocator.role("group", { name: "Bass drum" })).toExist();
    s.expect(step(1, true)).toHaveAttribute("aria-pressed", "true");
    s.expect(step(2, false)).toHaveAttribute("aria-pressed", "false");
    s.expect(step(5, true)).toHaveAttribute("data-playing", "");
    s.expect(step(1, true)).toHaveAttribute("data-playing", false);
    // A step's lamp is lit when the step is on.
    expect(s.all(Locator.attr("data-lit"))).toHaveLength(2);
  }),
);

it.effect("asks to flip a step when its key is pressed, and leaves the answer to the caller", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(StepRow, props);
    s.expectMount(StepFocus())
      .click(step(2, false))
      .emitted(StepEvent.Toggled({ index: 1, on: true }))
      // Nothing changes until the caller says so.
      .expect(step(2, false))
      .toExist()
      .click(step(1, true))
      .emitted(StepEvent.Toggled({ index: 0, on: false }));
  }),
);

it.effect("takes one tab stop, which follows the arrow keys and the last key pressed", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(StepRow, props);
    s.expectMount(StepFocus());
    s.expect(step(1, true)).toHaveAttribute("tabindex", "0");
    s.expect(step(2, false)).toHaveAttribute("tabindex", "-1");
    // The arrow keys moved focus to the fourth step.
    s.mounted(StepFocus, 3);
    s.expect(step(4, false)).toHaveAttribute("tabindex", "0");
    s.expect(step(1, true)).toHaveAttribute("tabindex", "-1");
    s.click(step(6, false)).emitted(StepEvent.Toggled({ index: 5, on: true }));
    s.expect(step(6, false)).toHaveAttribute("tabindex", "0");
  }),
);

it.effect("keeps its tab stop inside the row when the row gets shorter", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(StepRow, props);
    s.expectMount(StepFocus()).mounted(StepFocus, 7);
    s.props({ ...props, steps: pattern.slice(0, 4), playing: -1 });
    s.expect(step(4, false)).toHaveAttribute("tabindex", "0");
  }),
);
