import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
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
