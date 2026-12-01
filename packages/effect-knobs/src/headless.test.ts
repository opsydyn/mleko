import { Html } from "@effect/ui/html";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator, Story } from "@effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect, Boolean as Bool, Match } from "effect";

import { ButtonEvent } from "./button.ts";
import { ChoiceEvent, init as initChoice } from "./choice.ts";
import { ControlEvent, init as initControl, Wheel } from "./control.ts";
import {
  HeadlessButton,
  HeadlessChoice,
  HeadlessJogWheel,
  HeadlessKillSwitch,
  HeadlessPad,
  HeadlessSlider,
  HeadlessStepRow,
} from "./headless.ts";
import { Grab, init as initJog, JogEvent, Message as JogMessage, step as jogStep } from "./jog.ts";
import { KillEvent } from "./kill.ts";
import { PadEvent, Strike } from "./pad.ts";
import { StepEvent, StepFocus } from "./steps.ts";

const downOrUp = (down: boolean) => Bool.match(down, { onTrue: () => "down", onFalse: () => "up" });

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
        view: (headlessPad, h) => headlessPad.root(h.div).children(downOrUp(headlessPad.pressed)),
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
const deck = {
  label: "Deck",
  options: ["A", "B", "C"],
  value: "A",
  orientation: "Horizontal" as const,
};
const chooser = HtmlLocator.role("slider", { name: "Deck" });

it.effect("steps a caller's own selector by key and jumps to an option that is pressed", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(HeadlessChoice, deck, {
      elements: Html,
      view: (headlessChoice, h) =>
        headlessChoice
          .root(h.div)
          .children(
            deck.options.map((name, index) =>
              headlessChoice.option(h.div.key(name), index).children(name),
            ),
          ),
    });
    s.expect(chooser)
      .toHaveAttributes({ "aria-valuenow": "0", "aria-valuetext": "A", "aria-valuemax": "2" })
      .keydown(chooser, "ArrowRight")
      .emitted(ChoiceEvent.Selected({ value: "B", index: 1 }))
      .keydown(chooser, "End")
      .emitted(ChoiceEvent.Selected({ value: "C", index: 2 }))
      .fire(Locator.text("C"), "pointerdown", pointer)
      .emitted(ChoiceEvent.Selected({ value: "C", index: 2 }));
    expect(Story.parts(HeadlessChoice, { model: initChoice(deck), props: deck }).index).toBe(0);
  }),
);

it.effect("throws a headless toggle to its next position on a tap, only when asked to", () =>
  Effect.gen(function* () {
    const tapped = yield* HtmlScene.make(
      HeadlessChoice,
      { ...deck, cycles: true },
      { elements: Html, view: (headlessChoice, h) => headlessChoice.root(h.div) },
    );
    tapped
      .fire(chooser, "pointerdown", pointer)
      .fire(chooser, "pointerup", pointer)
      .emitted(ChoiceEvent.Selected({ value: "B", index: 1 }));
    const still = yield* HtmlScene.make(HeadlessChoice, deck, {
      elements: Html,
      view: (headlessChoice, h) => headlessChoice.root(h.div),
    });
    still.fire(chooser, "pointerdown", pointer).fire(chooser, "pointerup", pointer).expectNone();
  }),
);

it.effect("presses a caller's own button once however long the key repeats", () =>
  Effect.gen(function* () {
    const cue = HtmlLocator.role("button", { name: "Cue" });
    const s = yield* HtmlScene.make(
      HeadlessButton,
      { label: "Cue" },
      {
        elements: Html,
        view: (headlessButton, h) =>
          headlessButton.root(h.button).children(downOrUp(headlessButton.pressed)),
      },
    );
    s.keydown(cue, "Enter")
      .emitted(ButtonEvent.Pressed())
      .keydown(cue, "Enter")
      .expect(cue)
      .toHaveText("down")
      .fire(cue, "keyup", { key: "Enter" })
      .emitted(ButtonEvent.Released());
  }),
);

it.effect("toggles a step on a caller's own keys and keeps one tab stop in the row", () =>
  Effect.gen(function* () {
    const props = { label: "Bass drum", steps: [true, false, false] };
    const s = yield* HtmlScene.make(HeadlessStepRow, props, {
      elements: Html,
      view: (headlessStepRow, h) =>
        headlessStepRow
          .root(h.div)
          .children(
            props.steps.map((_, index) => headlessStepRow.step(h.button.key(`${index}`), index)),
          ),
    });
    s.expectMount(StepFocus());
    const second = HtmlLocator.role("button", { name: "Step 2, off" });
    s.expect(HtmlLocator.role("button", { name: "Step 1, on" }))
      .toHaveAttributes({ "aria-pressed": "true", tabindex: "0" })
      .expect(second)
      .toHaveAttribute("tabindex", "-1")
      .click(second)
      .emitted(StepEvent.Toggled({ index: 1, on: true }))
      .expect(second)
      .toHaveAttribute("tabindex", "0");
  }),
);

it.effect("guards a caller's own kill switch until its cover is opened", () =>
  Effect.gen(function* () {
    const guard = HtmlLocator.role("button", { name: "Kill audio guard" });
    const button = HtmlLocator.role("button", { name: "Kill audio", hidden: true });
    const s = yield* HtmlScene.make(
      HeadlessKillSwitch,
      { label: "Kill audio" },
      {
        elements: Html,
        view: (headlessKillSwitch, h) =>
          headlessKillSwitch.root(h.div).children(
            headlessKillSwitch.button(h.button).children("kill"),
            headlessKillSwitch.guard(h.button).children(
              Bool.match(headlessKillSwitch.armed, {
                onTrue: () => "open",
                onFalse: () => "shut",
              }),
            ),
          ),
      },
    );
    s.expect(button)
      .toHaveAttribute("inert", "")
      .click(guard)
      .emitted(KillEvent.Armed({ armed: true }))
      .expect(guard)
      .toHaveText("open")
      .fire(button, "pointerdown", pointer)
      .emitted(KillEvent.Killed({ killed: true }))
      .fire(button, "pointerup", pointer)
      .emitted(KillEvent.Killed({ killed: false }));
  }),
);

// Where a moving part is drawn, as a word a test can wait for.
const reducedMotion = "(prefers-reduced-motion: reduce)";
const whereabouts = (at: number, from: number, to: number) =>
  Match.value(at).pipe(
    Match.when(from, () => "start"),
    Match.when(to, () => "end"),
    Match.orElse(() => "between"),
  );
const said = HtmlLocator.role("status");

it.effect(
  "a headless slider starts on its value and springs to a new one, unless motion is reduced",
  () =>
    Effect.gen(function* () {
      const props = { ...gain, value: 6 };
      const view = {
        elements: Html,
        view: (headlessSlider: { position: number; root: (element: any) => any }, h: any) =>
          headlessSlider
            .root(h.div)
            .children(h.output.children(whereabouts(headlessSlider.position, 0.6, 1))),
      };
      const s = yield* HtmlScene.make(HeadlessSlider, props, view);
      s.expectMount(Wheel());
      s.expect(said).toHaveText("start");
      // Its owner moves it: one frame on, it is on its way and not yet there.
      s.props({ ...props, value: 10 })
        .frame(16)
        .expect(said)
        .toHaveText("between");
      // With reduced motion it is simply there.
      s.mediaQuery(reducedMotion, true).frame(16).expect(said).toHaveText("end");
    }),
);

it.effect(
  "a headless selector starts on its option and springs to a new one, unless motion is reduced",
  () =>
    Effect.gen(function* () {
      const props = { ...deck, value: "C" };
      const s = yield* HtmlScene.make(HeadlessChoice, props, {
        elements: Html,
        view: (headlessChoice, h) =>
          headlessChoice
            .root(h.div)
            .children(h.output.children(whereabouts(headlessChoice.position, 2, 0))),
      });
      s.expect(said).toHaveText("start");
      s.props({ ...props, value: "A" })
        .frame(16)
        .expect(said)
        .toHaveText("between");
      s.mediaQuery(reducedMotion, true).frame(16).expect(said).toHaveText("end");
    }),
);

it.effect(
  "a headless pad flashes when struck and fades over frames, unless motion is reduced",
  () =>
    Effect.gen(function* () {
      const pad = HtmlLocator.role("button", { name: "Cue" });
      const view = {
        elements: Html,
        view: (headlessPad: { flash: number; root: (element: any) => any }, h: any) =>
          headlessPad.root(h.div).children(h.output.children(whereabouts(headlessPad.flash, 1, 0))),
      };
      const s = yield* HtmlScene.make(HeadlessPad, { label: "Cue", status: "" }, view);
      s.expectMount(Strike());
      s.keydown(pad, " ")
        .emitted(PadEvent.Struck({ velocity: 1 }))
        .expect(said)
        .toHaveText("start")
        .frame(16)
        .expect(said)
        .toHaveText("between");
      // Someone who has asked for less motion gets no flash at all.
      s.mediaQuery(reducedMotion, true).expect(said).toHaveText("end");
    }),
);

it.effect(
  "a headless kill switch's guard swings open over frames, and at once when motion is reduced",
  () =>
    Effect.gen(function* () {
      const guard = HtmlLocator.role("button", { name: "Kill audio guard" });
      const view = {
        elements: Html,
        view: (headlessKillSwitch: any, h: any) =>
          headlessKillSwitch
            .root(h.div)
            .children(
              headlessKillSwitch.button(h.button),
              headlessKillSwitch.guard(h.button),
              h.output.children(whereabouts(headlessKillSwitch.lift, 0, 1)),
            ),
      };
      const s = yield* HtmlScene.make(HeadlessKillSwitch, { label: "Kill audio" }, view);
      s.expect(said).toHaveText("start");
      s.click(guard)
        .emitted(KillEvent.Armed({ armed: true }))
        .frame(16)
        .expect(said)
        .toHaveText("between");
      s.mediaQuery(reducedMotion, true).frame(16).expect(said).toHaveText("end");
    }),
);

it.effect("a headless jog wheel coasts after a throw, and a headless step row follows focus", () =>
  Effect.gen(function* () {
    const wheel = yield* HtmlScene.make(
      HeadlessJogWheel,
      { label: "Jog", valueText: "" },
      { elements: Html, view: (headlessJogWheel, h) => headlessJogWheel.root(h.div) },
    );
    wheel.expectMount(Grab());
    // What the wheel's own logic says a quarter turn in a tenth of a second, let go, does
    // a frame later: it has been thrown, so it turns on.
    const thrown = [
      JogMessage.Grabbed(),
      JogMessage.Swept({ turns: 0.25 }),
      JogMessage.Frame({ delta: 100 }),
      JogMessage.Released(),
    ].reduce((model, message) => jogStep(model, message).model, initJog());
    const [coasted] = jogStep(thrown, JogMessage.Frame({ delta: 16 })).events;
    expect(coasted).toMatchObject({ _tag: "Turned" });
    wheel
      .mounted(Grab, { _tag: "Down", value: null })
      .emitted(JogEvent.Held({ held: true }))
      .mounted(Grab, { _tag: "Move", value: 0.25 })
      .emitted(JogEvent.Turned({ turns: 0.25 }))
      .frame(100)
      .mounted(Grab, { _tag: "Up" })
      .emitted(JogEvent.Held({ held: false }))
      .frame(16)
      .emitted(coasted!);

    const props = { label: "Bass drum", steps: [true, false, false] };
    const row = yield* HtmlScene.make(HeadlessStepRow, props, {
      elements: Html,
      view: (headlessStepRow, h) =>
        headlessStepRow
          .root(h.div)
          .children(
            props.steps.map((_, index) => headlessStepRow.step(h.button.key(`${index}`), index)),
          ),
    });
    row.expectMount(StepFocus());
    // The arrow keys moved focus to the third step, so Tab now returns there.
    row
      .mounted(StepFocus, 2)
      .expect(HtmlLocator.role("button", { name: "Step 3, off" }))
      .toHaveAttribute("tabindex", "0");
  }),
);
