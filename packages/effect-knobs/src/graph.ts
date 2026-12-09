import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Style, Var } from "@pleat/core";
import { css } from "@pleat/ui";

import { given } from "./decide.ts";
import { faces, forced, tokens } from "./skin.ts";
import { recess } from "./bezel.ts";

// The small screen a module draws a curve on: the same recess as the library's other
// gauges, a faint graticule, and a trace in the display's ink that bleeds a little light.
// `EnvelopeCurve` and `ResponseCurve` draw on it.

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** The drawing area inside the screen's margin, in the SVG's own units. */
export const plot = { width: 240, height: 120 } as const;
const margin = 8;

const ink = Var.string("graph-ink", { fallback: `${tokens.accent}` });

const tenth = (value: number) => Math.round(value * 10) / 10 + 0;

/** Points as an SVG path of straight runs, short enough to keep per frame. */
export const pathOf = (points: ReadonlyArray<Point>) =>
  points
    .map((point, i) => `${["L", "M"][Number(i === 0)]}${tenth(point.x)} ${tenth(point.y)}`)
    .join("");

/**
 * The same path closed down to `base`, to shade the area under it. A line that runs off the
 * bottom of the screen needs a base below the screen too, or the shading would be cut off
 * above it.
 */
export const areaOf = (points: ReadonlyArray<Point>, base: number = plot.height) =>
  `${pathOf(points)}L${tenth(points.at(-1)?.x ?? 0)} ${tenth(base)}L${tenth(points[0]?.x ?? 0)} ${tenth(base)}Z`;

const skin = {
  screen: recess.pipe(
    Style.merge(
      Style.make({
        display: "block",
        width: "100%",
        aspectRatio: `${plot.width + margin * 2} / ${plot.height + margin * 2}`,
      }),
    ),
    // In forced colours the glass is the page's own, ruled off by a line in its text.
    Style.when(forced, {
      background: "Canvas",
      border: "1px solid CanvasText",
      boxShadow: "none",
    }),
  ),
  // SVG paint keeps the colours it is given in forced colours, so each part names its own.
  grid: Style.make({ stroke: "rgb(255 255 255 / 0.07)", strokeWidth: "1", fill: "none" }).pipe(
    Style.when(forced, { stroke: "CanvasText", strokeOpacity: "0.25" }),
  ),
  // A grid line that marks something, such as 0 dB: a little brighter than the rest.
  mark: Style.make({ stroke: "rgb(255 255 255 / 0.16)", strokeWidth: "1", fill: "none" }).pipe(
    Style.when(forced, { stroke: "CanvasText", strokeOpacity: "0.5" }),
  ),
  legend: Style.make({
    fill: "rgb(255 255 255 / 0.32)",
    fontFamily: faces.engraved,
    fontSize: "7px",
    letterSpacing: "0.06em",
  }).pipe(Style.when(forced, { fill: "CanvasText" })),
  area: Style.make({ fill: ink, opacity: "0.1", stroke: "none" }).pipe(
    Style.when(forced, { fill: "CanvasText", opacity: "0.12" }),
  ),
  trace: Style.make({
    fill: "none",
    stroke: ink,
    strokeWidth: "1.6",
    strokeLinejoin: "round",
    strokeLinecap: "round",
    filter: `drop-shadow(0 0 2px color-mix(in srgb, ${ink} 70%, transparent))`,
  }).pipe(Style.when(forced, { stroke: "CanvasText", filter: "none" })),
  // What the sound really did, behind what the knobs set: thinner and dimmer.
  echo: Style.make({
    fill: "none",
    stroke: ink,
    strokeWidth: "1",
    opacity: "0.38",
    strokeLinejoin: "round",
  }).pipe(
    // Dashed as well as dim, so it is told from the line in front by more than its strength.
    Style.when(forced, { stroke: "CanvasText", opacity: "0.6", strokeDasharray: "3 2" }),
  ),
  dot: Style.make({
    fill: ink,
    filter: `drop-shadow(0 0 3px ${ink})`,
  }).pipe(
    // Where the envelope is now is what is in hand: the system's highlight.
    Style.when(forced, { fill: "Highlight", filter: "none" }),
  ),
};
export { skin as graphSkin };

/** A grid line across the plot, faint, or a little brighter when it marks something. */
export const gridLine = <M>(
  h: Html.H<M>,
  key: string,
  [x1, y1, x2, y2]: readonly [number, number, number, number],
  marked = false,
) =>
  h.line
    .key(key)
    .attrs({
      x1: String(tenth(x1)),
      y1: String(tenth(y1)),
      x2: String(tenth(x2)),
      y2: String(tenth(y2)),
    })
    .pipe(css([skin.grid, skin.mark][Number(marked)]!));

/** A small legend printed on the screen's glass, such as "1k". */
export const legend = <M>(h: Html.H<M>, key: string, at: Point, text: string) =>
  h.svgText
    .key(key)
    .attrs({ x: String(tenth(at.x)), y: String(tenth(at.y)) })
    .pipe(css(skin.legend))
    .children(text);

/** The screen: one picture to a screen reader, named in words, with what is drawn on it. */
export const graphScreen = <M>(
  h: Html.H<M>,
  options: { readonly name: string; readonly ink?: string | undefined },
  children: View.Children<M, never>,
) =>
  h.svg
    .attrs({
      role: "img",
      "aria-label": options.name,
      viewBox: `${-margin} ${-margin} ${plot.width + margin * 2} ${plot.height + margin * 2}`,
    })
    .pipe(
      css(
        skin.screen,
        given(options.ink, (colour) => Var.bind(ink, colour)),
      ),
    )
    .children(...children);
