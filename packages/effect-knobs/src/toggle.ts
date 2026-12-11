import { Html } from "effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Schema } from "effect";

import * as choice from "./choice.ts";
import { present } from "./decide.ts";
import { round } from "./control.ts";
import { faces, forced, tokens } from "./skin.ts";
import { legendSize } from "./surface.ts";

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
}).pipe(
  // In forced colours: the slot a line round its run, the cap a filled block in it.
  Style.when(forced, {
    boxSizing: "border-box",
    background: "Canvas",
    border: "1px solid CanvasText",
    boxShadow: "none",
  }),
);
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
  Style.when(forced, {
    forcedColorAdjust: "none",
    backgroundColor: "CanvasText",
    backgroundImage: "none",
    boxShadow: "none",
  }),
  Style.when(When.all(forced, pressed), { backgroundColor: "Highlight", boxShadow: "none" }),
);
const legend = Style.make({
  display: "flex",
  justifyContent: "space-between",
  // Printed on the panel, like any legend: the engraving face, in capitals, at a small
  // legend's size, so on a panel that scales its legends the names scale with them.
  fontFamily: faces.engraved,
  fontSize: legendSize(9),
  lineHeight: "1",
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  color: "#8d8f8a",
}).pipe(Style.when(forced, { color: "CanvasText" }));
const name = Style.make({ cursor: "pointer", padding: "2px" });
// The chosen name is the heavier, where its colour is the user's and says nothing.
const chosen = Style.make({ color: tokens.accent }).pipe(
  Style.when(forced, { color: "CanvasText", fontWeight: "800", textDecoration: "underline" }),
);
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
    return $.set(next.model)
      .emit(...choice.selections(next, $.props))
      .run(...choice.ticks(next, $.props));
  },
  subscriptions: ({ model, props }) => choice.subscriptions(model, props),
  view: (h, model) => {
    const { options, orientation } = h.props;
    const skin = skins[orientation];
    const index = choice.indexOf(h.props);
    const held = present(model.drag !== null);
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
