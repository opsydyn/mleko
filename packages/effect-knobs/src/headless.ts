import { Html } from "@effect/ui/html";
import { Schema } from "effect";

import * as control from "./control";
import { ticked } from "./feedback";
import * as jog from "./jog";
import * as pad from "./pad";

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
