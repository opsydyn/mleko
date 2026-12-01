import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Story } from "@effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { Tick } from "./feedback.ts";
import {
  half,
  init,
  Jack,
  JackEvent,
  Message,
  step,
  target,
  type Model,
  type Socket,
} from "./jack.ts";

const empty: Socket = { connected: false, pending: false };
const waiting: Socket = { connected: false, pending: true };
const connected: Socket = { connected: true, pending: false };
const frames = (model: Model, socket: Socket, count: number, delta = 16) =>
  Array.from({ length: count }, () => Message.Frame({ delta })).reduce(
    (state, frame) => {
      const next = step(state.model, frame, socket);
      return { model: next.model, seated: state.seated + Number(next.seated === true) };
    },
    { model, seated: 0 },
  );

it("asks to be plugged in when pressed, and to be pulled out when it is in", () => {
  expect(step(init(empty), Message.Pressed(), empty).events).toEqual([
    JackEvent.Plugged({ plugged: true }),
  ]);
  expect(step(init(connected), Message.Pressed(), connected).events).toEqual([
    JackEvent.Plugged({ plugged: false }),
  ]);
});

it("takes a press while it is waiting as a change of mind", () => {
  expect(step(init(waiting), Message.Pressed(), waiting).events).toEqual([
    JackEvent.Plugged({ plugged: false }),
  ]);
});

it("starts wherever the connection already is, so a page that loads connected does not animate", () => {
  expect(init(connected).seat).toBe(1);
  expect(init(waiting).seat).toBe(half);
  expect(init(empty).seat).toBe(0);
  expect([target(empty), target(waiting), target(connected)]).toEqual([0, half, 1]);
});

it("goes halfway in while it waits to be let in, and home once it is connected", () => {
  const offered = frames(init(empty), waiting, 120);
  expect(offered.model.seat).toBe(half);
  // Waiting at the mouth of the socket is not seated, and makes no click.
  expect(offered.seated).toBe(0);
  const home = frames(offered.model, connected, 120);
  expect(home.model.seat).toBe(1);
  expect(home.model.velocity).toBe(0);
  // It clicks home once, however many frames follow.
  expect(home.seated).toBe(1);
});

it("travels with some weight, and springs back out when it is refused", () => {
  const first = step(init(empty), Message.Frame({ delta: 16 }), connected).model;
  expect(first.seat).toBeGreaterThan(0);
  expect(first.seat).toBeLessThan(1);
  const refused = frames(frames(init(empty), waiting, 120).model, empty, 120);
  expect(refused.model.seat).toBe(0);
  expect(refused.seated).toBe(0);
});

it("moves at once for someone who has asked for less motion, and still clicks home", () => {
  const reduced = step(init(empty), Message.Motion({ reduced: true }), empty).model;
  const next = step(reduced, Message.Frame({ delta: 16 }), connected);
  expect(next.model.seat).toBe(1);
  expect(next.seated).toBe(true);
});

it.prop(
  "left alone, a plug always comes to rest exactly where its connection says",
  {
    messages: Schema.Array(
      Schema.Union([
        Schema.Struct({ _tag: Schema.Literal("Pressed") }),
        Schema.Struct({
          _tag: Schema.Literal("Frame"),
          delta: Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 400 })),
        }),
        Schema.Struct({ _tag: Schema.Literal("Motion"), reduced: Schema.Boolean }),
      ]),
    ).check(Schema.isMaxLength(30)),
    connected: Schema.Boolean,
    pending: Schema.Boolean,
  },
  ({ messages, connected, pending }) => {
    const socket = { connected, pending };
    const played = messages.reduce(
      (model, message) => step(model, message, socket).model,
      init(empty),
    );
    const settled = frames(played, socket, 200).model;
    expect(settled.seat).toBe(target(socket));
    expect(settled.velocity).toBe(0);
  },
);

const props = { label: "Line in", connected: false };
const jack = HtmlLocator.role("switch", { name: "Line in" });

it.effect("is a switch that says whether it is connected, to what, and whether it is waiting", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Jack, props);
    s.expect(jack)
      .toHaveAttributes({ "aria-checked": "false", "aria-busy": false, type: "button" })
      .click(jack)
      .emitted(JackEvent.Plugged({ plugged: true }))
      // Its owner is asking the browser, and has not been answered yet.
      .props({ ...props, pending: true })
      .expect(jack)
      .toHaveAttributes({ "aria-checked": "false", "aria-busy": "true" })
      .props({ ...props, connected: true, device: "Scarlett 2i2" })
      .expect(HtmlLocator.role("switch", { name: "Line in, Scarlett 2i2" }))
      .toHaveAttributes({ "aria-checked": "true", "aria-busy": false, "data-connected": "" });
  }),
);

it.effect("is worked from the keyboard, and shows when signal is arriving", () =>
  Effect.gen(function* () {
    const live = { ...props, connected: true, signal: 0.4 };
    const s = yield* HtmlScene.make(Jack, live);
    s.keydown(jack, "Enter")
      .emitted(JackEvent.Plugged({ plugged: false }))
      .keydown(jack, " ")
      .emitted(JackEvent.Plugged({ plugged: false }))
      .keydown(jack, "a")
      .expectIgnored()
      .expect(jack)
      .toHaveAttribute("data-signal", "")
      // Silence, or nothing connected, shows no signal.
      .props({ ...live, signal: 0 })
      .expect(jack)
      .toHaveAttribute("data-signal", false)
      .props({ ...props, signal: 0.9 })
      .expect(jack)
      .toHaveAttribute("data-signal", false);
  }),
);

it.effect(
  "clicks as the plug seats, with feedback on, and asks for frames only while it moves",
  () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Jack, { ...props, feedback: true });
      expect(s.subscriptions).toHaveLength(1);
      s.props({ ...props, feedback: true, connected: true });
      expect(s.subscriptions).toHaveLength(2);
      for (let frame = 0; frame < 120 && s.pending.length === 0; frame++) {
        s.send(Message.Frame({ delta: 16 }));
      }
      s.expectExact(Tick).resolve(Tick, undefined);
      expect(s.model.seat).toBe(1);
      expect(s.subscriptions).toHaveLength(1);
    }),
);
