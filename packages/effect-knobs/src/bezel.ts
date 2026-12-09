import type { Html } from "effect/ui/html";
import { Style, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool } from "effect";

import { present } from "./decide.ts";
import { forced } from "./skin.ts";
import { surface } from "./surface.ts";

// A bit: the bezel round a display or gauge, a bevel cut at an angle into the panel with
// a dark well behind it, glazed or not. The displays draw their well with `recess`; any
// other content is set into a panel with `Bezel`.

/** The kinds of bezel: an open well, or one with a pane of glass over it. */
export const bezelKinds = ["Plain", "Glazed"] as const;
export type BezelKind = (typeof bezelKinds)[number];

const plain = { backgroundImage: "none", boxShadow: "none" } as const;

/**
 * The recess a gauge sits in: dark glass behind the panel, shadowed under its top edge.
 * The displays use it themselves, and `Inset` gives it to anything else.
 */
export const recess = Style.make({
  borderRadius: "8px",
  background: "linear-gradient(180deg, #0b1211, #050908)",
  boxShadow:
    "inset 0 1px 4px rgb(0 0 0 / 0.9), inset 0 0 0 1px rgb(255 255 255 / 0.04), 0 0.5px 0 rgb(255 255 255 / 0.12)",
});
// The bevel that frames an inset, cut at an angle into the panel round it.
const inset = Style.make({
  position: "relative",
  display: "grid",
  padding: "5px",
  borderRadius: "11px",
  backgroundImage: `linear-gradient(160deg, ${surface.shade}, ${surface.lit})`,
  boxShadow: "inset 0 1px 2px rgb(0 0 0 / 0.6), 0 1px 0 rgb(255 255 255 / 0.08)",
}).pipe(Style.when(forced, { ...plain, border: "1px solid CanvasText" }));
// A pane of glass over the well, catching the light in one corner.
const glazed = Style.make({}).pipe(
  Style.when(When.after, {
    content: '""',
    position: "absolute",
    inset: "5px",
    borderRadius: "8px",
    background:
      "linear-gradient(155deg, rgb(255 255 255 / 0.13), rgb(255 255 255 / 0.02) 28%, transparent 46%)",
    pointerEvents: "none",
  }),
);

/**
 * A bezel: a bevelled well for a gauge, so it reads as set behind the panel. Put the gauge
 * in it. It is drawn round what it holds and says nothing itself.
 */
export const Bezel = <M>(h: Html.H<M>, options: { readonly kind: BezelKind }) =>
  h.div
    .attrs({ "data-bezel": options.kind, "data-surface-inset": "" })
    .attr("data-surface-glazed", present(options.kind === "Glazed"))
    .pipe(css(inset, options.kind === "Glazed" && glazed));

/** A bevelled well for a gauge, so it reads as set behind the panel: a `Bezel`. */
export const Inset = <M>(h: Html.H<M>, options: { readonly glazed?: boolean | undefined }) =>
  Bezel(h, {
    kind: Bool.match(options.glazed === true, { onTrue: () => "Glazed", onFalse: () => "Plain" }),
  });
