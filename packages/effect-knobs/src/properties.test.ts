import { UiSchema } from "@effect/ui";
import { expect, it } from "@effect/vitest";
import { Boolean as Bool, Schema } from "effect";

import * as button from "./button.ts";
import * as choice from "./choice.ts";
import * as control from "./control.ts";
import * as jog from "./jog.ts";
import * as kill from "./kill.ts";
import { toPosition, toValue } from "./motion.ts";
import * as pad from "./pad.ts";

// What must hold for a control whatever is done to it, and in whatever order. Each
// property is given sequences of the control's own messages, generated from schemas,
// and checks a rule that no sequence may break.

const between = (minimum: number, maximum: number) =>
  Schema.Finite.check(Schema.isBetween({ minimum, maximum }));
// A frame's length as a browser reports it: usually short, sometimes very long.
const Delta = between(0, 400);
const unit = between(0, 1);
const many = <S extends Schema.Schema<any>>(message: S) =>
  Schema.Array(message).check(Schema.isMaxLength(40));

// --- Knob, fader and crossfader -------------------------------------------------

const ControlMessage = UiSchema.TaggedEnum({
  Pressed: { at: between(-300, 300) },
  Moved: { at: between(-300, 300), fine: Schema.Boolean },
  Released: {},
  Reset: {},
  Nudged: { travel: between(-0.2, 0.2) },
  Jumped: { position: unit },
  Frame: { delta: Delta },
  Motion: { reduced: Schema.Boolean },
});
const gain = {
  label: "Gain",
  valueText: "",
  value: 0,
  min: -12,
  max: 12,
  rest: 0,
  taper: "Linear" as const,
};
// Plays messages to a control whose owner accepts every value it asks for.
const playControl = (messages: ReadonlyArray<control.Message>) =>
  messages.reduce(
    (state, message) => {
      const next = control.step(state.model, state.props, message, 200);
      const value = next.request ?? state.props.value;
      return {
        model: next.model,
        props: { ...state.props, value },
        requests: [...state.requests, ...control.changes(next).map((event) => event.value)],
        unchanged: state.unchanged && next.request !== state.props.value,
      };
    },
    {
      model: control.init(gain),
      props: gain,
      requests: [] as ReadonlyArray<number>,
      unchanged: true,
    },
  );

it.prop(
  "a slider never asks for a value outside its range, or for the one it has",
  { messages: many(ControlMessage) },
  ({ messages }) => {
    const played = playControl(messages);
    expect(played.requests.every((value) => value >= gain.min && value <= gain.max)).toBe(true);
    expect(played.unchanged).toBe(true);
  },
);

it.prop(
  "a slider left alone comes to rest exactly on its value, with nothing in the hand",
  { messages: many(ControlMessage) },
  ({ messages }) => {
    const played = playControl([...messages, control.Message.Released()]);
    const settled = Array.from({ length: 200 }, () => control.Message.Frame({ delta: 16 })).reduce(
      (model, frame) => control.step(model, played.props, frame, 200).model,
      played.model,
    );
    expect(settled.drag).toBeNull();
    expect(settled.position).toBe(toPosition(played.props, played.props.value));
    expect(settled.velocity).toBe(0);
  },
);

it.prop(
  "a drag moves the value by its distance over the gearing, whatever the taper",
  { from: unit, distance: between(-150, 150), log: Schema.Boolean },
  ({ from, distance, log }) => {
    const range = Bool.match(log, {
      onTrue: () => ({ ...gain, min: 20, max: 20000, rest: 20, taper: "Log" as const }),
      onFalse: () => ({ ...gain, rest: gain.min }),
    });
    const props = { ...range, value: toValue(range, from) };
    const pressed = control.step(
      control.init(props),
      props,
      control.Message.Pressed({ at: 0 }),
      200,
    );
    // A fine drag is geared down, and never catches on the detent.
    const moved = control.step(
      pressed.model,
      props,
      control.Message.Moved({ at: distance, fine: true }),
      200,
    );
    const expected = Math.min(
      1,
      Math.max(0, toPosition(props, props.value) + distance / 200 / control.fineRatio),
    );
    expect(moved.model.position).toBeCloseTo(expected, 9);
  },
);

// --- Selector and toggle --------------------------------------------------------

const ChoiceMessage = UiSchema.TaggedEnum({
  Pressed: { at: between(-200, 200) },
  Moved: { at: between(-200, 200) },
  Released: { cycles: Schema.Boolean },
  Stepped: { by: Schema.Int.check(Schema.isBetween({ minimum: -4, maximum: 4 })) },
  Jumped: { index: Schema.Int.check(Schema.isBetween({ minimum: -3, maximum: 9 })) },
  Frame: { delta: Delta },
  Motion: { reduced: Schema.Boolean },
});
const options = ["A", "B", "C", "D"];

it.prop(
  "a selector only ever asks for one of its options, and never the one chosen",
  { messages: many(ChoiceMessage) },
  ({ messages }) => {
    messages.reduce(
      (state, message) => {
        const next = choice.step(state.model, state.props, message, 28);
        const [selected] = choice.selections(next, state.props);
        expect(next.select === undefined || options[next.select] !== undefined).toBe(true);
        expect(selected?.value).not.toBe(state.props.value);
        return {
          model: next.model,
          props: { ...state.props, value: selected?.value ?? state.props.value },
        };
      },
      {
        model: choice.init({ label: "Deck", options, value: "A" }),
        props: { label: "Deck", options, value: "A" },
      },
    );
  },
);

// --- Jog wheel -------------------------------------------------------------------

const JogMessage = UiSchema.TaggedEnum({
  Grabbed: {},
  Swept: { turns: between(-0.5, 0.5) },
  Released: {},
  Nudged: { turns: between(-0.2, 0.2) },
  Frame: { delta: Delta },
  Motion: { reduced: Schema.Boolean },
});
const playJog = (messages: ReadonlyArray<jog.Message>) =>
  messages.reduce(
    (state, message) => {
      const next = jog.step(state.model, message);
      return { model: next.model, events: [...state.events, ...next.events] };
    },
    { model: jog.init(), events: [] as ReadonlyArray<(typeof jog.JogEvent)["Type"]> },
  );

it.prop(
  "a jog wheel's angle stays within one turn and its speed within what a hand can throw",
  { messages: many(JogMessage) },
  ({ messages }) => {
    messages.reduce((model, message) => {
      const next = jog.step(model, message).model;
      expect(next.angle).toBeGreaterThanOrEqual(0);
      expect(next.angle).toBeLessThan(1);
      expect(Math.abs(next.velocity)).toBeLessThanOrEqual(jog.topSpeed);
      return next;
    }, jog.init());
  },
);

it.prop(
  "a jog wheel reports every turn it makes: its angle is the sum of what it said",
  { messages: many(JogMessage) },
  ({ messages }) => {
    const { model, events } = playJog(messages);
    const reported = events.reduce(
      (total, event) =>
        jog.JogEvent.match(event, { Turned: ({ turns }) => total + turns, Held: () => total }),
      0,
    );
    const wrapped = reported - Math.floor(reported);
    // Compared round the circle, so 0.9999 and 0 are neighbours.
    const apart = Math.abs(model.angle - wrapped);
    expect(Math.min(apart, 1 - apart)).toBeLessThan(1e-6);
  },
);

it.prop("a jog wheel left alone always stops", { messages: many(JogMessage) }, ({ messages }) => {
  const played = playJog([...messages, jog.Message.Released()]);
  const stopped = Array.from({ length: 400 }, () => jog.Message.Frame({ delta: 16 })).reduce(
    (model, frame) => jog.step(model, frame).model,
    played.model,
  );
  expect(stopped.velocity).toBe(0);
  expect(stopped.drag).toBeNull();
});

// --- Pad, push button and kill switch: what is pressed is always let go ----------

// Whether a list of on-and-off reports strictly alternates, starting with on.
const alternates = (reports: ReadonlyArray<boolean>) =>
  reports.every((on, index) => on === (index % 2 === 0));

const PadMessage = UiSchema.TaggedEnum({
  Struck: { velocity: unit },
  Lifted: {},
  Frame: { delta: Delta },
  Motion: { reduced: Schema.Boolean },
});

it.prop(
  "a pad reports a strike and its release in turn, and a hold at most once between them",
  { messages: many(PadMessage) },
  ({ messages }) => {
    const events = messages.reduce(
      (state, message) => {
        const next = pad.step(state.model, message);
        expect(next.model.flash).toBeGreaterThanOrEqual(0);
        expect(next.model.flash).toBeLessThanOrEqual(1);
        return { model: next.model, events: [...state.events, ...next.events] };
      },
      { model: pad.init(), events: [] as ReadonlyArray<(typeof pad.PadEvent)["Type"]> },
    ).events;
    const presses = events
      .filter((event) => event._tag !== "Held")
      .map((event) => event._tag === "Struck");
    expect(alternates(presses)).toBe(true);
    // Between one strike and the next there is never a second hold.
    const holds = events.reduce(
      (state, event) =>
        pad.PadEvent.match(event, {
          Struck: () => ({ ...state, held: 0 }),
          Held: () => ({ held: state.held + 1, most: Math.max(state.most, state.held + 1) }),
          Released: () => state,
        }),
      { held: 0, most: 0 },
    );
    expect(holds.most).toBeLessThanOrEqual(1);
  },
);

it.prop(
  "a push button reports a press and its release in turn, however its keys repeat",
  { messages: many(button.Message) },
  ({ messages }) => {
    const events = messages.reduce(
      (state, message) => {
        const next = button.step(state.down, message);
        return { down: next.down, events: [...state.events, ...next.events] };
      },
      { down: false, events: [] as ReadonlyArray<(typeof button.ButtonEvent)["Type"]> },
    ).events;
    expect(alternates(events.map((event) => event._tag === "Pressed"))).toBe(true);
  },
);

const KillMessage = UiSchema.TaggedEnum({
  CoverPressed: {},
  SwitchDown: {},
  SwitchUp: {},
  Dismissed: {},
  Frame: { delta: Delta },
  Motion: { reduced: Schema.Boolean },
});
const latchOf = (latching: boolean, killed: boolean) =>
  Bool.match(latching, { onTrue: () => ({ killed }), onFalse: () => undefined });
const playKill = (messages: ReadonlyArray<kill.Message>, latching: boolean) =>
  messages.reduce(
    (state, message) => {
      const next = kill.step(state.model, message, latchOf(latching, state.killed));
      const killed = next.events.reduce(
        (was, event) =>
          kill.KillEvent.match(event, { Killed: ({ killed }) => killed, Armed: () => was }),
        state.killed,
      );
      return { model: next.model, killed, events: [...state.events, ...next.events] };
    },
    {
      model: kill.init(),
      killed: false,
      events: [] as ReadonlyArray<(typeof kill.KillEvent)["Type"]>,
    },
  );

it.prop(
  "a kill switch never kills under a closed guard, and never leaves a kill behind one",
  { messages: many(KillMessage), latching: Schema.Boolean },
  ({ messages, latching }) => {
    messages.reduce(
      (before, _, index) => {
        const after = playKill(messages.slice(0, index + 1), latching);
        const fresh = after.events.slice(before.events.length);
        const killedNow = fresh.some((event) => event._tag === "Killed" && event.killed);
        // A kill starts only from an open guard.
        expect(!killedNow || before.model.armed).toBe(true);
        // Whenever the guard is shut, nothing is being killed.
        expect(after.model.armed || !after.killed).toBe(true);
        return after;
      },
      playKill([], latching),
    );
  },
);

it.prop(
  "a kill switch reports arming and killing each in turn: on, then off",
  { messages: many(KillMessage), latching: Schema.Boolean },
  ({ messages, latching }) => {
    const { events } = playKill(messages, latching);
    const armed = events.flatMap((event) =>
      kill.KillEvent.match(event, { Armed: ({ armed }) => [armed], Killed: () => [] }),
    );
    const killed = events.flatMap((event) =>
      kill.KillEvent.match(event, { Killed: ({ killed }) => [killed], Armed: () => [] }),
    );
    expect(alternates(armed)).toBe(true);
    expect(alternates(killed)).toBe(true);
  },
);

it.prop(
  "an open guard left alone always closes, unless a latch is thrown under it",
  { messages: many(KillMessage) },
  ({ messages }) => {
    const played = playKill([...messages, kill.Message.SwitchUp()], false);
    const waited = Array.from({ length: 100 }, () => kill.Message.Frame({ delta: 100 })).reduce(
      (model, frame) => kill.step(model, frame).model,
      played.model,
    );
    expect(waited.armed).toBe(false);
    expect(waited.pressed).toBe(false);
  },
);
