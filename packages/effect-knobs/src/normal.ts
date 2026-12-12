import type { Html } from "effect/ui/html";
import { Style, When } from "@pleat/core";
import { Match } from "effect";
import { css } from "@pleat/ui";

import { forced } from "./skin.ts";

// A bit: a normalling line, printed on a panel from a socket towards the socket it takes
// its signal from when nothing is plugged in, as on hardware. It fills its host, which
// spans the gap between the two, and ends in an arrowhead at the socket it feeds. The
// patch list says which sockets are normalled; the line only shows it, so it is not read.

/** Which way the signal runs: towards the socket the line points at. */
export const normalDirections = ["Right", "Left", "Down", "Up"] as const;
export type NormalDirection = (typeof normalDirections)[number];

// Printed in the panel's ink, as legends are, a little fainter.
const ink = "color-mix(in srgb, currentColor 55%, transparent)";
const head = "6px";
const half = "3px";
const weight = "1.5px";

const line = Style.make({
  position: "relative",
  display: "block",
  flex: "none",
  minWidth: head,
  minHeight: head,
  pointerEvents: "none",
}).pipe(
  Style.when(When.before, { content: '""', position: "absolute", background: ink }),
  Style.when(When.after, { content: '""', position: "absolute", background: ink }),
  Style.when(When.all(forced, When.before), {
    forcedColorAdjust: "none",
    background: "CanvasText",
  }),
  Style.when(When.all(forced, When.after), { forcedColorAdjust: "none", background: "CanvasText" }),
);

const opposite = { left: "right", right: "left", top: "bottom", bottom: "top" } as const;

// The shaft along the middle, stopping short of the head; the head, a solid triangle.
const across = (from: "left" | "right") => {
  const to = opposite[from];
  return Style.make({}).pipe(
    Style.when(When.before, {
      top: `calc(50% - ${weight} / 2)`,
      height: weight,
      [from]: "0",
      [to]: `calc(${head} - 1px)`,
    }),
    Style.when(When.after, {
      top: `calc(50% - ${half})`,
      [to]: "0",
      width: head,
      height: head,
    }),
  );
};
const along = (from: "top" | "bottom") => {
  const to = opposite[from];
  return Style.make({}).pipe(
    Style.when(When.before, {
      left: `calc(50% - ${weight} / 2)`,
      width: weight,
      [from]: "0",
      [to]: `calc(${head} - 1px)`,
    }),
    Style.when(When.after, {
      left: `calc(50% - ${half})`,
      [to]: "0",
      width: head,
      height: head,
    }),
  );
};
const directions: Readonly<Record<NormalDirection, Style.Style>> = {
  Right: across("left").pipe(
    Style.when(When.after, { clipPath: "polygon(0 0, 100% 50%, 0 100%)" }),
  ),
  Left: across("right").pipe(
    Style.when(When.after, { clipPath: "polygon(100% 0, 0 50%, 100% 100%)" }),
  ),
  Down: along("top").pipe(Style.when(When.after, { clipPath: "polygon(0 0, 100% 0, 50% 100%)" })),
  Up: along("bottom").pipe(
    Style.when(When.after, { clipPath: "polygon(0 100%, 100% 100%, 50% 0)" }),
  ),
};

/** Where a module sits in a rack: its row, and its place along it. */
export interface RackPlace {
  readonly row: number;
  readonly index: number;
}

/**
 * Which way a normalling line beside a socket points: in from where the socket it takes
 * its default from sits, so it points along the signal. A row above is up, a row below
 * down; along a row, the side the source is on.
 */
export const normalTowards = (source: RackPlace, socket: RackPlace): NormalDirection =>
  Match.value({
    rows: Math.sign(socket.row - source.row),
    along: socket.index > source.index,
  }).pipe(
    Match.when({ rows: 1 }, () => "Down" as const),
    Match.when({ rows: -1 }, () => "Up" as const),
    Match.when({ along: true }, () => "Right" as const),
    Match.orElse(() => "Left" as const),
  );

/** A normalling line pointing `direction`, towards the socket it feeds, as decoration. */
export const Normal = <M>(h: Html.H<M>, options: { readonly direction: NormalDirection }) =>
  h.span
    .attrs({ "aria-hidden": "true", "data-normal": options.direction })
    .pipe(css(line, directions[options.direction]));
