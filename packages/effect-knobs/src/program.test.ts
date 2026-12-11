import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { StepFocus } from "./steps.ts";
import { ProgramEvent, ProgramMemory, programNumber, programReadout } from "./program.ts";

const names = ["Afterglow", "First Light", "Echo Zoom", "Vector Grid"];
const props = { label: "Milk A programs", names, selected: 2 };
const key = (index: number) =>
  HtmlLocator.role("button", { name: `Program ${index}, ${names[index]}` });

it("numbers a program by its place from 0, in two figures", () => {
  expect(programNumber(0)).toBe("00");
  expect(programNumber(9)).toBe("09");
  expect(programNumber(12)).toBe("12");
});

it("shows the program in play, or one from elsewhere, or none", () => {
  expect(programReadout(names, 1, "Mine.milk")).toEqual({ number: "01", name: "First Light" });
  expect(programReadout(names, -1, "Mine.milk")).toEqual({ number: "--", name: "Mine.milk" });
  expect(programReadout(names, -1, undefined)).toEqual({ number: "--", name: "No program" });
  // A number past the end of memory is not a program in it.
  expect(programReadout(names, 7, undefined)).toEqual({ number: "--", name: "No program" });
});

it.effect("names each key's program and marks the one in play, its lamp lit", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ProgramMemory, props);
    s.expectMount(StepFocus());
    s.expect(HtmlLocator.role("group", { name: "Milk A programs" })).toExist();
    s.expect(key(2)).toHaveAttribute("aria-pressed", "true");
    s.expect(key(0)).toHaveAttribute("aria-pressed", "false");
    s.expect(key(2)).toHaveAttribute("data-chosen", "");
    s.expect(key(0)).toHaveAttribute("data-chosen", false);
    expect(s.all(Locator.attr("data-lit"))).toHaveLength(1);
    s.expect(Locator.attr("data-program-display")).toHaveText("02Echo Zoom");
  }),
);

it.effect("asks for a program when its key is pressed, and leaves loading it to the caller", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ProgramMemory, props);
    s.expectMount(StepFocus())
      .click(key(3))
      .emitted(ProgramEvent.Chosen({ index: 3 }))
      // Nothing changes until the caller says so.
      .expect(key(2))
      .toHaveAttribute("aria-pressed", "true");
  }),
);

it.effect("takes one tab stop, on the program in play", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ProgramMemory, props);
    s.expectMount(StepFocus());
    s.expect(key(2)).toHaveAttribute("tabindex", "0");
    s.expect(key(0)).toHaveAttribute("tabindex", "-1");
  }),
);

it.effect("names a program from elsewhere when none from memory is in play", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ProgramMemory, {
      ...props,
      selected: -1,
      elsewhere: "Mine.milk",
    });
    s.expectMount(StepFocus());
    s.expect(Locator.attr("data-program-display")).toHaveText("--Mine.milk");
    expect(s.all(Locator.attr("data-lit"))).toHaveLength(0);
    // With none in play, Tab lands on the first key.
    s.expect(key(0)).toHaveAttribute("tabindex", "0");
  }),
);

it.effect("draws the keys alone, with no display, on a panel that names the program itself", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ProgramMemory, { ...props, compact: true, alone: true });
    s.expectMount(StepFocus());
    expect(s.all(Locator.attr("data-program-display"))).toHaveLength(0);
    expect(s.all(HtmlLocator.role("button"))).toHaveLength(names.length);
    s.expect(key(2)).toHaveAttribute("aria-pressed", "true");
  }),
);

it.effect("lights the chosen key in place of a lamp when compact, and keeps the display", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ProgramMemory, { ...props, compact: true });
    s.expectMount(StepFocus());
    s.expect(Locator.attr("data-program-display")).toHaveText("02Echo Zoom");
    expect(s.all(Locator.attr("data-lit"))).toHaveLength(0);
    s.expect(key(2)).toHaveAttribute("aria-pressed", "true");
    s.expect(key(2)).toHaveAttribute("data-chosen", "");
  }),
);
