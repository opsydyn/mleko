import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Style, When } from "@pleat/core";
import { Effect, Option } from "effect";
import fc from "fast-check";

import { StepFocus } from "./steps.ts";
import {
  ProgramEvent,
  ProgramMemory,
  programNumber,
  programReadout,
  ProgramSkip,
  programSkipped,
} from "./program.ts";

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

it.effect("falls to rows of five where a longer row's keys would be too small to press", () =>
  Effect.gen(function* () {
    const memory = HtmlLocator.role("group", { name: "Milk A programs" });
    const keys = HtmlLocator.role("group", { name: "Milk A programs keys" });
    const row = yield* HtmlScene.make(ProgramMemory, { ...props, columns: 10 });
    row.expectMount(StepFocus());
    // Ten to a row with room; five where the host is too narrow for ten of 24px.
    row.expect(memory).toHaveStyle({ "--program-columns": "10", "--program-columns-narrow": "5" });
    const style = Style.fromClassName(row.query(keys)?.attrs?.["class"] ?? "").style;
    const narrow = Option.getOrUndefined(
      Style.get(style, "gridTemplateColumns", When.container("(max-width: 293px)")),
    );
    expect(narrow).toContain("--program-columns-narrow");
    // A memory already in shorter rows keeps them.
    const four = yield* HtmlScene.make(ProgramMemory, { ...props, columns: 4 });
    four.expectMount(StepFocus());
    four.expect(memory).toHaveStyle({ "--program-columns": "4", "--program-columns-narrow": "4" });
  }),
);

it("skips to the next program or the one before, round the ends of the memory", () => {
  expect(programSkipped(4, 1, 1)).toEqual(Option.some(2));
  expect(programSkipped(4, 1, -1)).toEqual(Option.some(0));
  // Round from the last to the first, and back.
  expect(programSkipped(4, 3, 1)).toEqual(Option.some(0));
  expect(programSkipped(4, 0, -1)).toEqual(Option.some(3));
  // With none from memory in play: on to the first, back to the last.
  expect(programSkipped(4, -1, 1)).toEqual(Option.some(0));
  expect(programSkipped(4, -1, -1)).toEqual(Option.some(3));
  expect(programSkipped(4, 9, 1)).toEqual(Option.some(0));
  // An empty memory has none to skip to.
  expect(programSkipped(0, -1, 1)).toEqual(Option.none());
  fc.assert(
    fc.property(fc.integer({ min: 1, max: 40 }), fc.integer({ min: -3, max: 45 }), (count, at) => {
      const on = Option.getOrThrow(programSkipped(count, at, 1));
      const back = Option.getOrThrow(programSkipped(count, at, -1));
      // Always a program in the memory.
      expect(on >= 0 && on < count && back >= 0 && back < count).toBe(true);
      // From a program in the memory, back undoes on.
      const inPlay = ((at % count) + count) % count;
      const next = Option.getOrThrow(programSkipped(count, inPlay, 1));
      expect(programSkipped(count, next, -1)).toEqual(Option.some(inPlay));
      // As many presses as there are programs come round to where they began.
      const round = Array.from({ length: count }).reduce<number>(
        (from) => Option.getOrThrow(programSkipped(count, from, 1)),
        inPlay,
      );
      expect(round).toBe(inPlay);
    }),
  );
});

const skip = (name: RegExp) => HtmlLocator.role("button", { name });
it.effect("draws two skip keys, each saying which program it leads to", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ProgramSkip, props);
    s.expect(HtmlLocator.role("group", { name: "Milk A programs" })).toExist();
    expect(s.all(HtmlLocator.role("button"))).toHaveLength(2);
    s.expect(skip(/^Previous program, 01 First Light$/)).toHaveAttribute("disabled", false);
    s.expect(skip(/^Next program, 03 Vector Grid$/)).toHaveAttribute("disabled", false);
    // Each is drawn with an icon, and is named for assistive technology.
    expect(s.all(Locator.attr("data-icon")).map((icon) => icon.attrs?.["data-icon"])).toEqual([
      "return",
      "step",
    ]);
  }),
);

it.effect("asks for the program a skip key leads to, round the end of the memory", () =>
  Effect.gen(function* () {
    const last = yield* HtmlScene.make(ProgramSkip, { ...props, selected: 3 });
    last
      .click(skip(/^Next program, 00 Afterglow$/))
      .emitted(ProgramEvent.Chosen({ index: 0 }))
      .click(skip(/^Previous program, 02 Echo Zoom$/))
      .emitted(ProgramEvent.Chosen({ index: 2 }));
    // With a program from elsewhere in play, on leads to the first and back to the last.
    const elsewhere = yield* HtmlScene.make(ProgramSkip, { ...props, selected: -1 });
    elsewhere
      .click(skip(/^Next program, 00 Afterglow$/))
      .emitted(ProgramEvent.Chosen({ index: 0 }))
      .click(skip(/^Previous program, 03 Vector Grid$/))
      .emitted(ProgramEvent.Chosen({ index: 3 }));
  }),
);

it.effect("shows the program in play over its keys, where it is asked to", () =>
  Effect.gen(function* () {
    // Not unless asked: on a panel that names the program, the keys are all there is.
    const plain = yield* HtmlScene.make(ProgramSkip, props);
    expect(plain.all(Locator.attr("data-program-figure"))).toHaveLength(0);
    const figure = Locator.attr("data-program-figure");
    const shown = yield* HtmlScene.make(ProgramSkip, { ...props, figure: true });
    // For the eye: the keys already say where each leads, so it is not read out as well.
    shown.expect(figure).toHaveAttribute("aria-hidden", "true");
    // Its number stands still, and its name is on a line that travels where it is too
    // long for the display, so a panel a few letters wide still says it whole.
    const number = Locator.inside(figure, Locator.attr("data-program-number"));
    const name = Locator.inside(figure, Locator.attr("data-ticker"));
    shown.expect(number).toHaveText("02").expect(name).toHaveText("Echo Zoom");
    expect(shown.all(HtmlLocator.role("button"))).toHaveLength(2);
    // With a program from elsewhere in play there is no number, and its name is shown.
    const elsewhere = yield* HtmlScene.make(ProgramSkip, {
      ...props,
      selected: -1,
      figure: true,
      elsewhere: "Mine.milk",
    });
    elsewhere.expect(number).toHaveText("--").expect(name).toHaveText("Mine.milk");
    // And with nothing loaded it says so.
    const none = yield* HtmlScene.make(ProgramSkip, { ...props, selected: -1, figure: true });
    none.expect(number).toHaveText("--").expect(name).toHaveText("No program");
  }),
);

it.effect("has nothing to skip to in an empty memory, and its keys say so", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ProgramSkip, { ...props, names: [], selected: -1 });
    s.expect(skip(/^Previous program$/)).toHaveAttribute("disabled", "");
    s.expect(skip(/^Next program$/)).toHaveAttribute("disabled", "");
  }),
);
