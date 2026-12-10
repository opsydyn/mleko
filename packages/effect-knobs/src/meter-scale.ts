import type { Html } from "effect/ui/html";
import { Style, Var } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool } from "effect";

import type { Orientation } from "./control.ts";
import { meterTravel } from "./meter.ts";
import { forced } from "./skin.ts";
import { surface } from "./surface.ts";

// The scale printed beside a level meter: its figures in decibels, each at the height its
// level lights the ladder to. It is printing on the panel, so it takes the panel's ink,
// and says nothing to assistive technology: the meter gives its own reading.

/** The figures most mixers print: wide apart where it is quiet, close together near full scale. */
export const meterMarks: ReadonlyArray<number> = [-40, -30, -20, -10, -6, -3, 0];

/** Where `decibels` falls along a meter, from 0 at the bottom of its scale to 1 at full scale. */
export const markTravel = (decibels: number) => meterTravel(Math.pow(10, decibels / 20));

/** A figure as printed: full scale is a bare 0, and a level below it drops its sign. */
export const markText = (decibels: number) => String(Math.abs(Math.round(decibels)));

const at = Var.number("meter-mark-at");
// As long as its meter, and as wide as its figures; a meter's ladder is inset by 3px at
// each end, so the scale's ends are too.
const strips = {
  Vertical: Style.make({ position: "relative", height: "100%", width: "2.2em", margin: "3px 0" }),
  Horizontal: Style.make({ position: "relative", width: "100%", height: "1.2em", margin: "0 3px" }),
};
const figure = Style.make({
  position: "absolute",
  fontFamily: "ui-monospace, monospace",
  fontSize: "0.62em",
  lineHeight: "1",
  letterSpacing: "0",
  color: surface.inkDim,
  whiteSpace: "nowrap",
  pointerEvents: "none",
}).pipe(Style.when(forced, { color: "CanvasText" }));
// Each figure is centred on its level along the meter.
const places = {
  Vertical: Style.make({
    left: "0",
    right: "0",
    textAlign: "center",
    bottom: `calc(${at} * 100%)`,
    transform: "translateY(50%)",
  }),
  Horizontal: Style.make({
    top: "0",
    left: `calc(${at} * 100%)`,
    transform: "translateX(-50%)",
  }),
};
// Full scale is where the red begins, and is printed in it.
const hot = Style.make({ color: "#ff6a5c" }).pipe(Style.when(forced, { color: "CanvasText" }));

export const MeterScale = <M>(
  h: Html.H<M>,
  options: {
    readonly orientation: Orientation;
    /** The levels to print, in decibels below full scale. `meterMarks` if not given. */
    readonly marks?: ReadonlyArray<number> | undefined;
  },
) =>
  h.div
    .attr("aria-hidden", "true")
    .attr("data-meter-scale", options.orientation)
    .pipe(css(strips[options.orientation]))
    .children(
      (options.marks ?? meterMarks).map((decibels) =>
        h.span
          .key(String(decibels))
          .pipe(
            css(
              figure,
              places[options.orientation],
              Var.bind(at, Math.round(markTravel(decibels) * 1000) / 1000),
              ...Bool.match(decibels >= 0, { onTrue: () => [hot], onFalse: () => [] }),
            ),
          )
          .children(markText(decibels)),
      ),
    );
