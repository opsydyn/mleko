import { Html } from "@effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Schema } from "effect";

import * as choice from "./choice.ts";
import { round } from "./control.ts";
import { ticked } from "./feedback.ts";
import * as skin from "./skin.ts";

// A knob that clicks between named positions, with those names printed round it.
// Pixels of vertical drag from one position to the next.
const gearing = 28;
// The positions fan out from the top: 30 degrees apart, and never more than 270 in all.
const stepAngle = (count: number) => Math.min(30, 270 / Math.max(1, count - 1));
const angleOf = (position: number, count: number) =>
  (position - (count - 1) / 2) * stepAngle(count);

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
  ),
  skirt: part.pipe(
    add({
      inset: "27%",
      background: `radial-gradient(circle at 50% 30%, ${skin.tokens.bodyLit}, ${skin.tokens.bodyShade} 72%)`,
      boxShadow:
        "0 5cqi 7cqi -2cqi rgb(0 0 0 / 0.7), 0 1cqi 2cqi rgb(0 0 0 / 0.5), inset 0 0.5px 0 rgb(255 255 255 / 0.2)",
    }),
  ),
  knurl: part.pipe(
    add({
      inset: "30%",
      transform: turned,
      background: `repeating-conic-gradient(${skin.tokens.bodyLit} 0 5deg, ${skin.tokens.bodyShade} 5deg 10deg)`,
    }),
  ),
  // Lighting stays put while the grip turns under it.
  lighting: part.pipe(
    add({
      inset: "30%",
      background:
        "linear-gradient(180deg, rgb(255 255 255 / 0.22), transparent 42%, rgb(0 0 0 / 0.6))",
    }),
  ),
  face: part.pipe(
    add({
      inset: "35%",
      background: skin.tokens.face,
      boxShadow:
        "inset 0 0.5px 0 rgb(255 255 255 / 0.4), inset 0 -1cqi 2cqi rgb(0 0 0 / 0.45), 0 1cqi 2cqi rgb(0 0 0 / 0.55)",
    }),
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
  }),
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
    fontFamily: "ui-monospace, monospace",
    fontSize: "7.5cqi",
    lineHeight: "1",
    whiteSpace: "nowrap",
    color: "#8d8f8a",
    cursor: "pointer",
    pointerEvents: "auto",
  }),
  chosen: Style.make({ color: skin.tokens.accent }),
  tick: Style.make({
    position: "absolute",
    left: "49.4%",
    top: "15%",
    width: "1.2%",
    height: "7%",
    borderRadius: "999px",
    background: "#6e7681",
  }),
};

export const Selector = Html.component({
  name: "Selector",
  props: Schema.Struct(choice.choiceFields),
  message: choice.Message,
  events: choice.ChoiceEvent,
  model: choice.Model,
}).make({
  init: ({ props }) => choice.init(props),
  update: ($, message) => {
    const next = choice.step($.model, $.props, message, gearing);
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
  view: (h, model) => {
    const { options } = h.props;
    const index = choice.indexOf(h.props);
    return choice
      .chooser(h, h.props, model, "Vertical", false)
      .pipe(css(styles.root, Var.bind(angle, round(angleOf(model.position, options.length)))))
      .children(
        options.map((option, at) =>
          h.div
            .key(option)
            .attr("aria-hidden", "true")
            .pipe(css(styles.spoke, Var.bind(mark, round(angleOf(at, options.length)))))
            .children(
              h.span.pipe(css(styles.tick)),
              h.span
                .pipe(css(styles.legend, at === index && styles.chosen))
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
