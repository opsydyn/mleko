import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import {
  holdMs,
  init,
  Message,
  Pad,
  PadEvent,
  step,
  Strike,
  velocityOf,
  type Model,
} from "./pad.ts";

const run = (model: Model, ...messages: ReadonlyArray<(typeof Message)["Type"]>) =>
  messages.reduce(
    (state, message) => {
      const next = step(state.model, message);
      return { model: next.model, events: [...state.events, ...next.events] };
    },
    { model, events: [] as ReadonlyArray<(typeof PadEvent)["Type"]> },
  );
const frames = (count: number, delta = 16) =>
  Array.from({ length: count }, () => Message.Frame({ delta }));

it("reports a strike with its velocity and flashes as hard as it was hit", () => {
  const { model, events } = run(init(), Message.Struck({ velocity: 0.6 }));
  expect(events).toEqual([PadEvent.Struck({ velocity: 0.6 })]);
  expect(model.flash).toBe(0.6);
});

it("reports a hold once, only after the press has lasted long enough", () => {
  const early = run(init(), Message.Struck({ velocity: 1 }), ...frames(10));
  expect(early.events).toEqual([PadEvent.Struck({ velocity: 1 })]);
  const late = run(early.model, ...frames(Math.ceil(holdMs / 16)));
  expect(late.events).toEqual([PadEvent.Held()]);
  expect(run(late.model, ...frames(60)).events).toEqual([]);
});

it("counts real time toward a hold, however slowly frames arrive", () => {
  const { events } = run(init(), Message.Struck({ velocity: 1 }), ...frames(2, 250));
  expect(events).toEqual([PadEvent.Struck({ velocity: 1 }), PadEvent.Held()]);
});

it("does not report a hold for a press released in time", () => {
  const { events } = run(
    init(),
    Message.Struck({ velocity: 1 }),
    ...frames(5),
    Message.Lifted(),
    ...frames(60),
  );
  expect(events).toEqual([PadEvent.Struck({ velocity: 1 }), PadEvent.Released()]);
});

it("ignores a lift with no press and a second strike while down", () => {
  expect(run(init(), Message.Lifted()).events).toEqual([]);
  const { events } = run(
    init(),
    Message.Struck({ velocity: 1 }),
    Message.Struck({ velocity: 0.2 }),
  );
  expect(events).toEqual([PadEvent.Struck({ velocity: 1 })]);
});

it("lets the flash die away after the pad is released", () => {
  const { model } = run(init(), Message.Struck({ velocity: 1 }), Message.Lifted(), ...frames(120));
  expect(model.flash).toBe(0);
  const partway = run(init(), Message.Struck({ velocity: 1 }), Message.Lifted(), ...frames(3));
  expect(partway.model.flash).toBeGreaterThan(0);
  expect(partway.model.flash).toBeLessThan(1);
});

it("does not flash when the user prefers reduced motion", () => {
  const { model, events } = run(
    init(),
    Message.Motion({ reduced: true }),
    Message.Struck({ velocity: 1 }),
  );
  expect(model.flash).toBe(0);
  expect(events).toEqual([PadEvent.Struck({ velocity: 1 })]);
});

it("reads velocity from pressure when the device has it, else from where the pad was hit", () => {
  const box = { halfWidth: 40, halfHeight: 40 };
  const mouse = { pointerType: "mouse", pressure: 0.5 };
  // A mouse reports a constant 0.5, which says nothing about force.
  expect(velocityOf({ ...mouse, ...box, dx: 0, dy: 0 })).toBe(1);
  const corner = velocityOf({ ...mouse, ...box, dx: 40, dy: 40 });
  const halfway = velocityOf({ ...mouse, ...box, dx: 20, dy: 0 });
  expect(corner).toBeGreaterThan(0.2);
  expect(corner).toBeLessThan(halfway);
  expect(halfway).toBeLessThan(1);
  expect(velocityOf({ pointerType: "pen", pressure: 0.3, ...box, dx: 40, dy: 40 })).toBe(0.3);
  // A touchscreen without force sensing reports zero.
  expect(velocityOf({ pointerType: "touch", pressure: 0, ...box, dx: 0, dy: 0 })).toBe(1);
});

const pad = HtmlLocator.role("button");
const props = { label: "Cue 1", status: "set", color: "#3aa0ff", lit: true };

it.effect("names itself with its status and shows whether it is lit", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Pad, props);
    s.expectMount(Strike()).expect(pad).toHaveAttributes({
      "aria-label": "Cue 1, set",
      "data-lit": "",
      tabindex: "0",
    });
    const dark = yield* HtmlScene.make(Pad, { ...props, status: "", lit: false });
    dark.expectMount(Strike()).expect(pad).toHaveAttributes({
      "aria-label": "Cue 1",
      "data-lit": false,
    });
  }),
);

it.effect("emits a strike, then a hold once frames have carried it past the threshold", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Pad, props);
    s.expectMount(Strike())
      .mounted(Strike, { _tag: "Down", value: 0.7 })
      .emitted(PadEvent.Struck({ velocity: 0.7 }))
      .expect(pad)
      .toHaveAttribute("data-pressed", "");
    // Eight 50 ms frames leave the press just short of the threshold.
    for (let elapsed = 50; elapsed < holdMs; elapsed += 50) s.frame(50);
    s.frame(50)
      .emitted(PadEvent.Held())
      .mounted(Strike, { _tag: "Up" })
      .emitted(PadEvent.Released())
      .expect(pad)
      .toHaveAttribute("data-pressed", false);
  }),
);

it.effect("plays from the keyboard and ignores key repeat", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Pad, props);
    s.expectMount(Strike())
      .keydown(pad, " ")
      .emitted(PadEvent.Struck({ velocity: 1 }))
      .expectDefaultPrevented()
      .keydown(pad, " ", { repeat: true })
      .fire(pad, "keyup", { key: " " })
      .emitted(PadEvent.Released());
  }),
);
