import { Html } from "@effect/ui/html";
import { Schema } from "effect";

import * as button from "./button.ts";
import * as choice from "./choice.ts";
import * as control from "./control.ts";
import { ticked } from "./feedback.ts";
import * as jog from "./jog.ts";
import * as kill from "./kill.ts";
import * as pad from "./pad.ts";
import * as steps from "./steps.ts";

// The controls without their skins. Each keeps its behaviour: the model, the motion,
// the pointer and keyboard handling, the ARIA. The caller draws it: `root` goes on an
// element of theirs, and the numbers beside it say where to draw the moving parts.

// Pixels of drag for the whole travel when the caller does not say.
const defaultTravel = 200;

/**
 * A knob, fader or crossfader with no skin. `position`, `from` and `to` run from 0 to 1
 * along the travel: where the control is, and the ends of the stretch that is lit.
 */
export const HeadlessSlider = Html.component({
  name: "HeadlessSlider",
  props: Schema.Struct({
    ...control.rangeFields,
    // Which way a drag moves it: up and down for a knob or channel fader, across for a
    // crossfader.
    orientation: Schema.Literals(["Vertical", "Horizontal"]),
    // Pixels of drag for the whole travel. A drawn fader gives the length of its track.
    travel: Schema.optionalKey(Schema.Number),
  }),
  message: control.Message,
  events: control.ControlEvent,
  model: control.Model,
}).make({
  init: ({ props }) => control.init(props),
  update: ($, message) => {
    const next = control.step($.model, $.props, message, $.props.travel ?? defaultTravel);
    const set = $.set(next.model);
    const told =
      next.request === undefined
        ? set
        : set.emit(control.ControlEvent.Changed({ value: next.request }));
    return next.landed && $.props.feedback ? told.run(ticked()) : told;
  },
  subscriptions: ({ model, props }) => control.subscriptions(model, props),
  parts: (p, model) => {
    const { turn, from, to } = control.lit(model, p.props);
    return {
      position: turn,
      from,
      to,
      pressed: model.drag !== null,
      root: p.part("div", (element) =>
        control.sliderOn(element, p.props, model, p.props.orientation),
      ),
    };
  },
});

/** A jog wheel with no skin. `angle` is in turns, and keeps counting past one. */
export const HeadlessJogWheel = Html.component({
  name: "HeadlessJogWheel",
  props: Schema.Struct({ label: Schema.String, valueText: Schema.String }),
  message: jog.Message,
  events: jog.JogEvent,
  model: jog.Model,
}).make({
  init: () => jog.init(),
  update: ($, message) => {
    const next = jog.step($.model, message);
    const set = $.set(next.model);
    const [first, ...rest] = next.events;
    return first === undefined ? set : set.emit(first, ...rest);
  },
  subscriptions: ({ model }) => jog.subscriptions(model),
  parts: (p, model) => ({
    angle: model.angle,
    pressed: model.drag !== null,
    root: p.part("div", (element) => jog.jogOn(element, p.props, model)),
  }),
});

/**
 * A pad with no skin. `flash` is how hard it was last struck, from 0 to 1, dying away
 * after the strike.
 */
export const HeadlessPad = Html.component({
  name: "HeadlessPad",
  props: Schema.Struct({ label: Schema.String, status: Schema.String }),
  message: pad.Message,
  events: pad.PadEvent,
  model: pad.Model,
}).make({
  init: () => pad.init(),
  update: ($, message) => {
    const next = pad.step($.model, message);
    return $.set(next.model).emit(...next.events);
  },
  subscriptions: ({ model }) => pad.subscriptions(model),
  parts: (p, model) => ({
    flash: model.flash,
    pressed: model.down !== null,
    root: p.part("div", (element) => pad.padOn(element, p.props, model)),
  }),
});

// Pixels of drag from one position to the next when the caller does not say.
const defaultPitch = 28;

/**
 * A rotary selector or a toggle switch with no skin: one of a few named positions.
 * `index` is the chosen one, and `position` is where to draw the control, in positions:
 * it springs from one to the next. `option` makes an element of yours choose its
 * position when pressed.
 */
export const HeadlessChoice = Html.component({
  name: "HeadlessChoice",
  props: Schema.Struct({
    ...choice.choiceFields,
    orientation: Schema.Literals(["Vertical", "Horizontal"]),
    // Whether a tap throws it to the next position, as a toggle does and a selector does not.
    cycles: Schema.optionalKey(Schema.Boolean),
    // Pixels of drag from one position to the next.
    pitch: Schema.optionalKey(Schema.Number),
  }),
  message: choice.Message,
  events: choice.ChoiceEvent,
  model: choice.Model,
}).make({
  init: ({ props }) => choice.init(props),
  update: ($, message) => {
    const next = choice.step($.model, $.props, message, $.props.pitch ?? defaultPitch);
    const set = $.set(next.model);
    if (next.select === undefined) return set;
    const told = set.emit(
      choice.ChoiceEvent.Selected({
        value: $.props.options[next.select] ?? "",
        index: next.select,
      }),
    );
    return $.props.feedback ? told.run(ticked()) : told;
  },
  subscriptions: ({ model, props }) => choice.subscriptions(model, props),
  parts: (p, model) => ({
    index: choice.indexOf(p.props),
    position: control.round(model.position),
    pressed: model.drag !== null,
    root: p.part("div", (element) =>
      choice.chooserOn(element, p.props, model, p.props.orientation, p.props.cycles === true),
    ),
    // Taken on the press itself: the control round it would otherwise claim it as a drag.
    option: p.part("div", (element, index: number) =>
      element.on("pointerdown", choice.Message.Jumped({ index })),
    ),
  }),
});

/** A push button with no skin. `root` goes on a `button` of yours. */
export const HeadlessButton = Html.component({
  name: "HeadlessButton",
  props: Schema.Struct({ label: Schema.String }),
  message: button.Message,
  events: button.ButtonEvent,
  model: Schema.Boolean,
}).make({
  init: () => false,
  update: ($, message) => {
    const next = button.step($.model, message);
    return $.set(next.down).emit(...next.events);
  },
  parts: (p, down) => ({
    pressed: down,
    root: p.part("button", (element) => button.buttonOn(element, p.props.label, down)),
  }),
});

/**
 * A row of step keys with no skin. `root` goes round the keys and gives them the arrow
 * keys; `step` goes on a `button` of yours for each step, with its index.
 */
export const HeadlessStepRow = Html.component({
  name: "HeadlessStepRow",
  props: Schema.Struct({ label: Schema.String, steps: Schema.Array(Schema.Boolean) }),
  message: steps.Message,
  events: steps.StepEvent,
  model: steps.Model,
}).make({
  init: () => ({ cursor: 0 }),
  update: {
    Pressed: ($, { index }) =>
      $.set({ cursor: index }).emit(
        steps.StepEvent.Toggled({ index, on: $.props.steps[index] !== true }),
      ),
    Focused: ($, { index }) => $.set({ cursor: index }),
  },
  parts: (p, model) => ({
    root: p.part("div", (element) => steps.rowOn(element, p.props.label)),
    step: p.part("button", (element, index: number) =>
      steps.stepOn(element, index, p.props.steps, model.cursor),
    ),
  }),
});

/**
 * A guarded kill switch with no skin. `root` holds the other two; `guard` and `button`
 * each go on a `button` of yours. `lift` is how far the guard has swung open, from 0 to
 * 1 with a little overshoot; `armed` says it is open, and `pressed` that the switch is down.
 */
export const HeadlessKillSwitch = Html.component({
  name: "HeadlessKillSwitch",
  props: Schema.Struct({
    label: Schema.String,
    latching: Schema.optionalKey(Schema.Boolean),
    killed: Schema.optionalKey(Schema.Boolean),
  }),
  message: kill.Message,
  events: kill.KillEvent,
  model: kill.Model,
}).make({
  init: () => kill.init(),
  update: ($, message) => {
    const next = kill.step($.model, message, kill.latchOf($.props));
    return $.set(next.model).emit(...next.events);
  },
  subscriptions: ({ model, props }) => kill.subscriptions(model, kill.latchOf(props)),
  parts: (p, model) => {
    const latch = kill.latchOf(p.props);
    return {
      lift: control.round(model.lift),
      armed: model.armed,
      pressed: kill.heldDown(model, latch),
      root: p.part("div", (element) => kill.killRootOn(element)),
      button: p.part("button", (element) =>
        kill.killButtonOn(element, p.props.label, model, latch),
      ),
      guard: p.part("button", (element) => kill.killGuardOn(element, p.props.label, model)),
    };
  },
});
