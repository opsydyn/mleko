import type { Html } from "effect/ui/html";
import { Style, Var } from "@pleat/core";
import { css } from "@pleat/ui";

import { forced } from "./skin.ts";

// A bit: a rack rail's lip, the anodised aluminium strip a row of panels is screwed to,
// lit from above. A row has one above its panels and one below.

/** Which edge of a row a rail runs along. */
export const railEdges = ["Top", "Bottom"] as const;
export type RailEdge = (typeof railEdges)[number];

/** How tall the lip is drawn. Its host sets it; 6px if nothing does. */
export const railHeight = Var.string("rail-height", { fallback: "6px" });

const lip = Style.make({
  display: "block",
  width: "100%",
  height: railHeight,
  pointerEvents: "none",
  boxSizing: "border-box",
});
// The browser drops the metal's gradient with colours forced, so each lip keeps a line in
// the text colour along its outer edge: the rows still read as held in a case.
const edges: Readonly<Record<RailEdge, Style.Style>> = {
  // Lit along its top edge, darkening down into the slot.
  Top: Style.make({
    background: "linear-gradient(180deg, #8d9196 0, #c9ccd0 40%, #6c7075 100%)",
  }).pipe(Style.when(forced, { borderTop: "1px solid CanvasText" })),
  // Below the panels, the light catches it lower down.
  Bottom: Style.make({
    background: "linear-gradient(0deg, #55595e 0, #b9bcc0 60%, #7a7e83 100%)",
  }).pipe(Style.when(forced, { borderBottom: "1px solid CanvasText" })),
};

/** A rail's lip along one edge of a row of panels, as decoration. */
export const Rail = <M>(h: Html.H<M>, options: { readonly edge: RailEdge }) =>
  h.span
    .attrs({ "aria-hidden": "true", "data-rail": options.edge })
    .pipe(css(lip, edges[options.edge]));
