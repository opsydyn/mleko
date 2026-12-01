import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Story } from "@effect/ui/testing";
import { expect, it, vi } from "@effect/vitest";
import { Effect } from "effect";

import * as choice from "./choice.ts";
import * as control from "./control.ts";
import { attempt, position, present, pressing, primary, spelled, unlessZero } from "./decide.ts";
import { Fader } from "./fader.ts";
import {
  HeadlessChoice,
  HeadlessJogWheel,
  HeadlessKillSwitch,
  HeadlessPad,
  HeadlessSlider,
} from "./headless.ts";
import * as jog from "./jog.ts";
import { JogWheel } from "./jog.ts";
import { init as killInit, KillEvent, KillSwitch, Message as KillMessage } from "./kill.ts";
import { Knob } from "./knob.ts";
import * as pad from "./pad.ts";
import { Pad } from "./pad.ts";
import { Selector } from "./selector.ts";
import { Toggle } from "./toggle.ts";
import { envelope } from "./waveform.ts";

// The cases a plausible mistake would get past: where a control starts, what it listens
// for, and what it leaves alone. Each was found by breaking the code and seeing no test
// notice.

it("names its small decisions truthfully", () => {
  expect([present(true), present(false)]).toEqual(["", undefined]);
  expect([spelled(true), spelled(false)]).toEqual(["true", "false"]);
  expect([position(true), position(false)]).toEqual([1, 0]);
  expect([primary(0, "go"), primary(1, "go"), primary(2, "go")]).toEqual([
    "go",
    undefined,
    undefined,
  ]);
  expect([pressing(" ", "go"), pressing("Enter", "go"), pressing("a", "go")]).toEqual([
    "go",
    "go",
    undefined,
  ]);
  expect([unlessZero(0), unlessZero(0.5), unlessZero(-2)]).toEqual([undefined, 0.5, -2]);
});

it("attempts work that may be refused, and drops the refusal", () => {
  const done = vi.fn();
  attempt(done);
  expect(done).toHaveBeenCalledOnce();
  expect(() =>
    attempt(() => {
      throw new Error("refused");
    }),
  ).not.toThrow();
});

const gain = {
  label: "Gain",
  valueText: "",
  value: 6,
  min: -12,
  max: 12,
  rest: 0,
  taper: "Linear" as const,
};
const voices = { label: "Voice", options: ["BD", "SD", "LT"], value: "LT" };

it.effect("every slider starts where its value is, moving normally and at rest", () =>
  Effect.gen(function* () {
    const sliders = [
      yield* Story.make(Knob, gain),
      yield* Story.make(Fader, { ...gain, orientation: "Vertical", length: 200 }),
    ];
    for (const s of sliders) {
      expect(s.model).toEqual({ drag: null, position: 0.75, velocity: 0, reducedMotion: false });
      // At rest it listens for the reduced-motion setting and asks for no frames.
      expect(s.subscriptions).toHaveLength(1);
    }
  }),
);

it.effect(
  "every selector starts on its chosen option, and asks for frames only while it moves",
  () =>
    Effect.gen(function* () {
      const selectors = [
        yield* Story.make(Selector, voices),
        yield* Story.make(Toggle, { ...voices, orientation: "Horizontal" }),
      ];
      for (const s of selectors) {
        expect(s.model).toEqual({ drag: null, position: 2, velocity: 0, reducedMotion: false });
        expect(s.subscriptions).toHaveLength(1);
      }
      // Its owner chooses another option: it has somewhere to go, so it wants frames.
      const moving = yield* Story.make(Selector, voices);
      moving.props({ ...voices, value: "BD" });
      expect(moving.subscriptions).toHaveLength(2);
    }),
);

it.effect(
  "pads, jog wheels and kill switches start idle, moving normally, and ask for no frames",
  () =>
    Effect.gen(function* () {
      const padProps = { label: "Cue", status: "" };
      const idle = [
        yield* Story.make(Pad, { ...padProps, color: "#f00", lit: false }),
        yield* Story.make(JogWheel, { label: "Jog", valueText: "" }),
        yield* Story.make(KillSwitch, { label: "Kill" }),
      ];
      for (const s of idle) {
        expect(s.model.reducedMotion).toBe(false);
        expect(s.subscriptions).toHaveLength(1);
      }
    }),
);

it("headless controls report where they are, as the drawn ones draw it", () => {
  const sliderProps = { ...gain, orientation: "Vertical" as const };
  const slider = Story.parts(HeadlessSlider, {
    model: control.init(sliderProps),
    props: sliderProps,
  });
  expect([slider.position, slider.from, slider.to, slider.pressed]).toEqual([
    0.75,
    0.5,
    0.75,
    false,
  ]);
  const choiceProps = { ...voices, orientation: "Horizontal" as const };
  const chooser = Story.parts(HeadlessChoice, {
    model: { ...choice.init(choiceProps), position: 1.5 },
    props: choiceProps,
  });
  expect([chooser.index, chooser.position, chooser.pressed]).toEqual([2, 1.5, false]);
  const struck = Story.parts(HeadlessPad, {
    model: { ...pad.init(), flash: 0.4, down: { heldFor: 0, reported: false } },
    props: { label: "Cue", status: "" },
  });
  expect([struck.flash, struck.pressed]).toEqual([0.4, true]);
  const wheel = Story.parts(HeadlessJogWheel, {
    model: { ...jog.init(), angle: 0.3, drag: { swept: 0 } },
    props: { label: "Jog", valueText: "" },
  });
  expect([wheel.angle, wheel.pressed]).toEqual([0.3, true]);
  const killSwitch = Story.parts(HeadlessKillSwitch, {
    model: { ...killInit(), armed: true, lift: 0.5 },
    props: { label: "Kill", latching: true, killed: true },
  });
  expect([killSwitch.lift, killSwitch.armed, killSwitch.pressed]).toEqual([0.5, true, true]);
});

it.effect("a kill switch asks for frames while its guard is open, and stops once it has shut", () =>
  Effect.gen(function* () {
    const s = yield* Story.make(KillSwitch, { label: "Kill" });
    s.send(KillMessage.CoverPressed()).emitted(KillEvent.Armed({ armed: true }));
    expect(s.subscriptions).toHaveLength(2);
    for (let frame = 0; frame < 10; frame++) s.send(KillMessage.Frame({ delta: 16 }));
    s.send(KillMessage.CoverPressed()).emitted(KillEvent.Armed({ armed: false }));
    // Still swinging shut.
    expect(s.subscriptions).toHaveLength(2);
    for (let frame = 0; frame < 120; frame++) s.send(KillMessage.Frame({ delta: 16 }));
    expect(s.subscriptions).toHaveLength(1);
  }),
);

it.effect(
  "a kill switch's guard closes when focus leaves the control, and not when it moves inside",
  () =>
    Effect.gen(function* () {
      const guard = HtmlLocator.role("button", { name: "Kill guard" });
      const s = yield* HtmlScene.make(KillSwitch, { label: "Kill" });
      s.click(guard)
        .emitted(KillEvent.Armed({ armed: true }))
        .fire(guard, "focusout", { within: true })
        .expectIgnored()
        .fire(guard, "focusout", { within: false })
        .emitted(KillEvent.Armed({ armed: false }));
    }),
);

it("leaves a slider exactly as it was when told of a move or a frame it has no use for", () => {
  const props = { ...gain };
  const resting = { ...control.init(props), velocity: 0.3 };
  // A move with nothing pressed.
  expect(control.step(resting, props, control.Message.Moved({ at: 40, fine: false }), 200)).toEqual(
    {
      model: resting,
    },
  );
  // A frame while it is in the hand.
  const held = control.step(resting, props, control.Message.Pressed({ at: 0 }), 200).model;
  expect(control.step(held, props, control.Message.Frame({ delta: 16 }), 200)).toEqual({
    model: held,
  });
  // Letting go keeps it where the hand left it.
  expect(control.step(held, props, control.Message.Released(), 200).model).toEqual({
    ...held,
    drag: null,
  });
});

it("leaves a selector exactly as it was when told of a move or release with nothing pressed", () => {
  const moving = { ...choice.init(voices), position: 1.4, velocity: 2 };
  expect(choice.step(moving, voices, choice.Message.Moved({ at: 99 }), 28)).toEqual({
    model: moving,
  });
  expect(choice.step(moving, voices, choice.Message.Released({ cycles: true }), 28)).toEqual({
    model: moving,
  });
  // A request for the option already chosen changes nothing and asks for nothing.
  expect(choice.step(moving, voices, choice.Message.Jumped({ index: 2 }), 28)).toEqual({
    model: moving,
  });
  // Turning reduced motion on is remembered, and moves nothing by itself.
  expect(choice.step(moving, voices, choice.Message.Motion({ reduced: true }), 28)).toEqual({
    model: { ...moving, reducedMotion: true },
  });
  // With it on, the next frame puts the control on its option at once.
  const reduced = { ...moving, reducedMotion: true };
  expect(choice.step(reduced, voices, choice.Message.Frame({ delta: 16 }), 28).model).toEqual({
    ...reduced,
    position: 2,
    velocity: 0,
  });
});

it("a selector clicks only for a position it moves to, and only with feedback on", () => {
  const stepped = choice.step(choice.init(voices), voices, choice.Message.Stepped({ by: -1 }), 28);
  expect(choice.ticks(stepped, { ...voices, feedback: true })).toHaveLength(1);
  expect(choice.ticks(stepped, voices)).toHaveLength(0);
  const stayed = choice.step(choice.init(voices), voices, choice.Message.Stepped({ by: 1 }), 28);
  expect(choice.ticks(stayed, { ...voices, feedback: true })).toHaveLength(0);
});

it("a jog wheel keeps its momentum when motion is not reduced, and loses it when it is", () => {
  const coasting = { ...jog.init(), velocity: 2 };
  expect(jog.step(coasting, jog.Message.Motion({ reduced: false })).model.velocity).toBe(2);
  expect(jog.step(coasting, jog.Message.Motion({ reduced: true })).model.velocity).toBe(0);
  // In the hand, its speed is the hand's whatever the setting.
  const held = { ...coasting, drag: { swept: 0 } };
  expect(jog.step(held, jog.Message.Motion({ reduced: true })).model.velocity).toBe(2);
});

it("a pad let go when it was never down keeps its afterglow, and a hold is reported once", () => {
  const glowing = { ...pad.init(), flash: 0.6 };
  expect(pad.step(glowing, pad.Message.Lifted())).toEqual({ model: glowing, events: [] });
  const down = pad.step(pad.init(), pad.Message.Struck({ velocity: 1 })).model;
  const held = pad.step(down, pad.Message.Frame({ delta: pad.holdMs }));
  expect(held.events).toEqual([pad.PadEvent.Held()]);
  expect(pad.step(held.model, pad.Message.Frame({ delta: pad.holdMs })).events).toEqual([]);
});

it("draws a column of unusable samples as silence", () => {
  expect(envelope([Number.NaN, Number.NaN, 0.5, -0.5], 2)).toEqual({
    low: [0, -0.5],
    high: [0, 0.5],
  });
});
