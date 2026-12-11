import { Html } from "effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Schema, Boolean as Bool } from "effect";

import * as control from "./control.ts";
import { toPosition } from "./motion.ts";
import { forced, from, to, tokens, turn } from "./skin.ts";
import { surface } from "./surface.ts";

// The cap's size along the track, in pixels. The cap's run is the length less this,
// which is also the drag gearing, so the cap stays under the pointer.
export const capLength = 30;

const length = Var.number("fader-length");
const half = `${capLength / 2}px`;
const run = `(100% - ${capLength}px)`;
const held = When.data("pressed");
const part = Style.make({ position: "absolute", pointerEvents: "none" });
const base = Style.make({
  position: "relative",
  display: "block",
  touchAction: "none",
  userSelect: "none",
  cursor: "grab",
  outline: "none",
  borderRadius: "6px",
}).pipe(
  Style.when(When.focusVisible, { outline: `2px solid ${tokens.accent}`, outlineOffset: "3px" }),
  Style.when(held, { cursor: "grabbing" }),
);
const groove = part.pipe(
  Style.merge(
    Style.make({
      borderRadius: "3px",
      background: "#050506",
      boxShadow: "inset 0 1px 2px rgb(0 0 0 / 0.9), 0 0.5px 0 rgb(255 255 255 / 0.14)",
    }),
  ),
  // In forced colours the track is a line round its groove, filled in the highlight as
  // far as the value; the cap a block in the button's colours with its line across it.
  Style.when(forced, {
    boxSizing: "border-box",
    background: "Canvas",
    border: "1px solid CanvasText",
    boxShadow: "none",
  }),
);
const light = part.pipe(
  Style.merge(
    Style.make({
      borderRadius: "3px",
      background: tokens.accent,
      boxShadow: `0 0 8px ${tokens.accent}`,
    }),
  ),
  Style.when(forced, { forcedColorAdjust: "none", background: "Highlight", boxShadow: "none" }),
);
// Smoked glass: the lit track stays visible, blurred, through the cap. It is tinted
// dark and edged with a dark hairline, so it stands out on a pale panel as well as a
// dark one. The lit top edge and the shadow underneath are fixed, as the light is.
const glass = part.pipe(
  Style.merge(
    Style.make({
      borderRadius: "5px",
      border: "0.5px solid rgb(255 255 255 / 0.22)",
      backgroundColor: `color-mix(in srgb, ${tokens.bodyShade} 40%, transparent)`,
      backgroundImage:
        "linear-gradient(180deg, rgb(255 255 255 / 0.3), rgb(255 255 255 / 0.05) 45%, rgb(0 0 0 / 0.2))",
      backdropFilter: "blur(5px) saturate(1.6)",
      boxShadow:
        "inset 0 0.5px 0 rgb(255 255 255 / 0.7), inset 0 -0.5px 0 rgb(0 0 0 / 0.5), 0 0 0 0.5px rgb(0 0 0 / 0.55), 0 7px 10px -3px rgb(0 0 0 / 0.75), 0 1px 2px rgb(0 0 0 / 0.6)",
    }),
  ),
  Style.when(When.motionSafe, { transition: "box-shadow 90ms ease-out" }),
  Style.when(held, {
    boxShadow:
      "inset 0 0.5px 0 rgb(255 255 255 / 0.7), inset 0 -0.5px 0 rgb(0 0 0 / 0.5), 0 0 0 0.5px rgb(0 0 0 / 0.55), 0 3px 5px -2px rgb(0 0 0 / 0.85), 0 0.5px 1px rgb(0 0 0 / 0.7)",
  }),
  Style.when(forced, {
    backgroundColor: "ButtonFace",
    backgroundImage: "none",
    backdropFilter: "none",
    border: "1px solid ButtonText",
    boxShadow: "none",
  }),
  Style.when(When.all(forced, held), { border: "2px solid Highlight", boxShadow: "none" }),
);
const line = part.pipe(
  Style.merge(
    Style.make({
      borderRadius: "1px",
      background: tokens.indicator,
      boxShadow: "0 0.5px 1px rgb(0 0 0 / 0.6)",
    }),
  ),
  Style.when(forced, { forcedColorAdjust: "none", background: "ButtonText", boxShadow: "none" }),
);
/**
 * Figures for a fader of linear gain, from silence at 0 to full level at 1: each of
 * `decibels` below full level where that gain is, printed without its sign as a mixer
 * prints them, and the sign for none at all at the bottom.
 */
export const levelFigures = (decibels: ReadonlyArray<number>) => [
  ...decibels.map((each) => ({
    value: Math.pow(10, -Math.abs(each) / 20),
    label: String(Math.abs(each)),
  })),
  { value: 0, label: "∞" },
];

const tick = "rgb(255 255 255 / 0.3)";
// A figure printed beside the track, level with where the cap's line reads its value. It
// is printing on the panel: in the panel's ink, outside the fader's own box, so a host
// that asks for figures leaves them room on that side.
const figureAt = Var.number("fader-figure-at");
const figure = part.pipe(
  Style.merge(
    Style.make({
      fontFamily: "ui-monospace, monospace",
      fontSize: "0.62em",
      lineHeight: "1",
      letterSpacing: "0",
      color: surface.inkDim,
      whiteSpace: "nowrap",
    }),
  ),
  Style.when(forced, { color: "CanvasText" }),
);
const add = (declarations: Parameters<typeof Style.make>[0]) =>
  Style.merge(Style.make(declarations));

const skins = {
  Vertical: {
    root: base.pipe(add({ width: "100%", minWidth: "28px", height: `calc(${length} * 1px)` })),
    ticks: part.pipe(
      add({
        inset: `${half} 0`,
        background: `repeating-linear-gradient(to bottom, ${tick} 0 1px, transparent 1px 10%)`,
        maskImage: "linear-gradient(to right, #000 0 26%, transparent 26% 74%, #000 74%)",
      }),
    ),
    slot: groove.pipe(
      add({ left: "50%", width: "6px", marginLeft: "-3px", top: half, bottom: half }),
    ),
    fill: light.pipe(
      add({
        left: "50%",
        width: "6px",
        marginLeft: "-3px",
        bottom: `calc(${half} + ${from} * ${run})`,
        height: `calc((${to} - ${from}) * ${run})`,
      }),
    ),
    cap: glass.pipe(
      add({
        left: "8%",
        right: "8%",
        height: `${capLength}px`,
        bottom: `calc(${turn} * ${run})`,
      }),
    ),
    grip: line.pipe(
      add({ left: "12%", right: "12%", top: "50%", height: "2px", marginTop: "-1px" }),
    ),
    figures: {
      Before: figure.pipe(
        add({
          right: "100%",
          marginRight: "2px",
          bottom: `calc(${half} + ${figureAt} * ${run})`,
          transform: "translateY(50%)",
        }),
      ),
      After: figure.pipe(
        add({
          left: "100%",
          marginLeft: "2px",
          bottom: `calc(${half} + ${figureAt} * ${run})`,
          transform: "translateY(50%)",
        }),
      ),
    },
  },
  Horizontal: {
    root: base.pipe(add({ height: "100%", minHeight: "28px", width: `calc(${length} * 1px)` })),
    ticks: part.pipe(
      add({
        inset: `0 ${half}`,
        background: `repeating-linear-gradient(to right, ${tick} 0 1px, transparent 1px 10%)`,
        maskImage: "linear-gradient(to bottom, #000 0 26%, transparent 26% 74%, #000 74%)",
      }),
    ),
    slot: groove.pipe(
      add({ top: "50%", height: "6px", marginTop: "-3px", left: half, right: half }),
    ),
    fill: light.pipe(
      add({
        top: "50%",
        height: "6px",
        marginTop: "-3px",
        left: `calc(${half} + ${from} * ${run})`,
        width: `calc((${to} - ${from}) * ${run})`,
      }),
    ),
    cap: glass.pipe(
      add({
        top: "8%",
        bottom: "8%",
        width: `${capLength}px`,
        left: `calc(${turn} * ${run})`,
      }),
    ),
    grip: line.pipe(
      add({ top: "12%", bottom: "12%", left: "50%", width: "2px", marginLeft: "-1px" }),
    ),
    figures: {
      Before: figure.pipe(
        add({
          bottom: "100%",
          marginBottom: "2px",
          left: `calc(${half} + ${figureAt} * ${run})`,
          transform: "translateX(-50%)",
        }),
      ),
      After: figure.pipe(
        add({
          top: "100%",
          marginTop: "2px",
          left: `calc(${half} + ${figureAt} * ${run})`,
          transform: "translateX(-50%)",
        }),
      ),
    },
  },
};

export const Fader = Html.component({
  name: "Fader",
  props: Schema.Struct({
    ...control.rangeFields,
    // Vertical for a channel fader, Horizontal for a crossfader.
    orientation: Schema.Literals(["Vertical", "Horizontal"]),
    // The fader's size along its track, in pixels.
    length: Schema.Number,
    // Figures printed beside the track, each level with its value: a level's decibels, a
    // tempo's range. They are printing only; the slider says its own value.
    figures: Schema.optionalKey(
      Schema.Array(Schema.Struct({ value: Schema.Number, label: Schema.String })),
    ),
    // The side they are printed on: Before is the left of an upright fader, or above one
    // lying down. Before if not given.
    figureSide: Schema.optionalKey(Schema.Literals(["Before", "After"])),
  }),
  message: control.Message,
  events: control.ControlEvent,
  model: control.Model,
}).make({
  init: ({ props }) => {
    return Bool.match(props.length > capLength, {
      onTrue: () => control.init(props),
      onFalse: () => {
        throw new Error("A fader must be longer than its cap");
      },
    });
  },
  update: ($, message) => {
    const next = control.step($.model, $.props, message, $.props.length - capLength);
    return $.set(next.model)
      .emit(...control.changes(next))
      .run(...control.ticks(next, $.props));
  },
  subscriptions: ({ model, props }) => control.subscriptions(model, props),
  view: (h, model) => {
    const { props } = h;
    const lit = control.lit(model, props);
    const skin = skins[props.orientation];
    return control
      .slider(h, props, model, props.orientation)
      .pipe(
        css(
          skin.root,
          Var.bind(length, props.length),
          Var.bind(turn, lit.turn),
          Var.bind(from, lit.from),
          Var.bind(to, lit.to),
        ),
      )
      .children(
        (props.figures ?? []).map((each) =>
          h.span
            .key(`figure-${each.value}`)
            .attrs({ "aria-hidden": "true", "data-fader-figure": each.label })
            .pipe(
              css(
                skin.figures[props.figureSide ?? "Before"],
                Var.bind(figureAt, Math.round(toPosition(props, each.value) * 1000) / 1000),
              ),
            )
            .children(each.label),
        ),
        h.div.pipe(css(skin.ticks)),
        h.div.pipe(css(skin.slot)),
        h.div.pipe(css(skin.fill)),
        h.div
          .attr("data-pressed", control.pressed(model))
          .pipe(css(skin.cap))
          .children(h.div.pipe(css(skin.grip))),
      );
  },
});
