import type { Html } from "effect/ui/html";
import { Style } from "@pleat/core";
import { css } from "@pleat/ui";

import { faces, forced } from "./skin.ts";

// A bit: a small nameplate under a screen, as on a broadcast monitor: a strip of black
// anodised aluminium, its name engraved through to the bright metal, held by a rivet at
// each end. It repeats a name the screen already has, so it is not read out.

const plate = Style.make({
  position: "relative",
  display: "inline-block",
  flex: "none",
  padding: "3px 16px 4px",
  borderRadius: "2px",
  pointerEvents: "none",
  fontFamily: faces.engraved,
  fontSize: "10px",
  fontWeight: "600",
  lineHeight: "1",
  letterSpacing: "0.18em",
  textTransform: "uppercase",
  whiteSpace: "nowrap",
  // Engraved through the anodising: bright metal, sunk a little, so lit from below.
  color: "#c9ccd1",
  textShadow: "0 -0.5px 0 rgb(0 0 0 / 0.8)",
  backgroundImage: [
    "radial-gradient(circle at 6px 50%, #8d9196 0 1.4px, #2a2c30 1.6px 2.2px, transparent 2.4px)",
    "radial-gradient(circle at calc(100% - 6px) 50%, #8d9196 0 1.4px, #2a2c30 1.6px 2.2px, transparent 2.4px)",
    "linear-gradient(180deg, #2b2d31, #17181b 55%, #0f1012)",
  ].join(", "),
  boxShadow:
    "inset 0 0.5px 0 rgb(255 255 255 / 0.18), inset 0 -0.5px 0 rgb(0 0 0 / 0.6), 0 1px 2px rgb(0 0 0 / 0.7)",
}).pipe(
  Style.when(forced, {
    backgroundImage: "none",
    background: "Canvas",
    color: "CanvasText",
    border: "1px solid CanvasText",
    boxShadow: "none",
    textShadow: "none",
  }),
);

/** A nameplate engraved with `text`, as decoration. */
export const Plate = <M>(h: Html.H<M>, options: { readonly text: string }) =>
  h.span.attrs({ "aria-hidden": "true", "data-plate": "" }).pipe(css(plate)).children(options.text);
