import type { Html } from "effect/ui/html";
import { Style, Var } from "@pleat/core";
import { css } from "@pleat/ui";

import { forced } from "./skin.ts";

// A bit: a patch cable's plug seen end-on, its ribbed moulded boot in the cable's colour,
// lit from above and to the left, with the cable leaving from a collar at its centre. A
// seated plug is drawn in CSS by `Port`, and the one in hand in SVG by `Cables`; both draw
// from the one paint below, so they are the same plug.

/**
 * The plug's paint, as numbers. Distances are percentages along a circular CSS gradient
 * from the centre to the box's farthest corner, as `Port` draws it; `plugRadius` gives
 * them as shares of the plug's own radius, as `Cables` draws it.
 */
export const plugPaint = {
  /** The cable, dark, at the very centre. */
  bore: 15,
  boreColour: "#0d0d0f",
  /** The collar round the cable, in the plug's colour darkened to this share. */
  collar: 20,
  collarShade: 70,
  /** The ribs: a dark one this many degrees wide, then a gap, round the boot. */
  rib: 5,
  ribGap: 10,
  ribShade: 0.16,
  /** The light: where it falls, how much white it adds there, how dark the far rim is. */
  lightX: 38,
  lightY: 30,
  lift: 22,
  fall: 38,
  /** In forced colours: the cable, in the text colour, out to here. */
  forcedBore: 22,
} as const;

/** A distance in `plugPaint`, as a share of the plug's radius. */
export const plugRadius = (stop: number) => (stop / 100) * Math.SQRT2;

/** The colour of the cable the plug is on. */
const plugColour = Var.string("plug-colour", { fallback: "#26272b" });
/** How wide the plug is drawn. Its host sets it; 24px if nothing does. */
export const plugSize = Var.string("plug-size", { fallback: "24px" });

const p = plugPaint;
const shaded = (share: number, toward: string) =>
  `color-mix(in srgb, ${plugColour} ${share}%, ${toward})`;

const face = Style.make({
  display: "inline-block",
  flex: "none",
  width: plugSize,
  height: plugSize,
  borderRadius: "50%",
  pointerEvents: "none",
  backgroundImage: [
    `radial-gradient(circle, ${p.boreColour} 0 ${p.bore}%, ${shaded(p.collarShade, "#000")} ${p.bore + 1}% ${p.collar}%, transparent ${p.collar + 1}%)`,
    `repeating-conic-gradient(rgb(0 0 0 / ${p.ribShade}) 0 ${p.rib}deg, transparent ${p.rib}deg ${p.rib + p.ribGap}deg)`,
    `radial-gradient(circle at ${p.lightX}% ${p.lightY}%, ${shaded(100 - p.lift, "#fff")}, ${plugColour} 50%, ${shaded(100 - p.fall, "#000")})`,
  ].join(", "),
}).pipe(
  // A ring round the cable, both in the text colour: system colours alone, so the browser
  // may keep the gradient.
  Style.when(forced, {
    forcedColorAdjust: "none",
    boxSizing: "border-box",
    backgroundImage: `radial-gradient(circle, CanvasText 0 ${p.forcedBore}%, Canvas ${p.forcedBore + 1}%)`,
    border: "max(1px, 0.06em) solid CanvasText",
    boxShadow: "none",
  }),
);

/** A plug seen end-on, as decoration, on a cable of `colour`, any CSS colour. */
export const Plug = <M>(h: Html.H<M>, options: { readonly colour: string }) =>
  h.span
    .attrs({ "aria-hidden": "true", "data-plug": "" })
    .pipe(css(face, Var.bind(plugColour, options.colour)));
