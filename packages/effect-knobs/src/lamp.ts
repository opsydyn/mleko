import type { Html } from "effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool, Number as Num, Option } from "effect";

import { present } from "./decide.ts";
import { forced } from "./skin.ts";

// A bit: a lens with a light behind it. It is lit by a level from 0 to 1, so on and off
// are 1 and 0 and anything between glows part way. Unlit, a lens still shows a trace of
// its colour. Every lamp in the library is one of these, in one of the same few colours.

/** The shapes a lamp's lens can have: a round lens, a square segment, a jewel in a bezel. */
export const lampKinds = ["Round", "Segment", "Jewel"] as const;
export type LampKind = (typeof lampKinds)[number];

/** The colours a lamp comes in: one of each, shared by every lamp. */
export const lampColours = ["Green", "Amber", "Red", "White"] as const;
export type LampColour = (typeof lampColours)[number];

const paints: Readonly<Record<LampColour, string>> = {
  Green: "#39e06a",
  Amber: "#ffc53d",
  Red: "#ff3b30",
  White: "#ffffff",
};
/** The CSS colour of a lamp colour, for a part drawn beside a lamp that must match it. */
export const lampPaint = (colour: LampColour) => paints[colour];

/** The lit colour. Set by `colour`; `Led` and `Pilot` still let a caller give their own. */
export const lampInk = Var.string("lamp-ink", { fallback: paints.Red });
const level = Var.number("lamp-level");
/** How wide a lamp is drawn. Its host sets it; the size of the text around it if not. */
export const lampSize = Var.string("lamp-size", { fallback: "1em" });

const lit = When.data("lit");

// Shared by every kind: it is placed and sized by its host, and does nothing when touched.
const lens = Style.make({
  display: "inline-block",
  flex: "none",
  width: lampSize,
  height: lampSize,
  pointerEvents: "none",
}).pipe(
  // In forced colours the browser drops every glow and colour, so a lamp is a ring in the
  // text colour, filled in it when lit, whatever its colour or level.
  Style.when(forced, {
    forcedColorAdjust: "none",
    boxSizing: "border-box",
    background: "Canvas",
    border: "1px solid CanvasText",
    boxShadow: "none",
  }),
  Style.when(When.all(forced, lit), { background: "CanvasText" }),
);

// A share of the ink, more of it the higher the level, over a dark lens.
const mixed = (rest: number, ground: string) =>
  `color-mix(in srgb, ${lampInk} calc(${rest}% + ${level} * ${100 - rest}%), ${ground})`;
const glowing = `color-mix(in srgb, ${lampInk} calc(${level} * 100%), transparent)`;

// A lamp is not lit or dark in an instant. It comes up quickly and goes out more slowly,
// its glow last: a lamp flashed on a beat is seen as a pulse, not a flicker. Only an
// indicator's round lens does it. A meter's segments follow the meter, which falls back at
// its own rate, and a jewel is lit or not.
/** How long a round lamp takes to come up, and to go out, in milliseconds. */
export const lampWarmMs = 40;
export const lampCoolMs = 180;
const fading = (ms: number, easing: string) =>
  `background-color ${ms}ms ${easing}, box-shadow ${ms}ms ${easing}`;

const kinds: Readonly<Record<LampKind, Style.Style>> = {
  // A domed lens: lit, white-hot at the middle and darker at the rim, with a halo.
  Round: lens.pipe(
    Style.merge(
      Style.make({
        borderRadius: "50%",
        background: [
          `radial-gradient(circle at 40% 34%, rgb(255 255 255 / ${level}), transparent 46%)`,
          `radial-gradient(circle, transparent 46%, rgb(0 0 0 / calc(${level} * 0.38)))`,
          mixed(20, "#0b0b0c"),
        ].join(", "),
        boxShadow: [
          `0 0 calc(${level} * 0.7 * ${lampSize}) ${glowing}`,
          `0 0 calc(${level} * 0.2 * ${lampSize}) ${glowing}`,
          `inset 0 1px 1.5px rgb(0 0 0 / calc(0.85 - ${level} * 0.85))`,
          `inset 0 0.5px 0.5px rgb(255 255 255 / calc(${level} * 0.6))`,
          `0 0.5px 0 rgb(255 255 255 / calc(0.16 - ${level} * 0.16))`,
        ].join(", "),
      }),
    ),
    // The time a change takes is the time of the state it is going to.
    Style.when(When.motionSafe, { transition: fading(lampCoolMs, "ease-out") }),
    Style.when(When.all(When.motionSafe, lit), { transition: fading(lampWarmMs, "linear") }),
  ),
  // A flat square lens, as a meter's ladder is made of.
  Segment: lens.pipe(
    Style.merge(
      Style.make({
        borderRadius: "1px",
        background: mixed(16, "#0c0c0d"),
        boxShadow: `0 0 calc(${level} * 5px) ${glowing}`,
      }),
    ),
  ),
  // A faceted jewel in a chrome bezel, as a mains pilot is. It is lit or not: any level
  // above none lights it fully.
  Jewel: lens.pipe(
    Style.merge(
      Style.make({
        borderRadius: "50%",
        backgroundImage: `repeating-conic-gradient(from 0deg, rgb(255 255 255 / 0.1) 0 30deg, rgb(0 0 0 / 0.16) 30deg 60deg), radial-gradient(circle at 42% 36%, color-mix(in srgb, ${lampInk} 42%, #1a1a1c), color-mix(in srgb, ${lampInk} 16%, #060607))`,
        boxShadow:
          "0 0 0 2px #1a1b1d, 0 0 0 3.5px #c9ccd1, 0 0 0 4.5px #55585e, 0 2px 3px 4px rgb(0 0 0 / 0.6)",
      }),
    ),
    Style.when(When.motionSafe, { transition: "box-shadow 60ms linear" }),
    Style.when(lit, {
      backgroundImage: `repeating-conic-gradient(from 0deg, rgb(255 255 255 / 0.22) 0 30deg, rgb(0 0 0 / 0.08) 30deg 60deg), radial-gradient(circle at 42% 36%, #ffffff, ${lampInk} 45%, color-mix(in srgb, ${lampInk} 60%, #000000))`,
      boxShadow: `0 0 0 2px #1a1b1d, 0 0 0 3.5px #c9ccd1, 0 0 0 4.5px #55585e, 0 0 14px 4px ${lampInk}`,
    }),
    // The bezel is kept in forced colours as a heavier ring.
    Style.when(forced, { border: "2px solid CanvasText" }),
    // Lit outranks forced, so the glow and facets are taken off again here.
    Style.when(When.all(forced, lit), { backgroundImage: "none", boxShadow: "none" }),
  ),
};

// Levels are kept to three places, so a redraw at the same level writes the same style.
const levelOf = (value: number) => {
  const finite = Option.getOrElse(Option.filter(Option.some(value), Number.isFinite), () => 0);
  return Math.round(Num.clamp(finite, { minimum: 0, maximum: 1 }) * 1000) / 1000;
};

/**
 * A lamp. `level` is how brightly it is lit, from 0 (dark) to 1. With a `label` it is
 * announced as that label and whether it is on; without one it is decoration beside
 * something that already says so.
 */
export const Lamp = <M>(
  h: Html.H<M>,
  options: {
    readonly kind: LampKind;
    readonly colour: LampColour;
    readonly level: number;
    readonly label?: string | undefined;
  },
) => {
  const at = levelOf(options.level);
  const named = Option.match(Option.fromUndefinedOr(options.label), {
    onNone: () => h.span.attr("aria-hidden", "true"),
    onSome: (label) =>
      h.span.attrs({
        role: "img",
        "aria-label": `${label}, ${Bool.match(at > 0, { onTrue: () => "on", onFalse: () => "off" })}`,
      }),
  });
  return named
    .attrs({ "data-lamp": options.kind, "data-lit": present(at > 0) })
    .pipe(css(kinds[options.kind], Var.bind(lampInk, paints[options.colour]), Var.bind(level, at)));
};
