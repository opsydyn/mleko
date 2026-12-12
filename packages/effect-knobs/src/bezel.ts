import type { Html } from "effect/ui/html";
import { Global, Style, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool } from "effect";

import { present } from "./decide.ts";
import { forced } from "./skin.ts";
import { surface } from "./surface.ts";

// A bit: the bezel round a display or gauge, a bevel cut at an angle into the panel with
// a dark well behind it, glazed or not; or the deep cabinet of an old television, its
// speaker grille under the screen and a sheen on its curved glass. The displays draw their well with `recess`; any
// other content is set into a panel with `Bezel`.

/**
 * The kinds of bezel: an open well, one with a pane of glass over it, or a television's
 * cabinet. Every kind is the same element, so changing kind never rebuilds what it holds.
 */
export const bezelKinds = ["Plain", "Glazed", "Cathode"] as const;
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
// A screen that has just been given its picture strikes: the glass over it is washed with
// light for a moment as the tube or the backlight comes up, and clears.
const lit = When.data("lit");
const strike = Global.keyframes("effect-knobs-screen-strike", {
  from: { backgroundColor: "rgb(255 255 255 / 0.3)" },
  to: { backgroundColor: "rgb(255 255 255 / 0)" },
});
/** How long a screen's glass takes to clear after it strikes, in milliseconds. */
export const strikeMs = 420;
const striking = { animation: `${strike} ${strikeMs}ms ease-out` } as const;
// What the light does on a pane of glass: caught in one corner, and shadowed under the
// frame's edge all round. It is drawn over what the pane covers, a picture in a layer of
// its own included, and under anything set above that.
const sheen =
  "linear-gradient(155deg, rgb(255 255 255 / 0.13), rgb(255 255 255 / 0.02) 28%, transparent 46%)";
const edge = "inset 0 0 0 1px rgb(255 255 255 / 0.05), inset 0 2px 6px rgb(0 0 0 / 0.5)";
// A pane of glass over the well.
const glazed = Style.make({}).pipe(
  Style.when(When.after, {
    content: '""',
    position: "absolute",
    inset: "5px",
    zIndex: "1",
    borderRadius: "8px",
    backgroundImage: sheen,
    boxShadow: edge,
    pointerEvents: "none",
  }),
  Style.when(When.all(When.motionSafe, lit, When.after), striking),
  // With colours forced nothing lies over what the well holds.
  Style.when(When.all(forced, When.after), { display: "none" }),
);
const pane = Style.make({
  position: "absolute",
  inset: "0",
  zIndex: "1",
  borderRadius: "inherit",
  backgroundImage: sheen,
  boxShadow: edge,
  pointerEvents: "none",
}).pipe(
  Style.when(When.all(When.motionSafe, lit), striking),
  Style.when(forced, { display: "none" }),
);
/**
 * A pane of glass alone, for a screen that has a frame of its own: laid over it, catching
 * the light as a glazed bezel's does. `lit` is whether the screen has a picture: the glass
 * strikes as it gets one. It fills the positioned element it is put in.
 */
export const Pane = <M>(h: Html.H<M>, options: { readonly lit?: boolean | undefined }) =>
  h.span
    .attrs({ "aria-hidden": "true", "data-pane": "" })
    .attr("data-lit", present(options.lit === true))
    .pipe(css(pane));

// A television's cabinet: deep moulded plastic, thick below the screen for the speaker,
// whose grille is a band of slots cut into it.
const cathode = Style.make({
  padding: "14px 14px 30px",
  borderRadius: "20px",
  backgroundImage: [
    "repeating-linear-gradient(90deg, rgb(0 0 0 / 0.55) 0 2px, transparent 2px 5px)",
    "linear-gradient(180deg, #2b2622, #171412 70%, #0f0d0b)",
  ].join(", "),
  backgroundSize: "40% 9px, 100% 100%",
  backgroundPosition: "50% calc(100% - 11px), 0 0",
  backgroundRepeat: "no-repeat",
  boxShadow: [
    "inset 0 2px 1px rgb(255 255 255 / 0.1)",
    "inset 0 -3px 6px rgb(0 0 0 / 0.7)",
    "0 6px 14px rgb(0 0 0 / 0.55)",
  ].join(", "),
}).pipe(
  Style.when(When.after, {
    content: '""',
    position: "absolute",
    inset: "14px 14px 30px",
    borderRadius: "26px / 34px",
    zIndex: "1",
    backgroundImage:
      "radial-gradient(120% 90% at 30% 18%, rgb(255 255 255 / 0.16), rgb(255 255 255 / 0.03) 35%, transparent 55%)",
    boxShadow: "inset 0 0 22px 6px rgb(0 0 0 / 0.75)",
    pointerEvents: "none",
  }),
  Style.when(When.all(When.motionSafe, lit, When.after), striking),
  Style.when(forced, { ...plain, padding: "5px", borderRadius: "11px" }),
  Style.when(When.all(forced, When.after), { display: "none" }),
);

/**
 * A bezel: a bevelled well for a gauge, so it reads as set behind the panel. Put the gauge
 * in it. It is drawn round what it holds and says nothing itself.
 */
export const Bezel = <M>(
  h: Html.H<M>,
  options: {
    readonly kind: BezelKind;
    /** Whether the screen it holds has a picture: its glass strikes as it gets one. */
    readonly lit?: boolean | undefined;
  },
) =>
  h.div
    .attrs({ "data-bezel": options.kind, "data-surface-inset": "" })
    .attr("data-surface-glazed", present(options.kind === "Glazed"))
    .attr("data-lit", present(options.lit === true))
    .pipe(css(inset, options.kind === "Glazed" && glazed, options.kind === "Cathode" && cathode));

/** A bevelled well for a gauge, so it reads as set behind the panel: a `Bezel`. */
export const Inset = <M>(h: Html.H<M>, options: { readonly glazed?: boolean | undefined }) =>
  Bezel(h, {
    kind: Bool.match(options.glazed === true, { onTrue: () => "Glazed", onFalse: () => "Plain" }),
  });
