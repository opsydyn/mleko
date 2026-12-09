import { Html } from "effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Schema } from "effect";

import * as choice from "./choice.ts";
import { round } from "./control.ts";
import * as skin from "./skin.ts";

// A knob that clicks between named positions, with those names printed round it.
// Pixels of vertical drag from one position to the next.
const gearing = 28;
// The positions fan out from the top: 30 degrees apart unless the caller spreads them
// further for longer names, and never more than 270 in all.
const stepAngle = (count: number, spread: number) => Math.min(spread, 270 / Math.max(1, count - 1));
const angleOf = (position: number, count: number, spread: number) =>
  (position - (count - 1) / 2) * stepAngle(count, spread);
/**
 * Whether a staggered selector prints position `at` one line further out: every other name,
 * counted from the middle, so names that would touch sit on two arcs as on a panel.
 */
export const liftedAt = (at: number, count: number) =>
  Math.round(Math.abs(at - (count - 1) / 2) * 2) % 4 < 2;
/** Where each of `count` positions is printed, in degrees from the top. */
export const selectorAngles = (count: number, spread = 30) =>
  Array.from({ length: count }, (_, at) => angleOf(at, count, spread));

const angle = Var.number("selector-angle");
const mark = Var.number("selector-mark");
const part = Style.make({ position: "absolute", borderRadius: "50%", pointerEvents: "none" });
const add = (declarations: Parameters<typeof Style.make>[0]) =>
  Style.merge(Style.make(declarations));
const turned = `rotate(calc(${angle} * 1deg))`;

const styles = {
  root: Style.make({
    position: "relative",
    display: "block",
    width: "100%",
    aspectRatio: "1",
    borderRadius: "50%",
    containerType: "inline-size",
    touchAction: "none",
    userSelect: "none",
    cursor: "grab",
    outline: "none",
  }).pipe(
    Style.when(When.focusVisible, {
      outline: `2px solid ${skin.tokens.accent}`,
      outlineOffset: "3px",
    }),
    Style.when(When.data("pressed"), { cursor: "grabbing" }),
    Style.when(skin.forcedFocus, { outline: "2px solid Highlight" }),
  ),
  skirt: part.pipe(
    add({
      inset: "27%",
      background: `radial-gradient(circle at 50% 30%, ${skin.tokens.bodyLit}, ${skin.tokens.bodyShade} 72%)`,
      boxShadow:
        "0 5cqi 7cqi -2cqi rgb(0 0 0 / 0.7), 0 1cqi 2cqi rgb(0 0 0 / 0.5), inset 0 0.5px 0 rgb(255 255 255 / 0.2)",
    }),
    // In forced colours, as the knob: an outlined disc, and nothing that is only material.
    Style.when(skin.forced, { ...skin.outlined, background: "Canvas" }),
  ),
  knurl: part.pipe(
    add({
      inset: "30%",
      transform: turned,
      background: `repeating-conic-gradient(${skin.tokens.bodyLit} 0 5deg, ${skin.tokens.bodyShade} 5deg 10deg)`,
    }),
    Style.when(skin.forced, { display: "none" }),
  ),
  // Lighting stays put while the grip turns under it.
  lighting: part.pipe(
    add({
      inset: "30%",
      background:
        "linear-gradient(180deg, rgb(255 255 255 / 0.22), transparent 42%, rgb(0 0 0 / 0.6))",
    }),
    Style.when(skin.forced, { display: "none" }),
  ),
  face: part.pipe(
    add({
      inset: "35%",
      background: skin.tokens.face,
      boxShadow:
        "inset 0 0.5px 0 rgb(255 255 255 / 0.4), inset 0 -1cqi 2cqi rgb(0 0 0 / 0.45), 0 1cqi 2cqi rgb(0 0 0 / 0.55)",
    }),
    Style.when(skin.forced, { background: "Canvas", boxShadow: "none" }),
  ),
  pointer: part.pipe(add({ inset: "30%", transform: turned })),
  indicator: Style.make({
    position: "absolute",
    left: "46%",
    top: "2%",
    width: "8%",
    height: "38%",
    borderRadius: "999px",
    background: skin.tokens.indicator,
    boxShadow: "0 0.5cqi 1cqi rgb(0 0 0 / 0.5)",
  }).pipe(Style.when(skin.forced, { background: "CanvasText", boxShadow: "none" })),
  // Each printed position sits on a spoke turned to its angle, with its text set upright.
  spoke: Style.make({
    position: "absolute",
    inset: "0",
    transform: `rotate(calc(${mark} * 1deg))`,
    pointerEvents: "none",
  }),
  legend: Style.make({
    position: "absolute",
    left: "50%",
    top: "0",
    transform: `translateX(-50%) rotate(calc(${mark} * -1deg))`,
    padding: "1cqi 1.5cqi",
    fontFamily: skin.faces.engraved,
    letterSpacing: "0.06em",
    textTransform: "uppercase",
    fontSize: "7.5cqi",
    lineHeight: "1",
    whiteSpace: "nowrap",
    color: "#8d8f8a",
    cursor: "pointer",
    pointerEvents: "auto",
  }).pipe(Style.when(skin.forced, { color: "CanvasText" })),
  // Out along its spoke by a line of text and its padding.
  lifted: Style.make({ top: "-9cqi" }),
  // The chosen position, marked by more than its colour where colours are the user's.
  chosen: Style.make({ color: skin.tokens.accent }).pipe(
    Style.when(skin.forced, { color: "Highlight", textDecoration: "underline" }),
  ),
  tick: Style.make({
    position: "absolute",
    left: "49.4%",
    top: "15%",
    width: "1.2%",
    height: "7%",
    borderRadius: "999px",
    background: "#6e7681",
  }).pipe(Style.when(skin.forced, { background: "CanvasText" })),
};

export const Selector = Html.component({
  name: "Selector",
  props: Schema.Struct({
    ...choice.choiceFields,
    /** Degrees between positions, 30 if not given: more leaves room for longer names. */
    spread: Schema.optionalKey(Schema.Number),
    /** Every other name one line further out, for names too long to sit side by side. */
    stagger: Schema.optionalKey(Schema.Boolean),
  }),
  message: choice.Message,
  events: choice.ChoiceEvent,
  model: choice.Model,
}).make({
  init: ({ props }) => choice.init(props),
  update: ($, message) => {
    const next = choice.step($.model, $.props, message, gearing);
    return $.set(next.model)
      .emit(...choice.selections(next, $.props))
      .run(...choice.ticks(next, $.props));
  },
  subscriptions: ({ model, props }) => choice.subscriptions(model, props),
  view: (h, model) => {
    const { options } = h.props;
    const index = choice.indexOf(h.props);
    const spread = h.props.spread ?? 30;
    const lifted = (at: number) => h.props.stagger === true && liftedAt(at, options.length);
    return choice
      .chooser(h, h.props, model, "Vertical", false)
      .pipe(
        css(styles.root, Var.bind(angle, round(angleOf(model.position, options.length, spread)))),
      )
      .children(
        options.map((option, at) =>
          h.div
            .key(option)
            .attr("aria-hidden", "true")
            .pipe(css(styles.spoke, Var.bind(mark, round(angleOf(at, options.length, spread)))))
            .children(
              h.span.pipe(css(styles.tick)),
              h.span
                .pipe(
                  css(styles.legend, lifted(at) && styles.lifted, at === index && styles.chosen),
                )
                // Taken on the press itself: the knob beneath would otherwise claim it as a drag.
                .on("pointerdown", choice.Message.Jumped({ index: at }))
                .children(option),
            ),
        ),
        h.div.pipe(css(styles.skirt)),
        h.div.pipe(css(styles.knurl)),
        h.div.pipe(css(styles.lighting)),
        h.div.pipe(css(styles.face)),
        h.div.pipe(css(styles.pointer)).children(h.div.pipe(css(styles.indicator))),
      );
  },
});
