import { Html } from "@effect/ui/html";
import { Style, Var } from "@pleat/core";
import { css } from "@pleat/ui";
import { Schema } from "effect";

import * as control from "./control.ts";
import { ticked } from "./feedback.ts";
import { Scale, scaleInset } from "./scale.ts";
import * as skin from "./skin.ts";

// Pixels of vertical drag for the whole travel; Shift gears it down for fine work.
const fullTravel = 200;

export const KnobEvent = control.ControlEvent;

// The knob proper, set in from the edge when there is a scale to print round it. It is
// its own container, so the knob's parts keep their proportions at the smaller size.
const body = Style.make({
  position: "absolute",
  inset: scaleInset,
  borderRadius: "50%",
  containerType: "inline-size",
});

export const Knob = Html.component({
  name: "Knob",
  props: Schema.Struct({
    ...control.rangeFields,
    // Values to mark round the dial, each with an optional printed number. See `scaleMarks`.
    scale: Schema.optionalKey(
      Schema.Array(
        Schema.Struct({ value: Schema.Number, label: Schema.optionalKey(Schema.String) }),
      ),
    ),
  }),
  message: control.Message,
  events: control.ControlEvent,
  model: control.Model,
}).make({
  init: ({ props }) => control.init(props),
  update: ($, message) => {
    const next = control.step($.model, $.props, message, fullTravel);
    const set = $.set(next.model);
    const told =
      next.request === undefined
        ? set
        : set.emit(control.ControlEvent.Changed({ value: next.request }));
    return next.landed && $.props.feedback ? told.run(ticked()) : told;
  },
  subscriptions: ({ model, props }) => control.subscriptions(model, props),
  view: (h, model) => {
    const { turn, from, to } = control.lit(model, h.props);
    const held = control.pressed(model);
    const parts = [
      h.div.key("glow").pipe(css(skin.glow)),
      h.div.key("ring").pipe(css(skin.ring)),
      h.div.key("skirt").attr("data-pressed", held).pipe(css(skin.skirt)),
      h.div.key("knurl").pipe(css(skin.knurl)),
      h.div.key("lighting").pipe(css(skin.lighting)),
      h.div.key("face").attr("data-pressed", held).pipe(css(skin.face)),
      h.div
        .key("pointer")
        .pipe(css(skin.pointer))
        .children(h.div.pipe(css(skin.indicator))),
    ];
    const dial = control
      .slider(h, h.props, model, "Vertical")
      .pipe(
        css(skin.root, Var.bind(skin.turn, turn), Var.bind(skin.from, from), Var.bind(skin.to, to)),
      );
    const { scale } = h.props;
    // With a scale, the knob draws itself smaller, inside the room its markings need.
    return scale === undefined || scale.length === 0
      ? dial.children(parts)
      : dial.children(Scale(h, h.props, scale), h.div.pipe(css(body)).children(parts));
  },
});
