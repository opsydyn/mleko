import { Html } from "@effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Schema } from "effect";

import * as choice from "./choice.ts";
import { round } from "./control.ts";
import { ticked } from "./feedback.ts";
import { tokens } from "./skin.ts";

// A slide switch with two or more positions: a cap in a slot, with each position's
// name printed beside it. A tap throws it to the next position.
// Pixels of drag from one position to the next.
const gearing = 22;

// Where the cap is along its run, from 0 at the first position to 1 at the last.
const at = Var.number("toggle-at");
const capSize = "38%";
const run = `(100% - ${capSize})`;
const pressed = When.data("pressed");
const slot = Style.make({
  position: "relative",
  borderRadius: "6px",
  background: "#060607",
  boxShadow: "inset 0 1px 3px rgb(0 0 0 / 0.9), 0 0.5px 0 rgb(255 255 255 / 0.14)",
});
const cap = Style.make({
  position: "absolute",
  borderRadius: "4px",
  // Ridged plastic, lit from above.
  backgroundColor: tokens.bodyShade,
  backgroundImage: `linear-gradient(180deg, ${tokens.bodyLit}, ${tokens.bodyShade})`,
  boxShadow:
    "inset 0 0.5px 0 rgb(255 255 255 / 0.5), inset 0 -1px 0 rgb(0 0 0 / 0.5), 0 3px 4px -1px rgb(0 0 0 / 0.8)",
  pointerEvents: "none",
}).pipe(
  Style.when(pressed, {
    boxShadow:
      "inset 0 0.5px 0 rgb(255 255 255 / 0.5), inset 0 -1px 0 rgb(0 0 0 / 0.5), 0 1px 2px -1px rgb(0 0 0 / 0.9)",
  }),
);
const legend = Style.make({
  display: "flex",
  justifyContent: "space-between",
  fontFamily: "ui-monospace, monospace",
  fontSize: "9px",
  lineHeight: "1",
  color: "#8d8f8a",
});
const name = Style.make({ cursor: "pointer", padding: "2px" });
const chosen = Style.make({ color: tokens.accent });
const root = Style.make({
  display: "grid",
  gap: "5px",
  touchAction: "none",
  userSelect: "none",
  cursor: "pointer",
  outline: "none",
  borderRadius: "6px",
}).pipe(
  Style.when(When.focusVisible, { outline: `2px solid ${tokens.accent}`, outlineOffset: "3px" }),
);

const skins = {
  Horizontal: {
    root: root.pipe(Style.merge(Style.make({ width: "100%" }))),
    slot: slot.pipe(Style.merge(Style.make({ height: "18px", width: "100%" }))),
    cap: cap.pipe(
      Style.merge(
        Style.make({ top: "2px", bottom: "2px", width: capSize, left: `calc(${at} * ${run})` }),
      ),
    ),
    legend,
  },
  Vertical: {
    root: root.pipe(
      Style.merge(Style.make({ gridAutoFlow: "column", justifyContent: "start", height: "100%" })),
    ),
    slot: slot.pipe(Style.merge(Style.make({ width: "18px", height: "100%", minHeight: "44px" }))),
    // The first position is at the bottom, as a value that rises goes up.
    cap: cap.pipe(
      Style.merge(
        Style.make({ left: "2px", right: "2px", height: capSize, bottom: `calc(${at} * ${run})` }),
      ),
    ),
    legend: legend.pipe(Style.merge(Style.make({ flexDirection: "column-reverse" }))),
  },
};

export const Toggle = Html.component({
  name: "Toggle",
  props: Schema.Struct({
    ...choice.choiceFields,
    orientation: Schema.Literals(["Vertical", "Horizontal"]),
  }),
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
    const { options, orientation } = h.props;
    const skin = skins[orientation];
    const index = choice.indexOf(h.props);
    const held = model.drag === null ? undefined : "";
    return choice
      .chooser(h, h.props, model, orientation, true)
      .pipe(css(skin.root, Var.bind(at, round(model.position / Math.max(1, options.length - 1)))))
      .children(
        h.div.pipe(css(skin.slot)).children(h.div.attr("data-pressed", held).pipe(css(skin.cap))),
        h.div
          .attr("aria-hidden", "true")
          .pipe(css(skin.legend))
          .children(
            options.map((option, position) =>
              h.span
                .key(option)
                .pipe(css(name, position === index && chosen))
                // Taken on the press itself: the switch would otherwise claim it as a tap.
                .on("pointerdown", choice.Message.Jumped({ index: position }))
                .children(option),
            ),
          ),
      );
  },
});
