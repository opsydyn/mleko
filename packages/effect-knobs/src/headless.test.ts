import { Html } from "@effect/ui/html";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Story } from "@effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { ControlEvent, init as initControl, Wheel } from "./control";
import { HeadlessJogWheel, HeadlessPad, HeadlessSlider } from "./headless";
import { Grab, init as initJog, JogEvent } from "./jog";
import { PadEvent, Strike } from "./pad";

const gain = {
  label: "Gain",
  min: 0,
  max: 10,
  value: 5,
  rest: 0,
  taper: "Linear" as const,
  valueText: "5",
  orientation: "Vertical" as const,
};
const slider = HtmlLocator.role("slider", { name: "Gain" });

it.effect("gives a caller's own element the slider's semantics and keyboard", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(HeadlessSlider, gain, {
      elements: Html,
      view: (headlessSlider, h) =>
        headlessSlider.root(h.div.attr("data-mine", "yes")).children(h.span.children("cap")),
    });
    s.expectMount(Wheel());
    s.expect(slider)
      .toHaveAttributes({
        "data-mine": "yes",
        "aria-valuenow": "5",
        "aria-valuemin": "0",
        "aria-valuemax": "10",
        "aria-orientation": "vertical",
        tabindex: "0",
      })
      // An arrow key is a fiftieth of the travel, as it is on the drawn knob.
      .keydown(slider, "ArrowUp")
      .emitted(ControlEvent.Changed({ value: 5.2 }))
      .keydown(slider, "Home")
      .emitted(ControlEvent.Changed({ value: 0 }));
  }),
);

it("tells the caller where the control is and how much of it is lit", () => {
  const props = { ...gain, value: 2.5 };
  const parts = Story.parts(HeadlessSlider, { model: initControl(props), props });
  expect(parts.position).toBe(0.25);
  expect(parts.from).toBe(0);
  expect(parts.to).toBe(0.25);
  expect(parts.pressed).toBe(false);
});

it.effect("drags a headless slider over the travel the caller gives it", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(
      HeadlessSlider,
      { ...gain, orientation: "Horizontal" as const, travel: 100 },
      { elements: Html, view: (headlessSlider, h) => headlessSlider.root(h.div) },
    );
    const at = (x: number) => ({
      button: 0,
      x,
      y: 0,
      shift: false,
      ctrl: false,
      alt: false,
      meta: false,
      pointerId: 1,
      pointerType: "mouse" as const,
    });
    s.expectMount(Wheel());
    // Thirty pixels of a hundred is three tenths of the range.
    s.fire(slider, "pointerdown", at(0))
      .fire(slider, "pointermove", at(30))
      .emitted(ControlEvent.Changed({ value: 8 }));
  }),
);

it.effect("strikes a caller's own pad from the keyboard and reports it held down", () =>
  Effect.gen(function* () {
    const pad = HtmlLocator.role("button", { name: "Cue 1, set" });
    const s = yield* HtmlScene.make(
      HeadlessPad,
      { label: "Cue 1", status: "set" },
      {
        elements: Html,
        view: (headlessPad, h) =>
          headlessPad.root(h.div).children(headlessPad.pressed ? "down" : "up"),
      },
    );
    s.expectMount(Strike());
    s.expect(pad).toHaveText("up");
    s.keydown(pad, " ")
      .emitted(PadEvent.Struck({ velocity: 1 }))
      .expect(pad)
      .toHaveText("down");
  }),
);

it.effect("turns a caller's own wheel from the keyboard", () =>
  Effect.gen(function* () {
    const wheel = HtmlLocator.role("spinbutton", { name: "Jog" });
    const s = yield* HtmlScene.make(
      HeadlessJogWheel,
      { label: "Jog", valueText: "0:00" },
      { elements: Html, view: (headlessJogWheel, h) => headlessJogWheel.root(h.div) },
    );
    s.expectMount(Grab());
    s.keydown(wheel, "ArrowRight").emitted(JogEvent.Turned({ turns: 1 / 96 }));
    expect(
      Story.parts(HeadlessJogWheel, { model: initJog(), props: { label: "Jog", valueText: "" } })
        .angle,
    ).toBe(0);
  }),
);
