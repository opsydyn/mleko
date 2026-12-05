import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { ButtonEvent, Message, PushButton, step } from "./button.ts";

it("reports one press and one release however many times the key repeats", () => {
  const down = step(false, Message.Down());
  expect(down).toEqual({ down: true, events: [ButtonEvent.Pressed()] });
  expect(step(true, Message.Down())).toEqual({ down: true, events: [] });
  expect(step(true, Message.Up())).toEqual({ down: false, events: [ButtonEvent.Released()] });
  expect(step(false, Message.Up())).toEqual({ down: false, events: [] });
});

it("ignores a press while disabled, but lets go of one held when it was disabled", () => {
  expect(step(false, Message.Down(), true)).toEqual({ down: false, events: [] });
  // Whatever it was doing for the hand that held it must end.
  expect(step(true, Message.Up(), true)).toEqual({
    down: false,
    events: [ButtonEvent.Released()],
  });
});

const props = { label: "Cue", legend: "CUE", ring: "#ff8a3d", lit: true };
const button = HtmlLocator.role("button", { name: "Cue" });
const pointer = {
  button: 0,
  x: 0,
  y: 0,
  shift: false,
  ctrl: false,
  alt: false,
  meta: false,
  pointerId: 1,
  pointerType: "mouse" as const,
};

it.effect("shows its legend and whether its ring is lit or pulsing", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(PushButton, props);
    s.expect(button).toHaveText("CUE").expect(button).toHaveAttributes({
      "data-lit": "",
      "data-pulse": false,
    });
    const waiting = yield* HtmlScene.make(PushButton, { ...props, lit: false, pulse: true });
    waiting.expect(button).toHaveAttributes({ "data-lit": false, "data-pulse": "" });
  }),
);

it.effect("reports a press and its release from the pointer and from the keyboard", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(PushButton, props);
    s.fire(button, "pointerdown", pointer)
      .emitted(ButtonEvent.Pressed())
      .expect(button)
      .toHaveAttribute("data-pressed", "")
      .fire(button, "pointerup", pointer)
      .emitted(ButtonEvent.Released())
      .keydown(button, "Enter")
      .emitted(ButtonEvent.Pressed())
      .keydown(button, "Enter", { repeat: true })
      .fire(button, "keyup", { key: "Enter" })
      .emitted(ButtonEvent.Released());
  }),
);

it.effect("lets go if focus leaves while it is held", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(PushButton, props);
    s.keydown(button, " ")
      .emitted(ButtonEvent.Pressed())
      .blur(button)
      .emitted(ButtonEvent.Released());
  }),
);

it.effect(
  "engraves an icon on its face in place of the legend, and is still named by its label",
  () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(PushButton, { ...props, icon: "play" });
      s.expect(button)
        .toExist()
        .expect(Locator.inside(button, Locator.tag("svg")))
        .toHaveAttributes({ "data-icon": "play", "aria-hidden": "true" })
        // The legend is what is printed when there is no icon: with one, it is not drawn.
        .expect(Locator.text("CUE"))
        .toBeAbsent();
    }),
);

it.effect("is greyed out and silent while disabled, and is still found by its name", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(PushButton, { ...props, disabled: true });
    s.expect(button)
      .toHaveAttributes({ disabled: "", "data-disabled": "" })
      // A press that reaches it anyway is not reported, nor drawn.
      .fire(button, "pointerdown", pointer)
      .expect(button)
      .toHaveAttribute("data-pressed", false)
      .props({ ...props, disabled: false })
      .expect(button)
      .toHaveAttributes({ disabled: false, "data-disabled": false })
      .fire(button, "pointerdown", pointer)
      .emitted(ButtonEvent.Pressed());
  }),
);

it.effect("a latching button is heard as pressed while it is on, and a plain one is not", () =>
  Effect.gen(function* () {
    const plain = yield* HtmlScene.make(PushButton, props);
    plain.expect(button).toHaveAttribute("aria-pressed", false);
    const latch = yield* HtmlScene.make(PushButton, { ...props, on: true });
    latch
      .expect(button)
      .toHaveAttribute("aria-pressed", "true")
      .props({ ...props, on: false })
      .expect(button)
      .toHaveAttribute("aria-pressed", "false");
  }),
);

it.effect("says which panel it shows and whether it is open, with its hint and shortcut", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(PushButton, {
      ...props,
      discloses: { panel: "dock", open: true },
      hint: "Show or hide the dock (H)",
      shortcut: "H",
    });
    s.expect(button).toHaveAttributes({
      "aria-controls": "dock",
      "aria-expanded": "true",
      title: "Show or hide the dock (H)",
      "aria-keyshortcuts": "H",
    });
    const bare = yield* HtmlScene.make(PushButton, props);
    bare.expect(button).toHaveAttributes({
      "aria-controls": false,
      "aria-expanded": false,
      title: false,
      "aria-keyshortcuts": false,
    });
  }),
);

it.effect("a key prints its icon beside its legend, where a round button shows one or other", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(PushButton, {
      ...props,
      shape: "Key",
      legend: "CUE",
      icon: "headphones",
    });
    s.expect(button)
      .toHaveAttribute("data-shape", "Key")
      .expect(button)
      .toHaveText("CUE")
      .expect(Locator.inside(button, Locator.tag("svg")))
      .toHaveAttribute("data-icon", "headphones");
    const round = yield* HtmlScene.make(PushButton, props);
    round.expect(button).toHaveAttribute("data-shape", "Round");
  }),
);

it.effect("prints a key's legend in the ink the panel gives it, and its own when given none", () =>
  Effect.gen(function* () {
    const key = { ...props, shape: "Key" as const };
    const inked = yield* HtmlScene.make(PushButton, { ...key, ink: "var(--panel-ink, #faedda)" });
    inked.expect(button).toHaveStyle({ "--button-ink": "var(--panel-ink, #faedda)" });
    const plain = yield* HtmlScene.make(PushButton, key);
    plain.expect(button).toHaveStyle({ "--button-ink": false });
  }),
);
