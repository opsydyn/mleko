import { UiSchema } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { Var } from "@pleat/core";
import { css } from "@pleat/ui";
import { Schema } from "effect";

import { atRest, clamp, snap, spring, toPosition, toValue } from "./motion";
import * as skin from "./skin";

const Props = Schema.Struct({
  label: Schema.String,
  // Read aloud and shown to assistive technology, e.g. "+3 dB".
  valueText: Schema.String,
  value: Schema.Number,
  min: Schema.Number,
  max: Schema.Number,
  // Where the control rests: the detent, the double-click reset and the ring's origin.
  rest: Schema.Number,
  taper: Schema.Literals(["Linear", "Log"]),
});

const Message = UiSchema.TaggedEnum({
  Pressed: { y: Schema.Number },
  Moved: { y: Schema.Number, fine: Schema.Boolean },
  Released: {},
  Reset: {},
  Nudged: { travel: Schema.Number },
  Jumped: { position: Schema.Number },
  Frame: { delta: Schema.Number },
  Motion: { reduced: Schema.Boolean },
});
export const KnobEvent = UiSchema.TaggedEnum({ Changed: { value: Schema.Number } });

// Pixels of vertical drag for the whole travel; Shift gears it down for fine work.
const fullTravel = 200;
const fineRatio = 8;
const detentWidth = 0.025;
const reducedMotion = "(prefers-reduced-motion: reduce)";

const nudges: Readonly<Record<string, number>> = {
  ArrowUp: 0.02,
  ArrowRight: 0.02,
  ArrowDown: -0.02,
  ArrowLeft: -0.02,
  PageUp: 0.1,
  PageDown: -0.1,
};
const jumps: Readonly<Record<string, number>> = { Home: 0, End: 1 };

const round = (value: number) => Math.round(value * 10000) / 10000;

export const Knob = Html.component({
  name: "Knob",
  props: Props,
  message: Message,
  events: KnobEvent,
  model: Schema.Struct({
    // The last pointer height and the undetented travel of the press in progress.
    drag: Schema.NullOr(Schema.Struct({ y: Schema.Number, travel: Schema.Number })),
    // What is drawn. It follows the hand exactly and springs to any other change.
    position: Schema.Number,
    velocity: Schema.Number,
    reducedMotion: Schema.Boolean,
  }),
}).make({
  init: ({ props }) => ({
    drag: null,
    position: toPosition(props, props.value),
    velocity: 0,
    reducedMotion: false,
  }),
  update: ($, message) => {
    const { model, props } = $;
    const request = (position: number) => {
      const value = toValue(props, position);
      return value === props.value ? model : $.emit(KnobEvent.Changed({ value }));
    };
    switch (message._tag) {
      case "Pressed": {
        const travel = toPosition(props, props.value);
        return $.evolve({ drag: { y: message.y, travel }, position: travel, velocity: 0 });
      }
      case "Moved": {
        if (model.drag === null) return model;
        const gearing = message.fine ? fullTravel * fineRatio : fullTravel;
        const travel = clamp(model.drag.travel + (model.drag.y - message.y) / gearing);
        const position = message.fine
          ? travel
          : snap(travel, [toPosition(props, props.rest)], detentWidth);
        const value = toValue(props, position);
        const next = $.evolve({ drag: { y: message.y, travel }, position, velocity: 0 });
        return value === props.value ? next : next.emit(KnobEvent.Changed({ value }));
      }
      case "Released":
        return $.evolve({ drag: null });
      case "Reset":
        return request(toPosition(props, props.rest));
      case "Nudged":
        return request(clamp(toPosition(props, props.value) + message.travel));
      case "Jumped":
        return request(message.position);
      case "Frame": {
        if (model.drag !== null) return model;
        const target = toPosition(props, props.value);
        return $.evolve(
          model.reducedMotion
            ? { position: target, velocity: 0 }
            : spring(model, target, message.delta),
        );
      }
      case "Motion":
        return $.evolve({ reducedMotion: message.reduced });
    }
  },
  subscriptions: ({ model, props }) => [
    HtmlSubscription.onMediaQuery(reducedMotion, (reduced) => Message.Motion({ reduced })),
    model.drag === null &&
      !atRest(model, toPosition(props, props.value)) &&
      HtmlSubscription.onAnimationFrame((delta) => Message.Frame({ delta })),
  ],
  view: (h, model) => {
    const { props } = h;
    const origin = toPosition(props, props.rest);
    const shown = clamp(model.position);
    const held = model.drag === null ? undefined : "";
    return h.div
      .attrs({
        role: "slider",
        tabindex: "0",
        "aria-label": props.label,
        "aria-orientation": "vertical",
        "aria-valuemin": String(props.min),
        "aria-valuemax": String(props.max),
        "aria-valuenow": String(props.value),
        "aria-valuetext": props.valueText,
      })
      .attr("data-pressed", held)
      .pipe(
        css(
          skin.root,
          // The grip may overshoot its stops by a hair; the ring never does.
          Var.bind(skin.turn, round(model.position)),
          Var.bind(skin.from, round(Math.min(shown, origin))),
          Var.bind(skin.to, round(Math.max(shown, origin))),
        ),
      )
      .on("pointerdown", ({ button, y }) => (button === 0 ? Message.Pressed({ y }) : undefined), {
        capturePointer: true,
        preventDefault: true,
      })
      .on("pointermove", ({ y, shift }) =>
        model.drag === null ? undefined : Message.Moved({ y, fine: shift }),
      )
      .on("pointerup", Message.Released())
      .on("pointercancel", Message.Released())
      .on("dblclick", Message.Reset())
      .on(
        "keydown",
        ({ key, shift }) => {
          const travel = nudges[key];
          if (travel !== undefined) return Message.Nudged({ travel: shift ? travel / 10 : travel });
          const position = jumps[key];
          return position === undefined ? undefined : Message.Jumped({ position });
        },
        { preventDefault: true },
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
