import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Style } from "@pleat/core";
import { Effect, Option } from "effect";

import { ChoiceEvent, init, Message, step, type ChoiceProps } from "./choice.ts";
import { liftedAt, Selector, selectorAngles } from "./selector.ts";
import { Toggle } from "./toggle.ts";

const voices = ["BD", "SD", "LT", "MT"];
const props: ChoiceProps = { label: "Instrument", options: voices, value: "SD" };
// One position of travel for every 28 px of drag.
const gearing = 28;
const chosen = (index: number) => ChoiceEvent.Selected({ value: voices[index]!, index });

it("selects the position a drag has reached, and stops at the last one", () => {
  const pressed = step(init(props), props, Message.Pressed({ at: 0 }), gearing).model;
  expect(step(pressed, props, Message.Moved({ at: 10 }), gearing).select).toBeUndefined();
  expect(step(pressed, props, Message.Moved({ at: 20 }), gearing).select).toBe(2);
  expect(step(pressed, props, Message.Moved({ at: -30 }), gearing).select).toBe(0);
  expect(step(pressed, props, Message.Moved({ at: 900 }), gearing).select).toBe(3);
});

it("moves one position per key step and does not run past either end", () => {
  const model = init(props);
  expect(step(model, props, Message.Stepped({ by: 1 }), gearing).select).toBe(2);
  expect(step(model, props, Message.Stepped({ by: -1 }), gearing).select).toBe(0);
  const last = { ...props, value: "MT" };
  expect(step(init(last), last, Message.Stepped({ by: 1 }), gearing).select).toBeUndefined();
});

it("treats a tap as a throw to the next position only when asked to, wrapping at the end", () => {
  const tap = (value: string, cycles: boolean) => {
    const at = { ...props, value };
    const pressed = step(init(at), at, Message.Pressed({ at: 0 }), gearing).model;
    return step(pressed, at, Message.Released({ cycles }), gearing).select;
  };
  expect(tap("SD", true)).toBe(2);
  expect(tap("MT", true)).toBe(0);
  expect(tap("SD", false)).toBeUndefined();
});

it("does not throw the switch again when a drag is let go", () => {
  const pressed = step(init(props), props, Message.Pressed({ at: 0 }), gearing).model;
  const dragged = step(pressed, props, Message.Moved({ at: 30 }), gearing).model;
  expect(step(dragged, props, Message.Released({ cycles: true }), gearing).select).toBeUndefined();
});

it("starts on the first position when the value is not one of the options", () => {
  const lost = { ...props, value: "??" };
  expect(init(lost).position).toBe(0);
  expect(step(init(lost), lost, Message.Stepped({ by: 1 }), gearing).select).toBe(1);
});

it("swings to a new position and settles on it exactly", () => {
  let model = init(props);
  const moved = { ...props, value: "MT" };
  for (let frame = 0; frame < 60; frame++) {
    model = step(model, moved, Message.Frame({ delta: 16 }), gearing).model;
  }
  expect(model.position).toBe(3);
});

const dial = HtmlLocator.role("slider");
const pointer = (x: number, y: number) => ({
  button: 0,
  x,
  y,
  shift: false,
  ctrl: false,
  alt: false,
  meta: false,
  pointerId: 1,
  pointerType: "mouse" as const,
});

it.effect("announces a selector as its chosen option out of the positions it has", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Selector, props);
    s.expect(dial).toHaveAttributes({
      "aria-label": "Instrument",
      "aria-valuemin": "0",
      "aria-valuemax": "3",
      "aria-valuenow": "1",
      "aria-valuetext": "SD",
      tabindex: "0",
    });
  }),
);

it.effect("turns a selector from the keyboard, by dragging, and by its printed positions", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Selector, props);
    s.keydown(dial, "ArrowUp")
      .emitted(chosen(2))
      .expectDefaultPrevented()
      .keydown(dial, "Home")
      .emitted(chosen(0))
      // Dragging upward turns it clockwise, one position per 28 px.
      .fire(dial, "pointerdown", pointer(0, 100))
      .fire(dial, "pointermove", pointer(0, 70))
      .emitted(chosen(2))
      .fire(dial, "pointerup", pointer(0, 70))
      .click(Locator.text("MT"))
      .emitted(chosen(3));
  }),
);

const variation = { label: "Variation", options: ["A", "AB", "B"], value: "A" };
const lever = HtmlLocator.role("slider");

it.effect(
  "goes straight to a printed name that is pressed, and its release throws nothing on",
  () =>
    Effect.gen(function* () {
      const range = { label: "Range", options: ["LO", "MID", "HI"], value: "LO" };
      for (const orientation of ["Horizontal", "Vertical"] as const) {
        const s = yield* HtmlScene.make(Toggle, { ...range, orientation });
        s.fire(Locator.text("HI"), "pointerdown", pointer(10, 0))
          .emitted(ChoiceEvent.Selected({ value: "HI", index: 2 }))
          // The caller takes the choice before the finger lifts.
          .props({ ...range, value: "HI", orientation })
          .fire(lever, "pointerup", pointer(10, 0))
          .expect(lever)
          .toHaveAttribute("aria-valuetext", "HI");
      }
    }),
);

it.effect("prints a toggle's names as a small legend, at the size its panel prints them", () =>
  Effect.gen(function* () {
    for (const orientation of ["Horizontal", "Vertical"] as const) {
      const s = yield* HtmlScene.make(Toggle, { ...variation, orientation });
      const names = s.all(Locator.attr("aria-hidden"))[0];
      const style = Style.fromClassName(names?.attrs?.["class"] ?? "").style;
      // 9px on a plain panel, and on one that scales its legends, nine of its units.
      expect(Option.getOrUndefined(Style.get(style, "fontSize"))).toBe(
        "max(var(--surface-legend-floor, 9px), calc(9 * var(--surface-legend-unit, 1px)))",
      );
    }
  }),
);

it.effect("throws a toggle to its next position on a tap, and follows a drag", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Toggle, { ...variation, orientation: "Horizontal" });
    s.expect(lever).toHaveAttributes({
      "aria-orientation": "horizontal",
      "aria-valuetext": "A",
    });
    s.fire(lever, "pointerdown", pointer(10, 0))
      .fire(lever, "pointerup", pointer(10, 0))
      .emitted(ChoiceEvent.Selected({ value: "AB", index: 1 }))
      // A drag to the right, two positions' worth.
      .fire(lever, "pointerdown", pointer(10, 0))
      .fire(lever, "pointermove", pointer(60, 0))
      .emitted(ChoiceEvent.Selected({ value: "B", index: 2 }))
      .fire(lever, "pointerup", pointer(60, 0));
  }),
);

it("prints a selector's positions 30 degrees apart, or as far as asked, never past 270", () => {
  expect(selectorAngles(4)).toEqual([-45, -15, 15, 45]);
  // Longer names, such as "2 beats" beside "Bar", ask for more room.
  expect(selectorAngles(4, 45)).toEqual([-67.5, -22.5, 22.5, 67.5]);
  expect(selectorAngles(12, 45).at(-1)! - selectorAngles(12, 45)[0]!).toBe(270);
  expect(selectorAngles(1, 45)).toEqual([0]);
});

it("staggers every other name from the middle out, so neighbours never share an arc", () => {
  const lifts = (count: number) => Array.from({ length: count }, (_, at) => liftedAt(at, count));
  expect(lifts(5)).toEqual([true, false, true, false, true]);
  expect(lifts(4)).toEqual([false, true, true, false]);
  for (let count = 2; count <= 12; count++) {
    const each = lifts(count);
    // Mirrored about the middle, and alternating away from it on each side.
    expect(each).toEqual([...each].reverse());
    const half = Math.ceil(count / 2);
    for (let at = half; at < count - 1; at++) expect(each[at + 1]).toBe(!each[at]);
  }
});
