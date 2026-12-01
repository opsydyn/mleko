import { Html } from "@effect/ui/html";
import { Var } from "@pleat/core";
import { css } from "@pleat/ui";
import { Schema } from "effect";

import * as control from "./control";
import { ticked } from "./feedback";
import * as skin from "./skin";

// Pixels of vertical drag for the whole travel; Shift gears it down for fine work.
const fullTravel = 200;

export const KnobEvent = control.ControlEvent;

export const Knob = Html.component({
  name: "Knob",
  props: Schema.Struct(control.rangeFields),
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
    return control
      .slider(h, h.props, model, "Vertical")
      .pipe(
        css(skin.root, Var.bind(skin.turn, turn), Var.bind(skin.from, from), Var.bind(skin.to, to)),
      )
      .children(
        h.div.pipe(css(skin.glow)),
        h.div.pipe(css(skin.ring)),
        h.div.attr("data-pressed", held).pipe(css(skin.skirt)),
        h.div.pipe(css(skin.knurl)),
        h.div.pipe(css(skin.lighting)),
        h.div.attr("data-pressed", held).pipe(css(skin.face)),
        h.div.pipe(css(skin.pointer)).children(h.div.pipe(css(skin.indicator))),
      );
  },
});
