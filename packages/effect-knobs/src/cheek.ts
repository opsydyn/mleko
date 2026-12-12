import type { Html } from "effect/ui/html";
import { Style, Var } from "@pleat/core";
import { css } from "@pleat/ui";

import { forced } from "./skin.ts";

// A bit: the end cheek of a rack case, a piece of oiled walnut at each end of the rails, so
// a row ends in the case and not at a hard edge. Its outer edge is rounded over and
// catches the light; its inner face meets the rails. It is as tall as its host.

/** Which end of the case a cheek closes. */
export const cheekSides = ["Left", "Right"] as const;
export type CheekSide = (typeof cheekSides)[number];

/** How wide a cheek is drawn. Its host sets it; 14px if nothing does. */
export const cheekWidth = Var.string("cheek-width", { fallback: "14px" });

// Fine grain running down the board, over the wood's own colour.
const grain =
  "repeating-linear-gradient(90deg, rgb(0 0 0 / 0.12) 0 1px, transparent 1px 3px, rgb(255 220 170 / 0.04) 3px 4px, transparent 4px 7px)";
const cheek = Style.make({
  display: "block",
  flex: "none",
  alignSelf: "stretch",
  width: cheekWidth,
  minHeight: "24px",
  pointerEvents: "none",
}).pipe(
  Style.when(forced, {
    background: "Canvas",
    border: "1px solid CanvasText",
    boxSizing: "border-box",
    boxShadow: "none",
  }),
);
// The rounded-over edge is lit; the edge against the rails is in shadow.
const sides: Readonly<Record<CheekSide, Style.Style>> = {
  Left: Style.make({
    borderRadius: "5px 0 0 5px",
    background: `${grain}, linear-gradient(90deg, #8a5a36 0, #5d3a22 30%, #3f2716 85%, #24160c)`,
    boxShadow: "inset 1px 0 0 rgb(255 225 190 / 0.25), inset -2px 0 3px rgb(0 0 0 / 0.55)",
  }),
  Right: Style.make({
    borderRadius: "0 5px 5px 0",
    background: `${grain}, linear-gradient(270deg, #8a5a36 0, #5d3a22 30%, #3f2716 85%, #24160c)`,
    boxShadow: "inset -1px 0 0 rgb(255 225 190 / 0.25), inset 2px 0 3px rgb(0 0 0 / 0.55)",
  }),
};

/** A case's end cheek on `side`, as decoration. */
export const Cheek = <M>(h: Html.H<M>, options: { readonly side: CheekSide }) =>
  h.span
    .attrs({ "aria-hidden": "true", "data-cheek": options.side })
    .pipe(css(cheek, sides[options.side]));
