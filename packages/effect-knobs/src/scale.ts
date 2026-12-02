import type { Html } from "effect/ui/html";
import { Style, Var } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool, Option } from "effect";

import { round } from "./control.ts";
import { toPosition, toValue, type Range } from "./motion.ts";
import { surface } from "./surface.ts";

// The scale printed round a knob: a tick at each marked value, and a number at those
// that have one. It is printing on the panel, so it takes the panel's ink.

export interface Mark {
  readonly value: number;
  /** Printed beside the tick. A mark without one is a plain tick. */
  readonly label?: string;
}

// A knob turns through this many degrees, centred on straight up.
const sweep = 270;

/** The angle, in degrees clockwise from straight up, at which a knob reads `value`. */
export const markAngle = (range: Range, value: number) => (toPosition(range, value) - 0.5) * sweep;

/**
 * `count` marks spaced evenly round the dial from the bottom of the range to the top. On
 * a Log knob that is evenly in ratio, so each mark is the same turn from the last.
 */
export function scaleMarks(
  range: Range,
  count: number,
  format?: (value: number) => string,
): ReadonlyArray<Mark> {
  return Array.from({ length: Math.max(1, Math.round(count)) }, (_, index) => {
    const position = Bool.match(count <= 1, {
      onTrue: () => 0,
      onFalse: () => index / (count - 1),
    });
    // Trimmed, so a mark meant to be 2000 is not 1999.9999999998.
    const value = Number(toValue(range, position).toPrecision(12));
    return Option.match(Option.fromUndefinedOr(format), {
      onNone: (): Mark => ({ value }),
      onSome: (print): Mark => ({ value, label: print(value) }),
    });
  });
}

const angle = Var.number("scale-angle");
// How far in from the edge the knob itself sits, to leave room for its scale.
export const scaleInset = "21%";

const layer = Style.make({ position: "absolute", inset: "0", pointerEvents: "none" });
// Each mark is on a spoke turned to its angle, with its number set upright again.
const spoke = Style.make({
  position: "absolute",
  inset: "0",
  transform: `rotate(calc(${angle} * 1deg))`,
});
const tick = Style.make({
  position: "absolute",
  left: "49.4%",
  top: "12%",
  width: "1.2%",
  height: "6%",
  borderRadius: "999px",
  background: surface.inkDim,
});
// A numbered mark is drawn a little longer, as the major divisions on a dial are.
const major = Style.make({ top: "10.5%", height: "7.5%", background: surface.ink });
const number = Style.make({
  position: "absolute",
  left: "50%",
  top: "0",
  transform: `translateX(-50%) rotate(calc(${angle} * -1deg))`,
  fontFamily: "ui-sans-serif, system-ui, sans-serif",
  fontSize: "7.5cqi",
  lineHeight: "1",
  whiteSpace: "nowrap",
  color: surface.inkDim,
});

/** The printed scale for a knob with this range. It is decoration: the knob speaks its own value. */
export const Scale = <M>(h: Html.H<M>, range: Range, marks: ReadonlyArray<Mark>) =>
  h.div
    .attrs({ "aria-hidden": "true", "data-scale": "" })
    .pipe(css(layer))
    .children(
      marks.map((mark, index) =>
        h.div
          .key(`${index}`)
          .attr("data-mark", "")
          .pipe(css(spoke, Var.bind(angle, round(markAngle(range, mark.value)))))
          .children(
            h.span.pipe(css(tick, mark.label !== undefined && major)),
            mark.label !== undefined && h.span.pipe(css(number)).children(mark.label),
          ),
      ),
    );
