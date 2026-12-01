import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { autoCloseMs, init, KillEvent, KillSwitch, Message, step, type Model } from "./kill";

const run = (model: Model, ...messages: ReadonlyArray<(typeof Message)["Type"]>) =>
  messages.reduce(
    (state, message) => {
      const next = step(state.model, message);
      return { model: next.model, events: [...state.events, ...next.events] };
    },
    { model, events: [] as ReadonlyArray<(typeof KillEvent)["Type"]> },
  );
const frames = (milliseconds: number, each = 50) =>
  Array.from({ length: Math.ceil(milliseconds / each) }, () => Message.Frame({ delta: each }));
const armed = () => run(init(), Message.CoverPressed()).model;

it("does nothing when the switch is pressed under a closed cover", () => {
  const { model, events } = run(init(), Message.SwitchDown(), Message.SwitchUp());
  expect(events).toEqual([]);
  expect(model.pressed).toBe(false);
});

it("arms on the cover alone, without firing", () => {
  const { model, events } = run(init(), Message.CoverPressed());
  expect(events).toEqual([KillEvent.Armed({ armed: true })]);
  expect(model.armed).toBe(true);
});

it("kills only while the armed switch is held", () => {
  const { events } = run(
    armed(),
    Message.SwitchDown(),
    // Key repeat arrives as more presses.
    Message.SwitchDown(),
    Message.SwitchUp(),
    Message.SwitchUp(),
  );
  expect(events).toEqual([KillEvent.Killed({ killed: true }), KillEvent.Killed({ killed: false })]);
});

it("lets go of the kill before the guard closes on a held switch", () => {
  const { model, events } = run(armed(), Message.SwitchDown(), Message.CoverPressed());
  expect(events).toEqual([
    KillEvent.Killed({ killed: true }),
    KillEvent.Killed({ killed: false }),
    KillEvent.Armed({ armed: false }),
  ]);
  expect(model.pressed).toBe(false);
});

it("closes the guard by itself once it has been left alone long enough", () => {
  const early = run(armed(), ...frames(autoCloseMs - 200));
  expect(early.events).toEqual([]);
  const late = run(early.model, ...frames(400));
  expect(late.events).toEqual([KillEvent.Armed({ armed: false })]);
  expect(late.model.armed).toBe(false);
});

it("never closes on a held switch, and starts waiting again once it is released", () => {
  const held = run(armed(), Message.SwitchDown(), ...frames(autoCloseMs * 2));
  expect(held.model.armed).toBe(true);
  const released = run(held.model, Message.SwitchUp(), ...frames(autoCloseMs - 200));
  expect(released.model.armed).toBe(true);
  expect(run(released.model, ...frames(400)).model.armed).toBe(false);
});

it("closes on Escape and when focus leaves, and ignores both when already closed", () => {
  expect(run(armed(), Message.Dismissed()).events).toEqual([KillEvent.Armed({ armed: false })]);
  expect(run(init(), Message.Dismissed()).events).toEqual([]);
});

it("swings the cover open with some weight and settles fully open", () => {
  let model = armed();
  expect(model.lift).toBe(0);
  let peak = 0;
  for (let frame = 0; frame < 60; frame++) {
    model = step(model, Message.Frame({ delta: 16 })).model;
    peak = Math.max(peak, model.lift);
  }
  expect(model.lift).toBe(1);
  expect(peak).toBeGreaterThan(1);
});

it("opens the cover at once when the user prefers reduced motion", () => {
  const { model } = run(
    init(),
    Message.Motion({ reduced: true }),
    Message.CoverPressed(),
    Message.Frame({ delta: 16 }),
  );
  expect(model.lift).toBe(1);
});

const props = { label: "Kill audio" };
const cover = HtmlLocator.role("button", { name: "Kill audio guard" });
const killSwitch = HtmlLocator.role("button", { name: "Kill audio", hidden: true });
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

it.effect("keeps the switch out of reach until the guard is open", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(KillSwitch, props);
    s.expect(cover).toHaveAttribute("aria-expanded", "false");
    s.expect(killSwitch).toHaveAttribute("inert", "");
    // A closed guard refuses the keyboard as well as the pointer.
    expect(() => s.keydown(killSwitch, " ")).toThrow();
    s.click(cover)
      .emitted(KillEvent.Armed({ armed: true }))
      .expect(cover)
      .toHaveAttribute("aria-expanded", "true")
      .expect(killSwitch)
      .toHaveAttribute("inert", false);
  }),
);

it.effect("kills while the switch is held and stops on release", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(KillSwitch, props);
    s.click(cover)
      .emitted(KillEvent.Armed({ armed: true }))
      .fire(killSwitch, "pointerdown", pointer)
      .emitted(KillEvent.Killed({ killed: true }))
      .expect(killSwitch)
      .toHaveAttribute("data-pressed", "")
      .fire(killSwitch, "pointerup", pointer)
      .emitted(KillEvent.Killed({ killed: false }))
      .keydown(killSwitch, "Escape")
      .emitted(KillEvent.Armed({ armed: false }));
  }),
);
