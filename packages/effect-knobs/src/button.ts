import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Global, Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Match, Option, Schema } from "effect";

import type { Builder } from "./control.ts";
import { given, present, pressing, primary, spelled } from "./decide.ts";
import { forced } from "./skin.ts";
import { Icon, iconNames, type IconName } from "./icons.ts";

// A big transport button: a metal face in a ring of light. It reports when it is
// pressed and when it is let go. What the ring shows, and in what colour, is the
// caller's: lit for running, pulsing for waiting, dark for stopped.
export const ButtonEvent = UiSchema.TaggedEnum({ Pressed: {}, Released: {} });
type ButtonEvent = (typeof ButtonEvent)["Type"];

export const Message = UiSchema.TaggedEnum({ Down: {}, Up: {} });
export type Message = (typeof Message)["Type"];

/**
 * Whether the button is down after `message`, and what to report. Repeats report nothing.
 * A disabled button takes no press, but one held as it was disabled still lets go.
 */
export const step = (down: boolean, message: Message, disabled = false) => {
  const next = Message.match(message, { Down: () => !disabled || down, Up: () => false });
  const events: ReadonlyArray<ButtonEvent> = Match.value({ changed: next !== down, next }).pipe(
    Match.when({ changed: false }, () => []),
    Match.when({ next: true }, () => [ButtonEvent.Pressed()]),
    Match.orElse(() => [ButtonEvent.Released()]),
  );
  return { down: next, events };
};

const ring = Var.string("button-ring", { fallback: "#ff8a3d" });
// The ink a key's legend is printed in: the panel's own, when it gives one.
const ink = Var.string("button-ink", { fallback: "#d4d6d1" });
const breathe = Global.keyframes("effect-knobs-button-pulse", {
  "0%, 100%": { opacity: "0.2" },
  "50%": { opacity: "1" },
});
const pressed = When.data("pressed");
const lit = When.data("lit");
const pulse = When.data("pulse");
const disabled = When.data("disabled");
const part = Style.make({ position: "absolute", borderRadius: "50%", pointerEvents: "none" });
const add = (declarations: Parameters<typeof Style.make>[0]) =>
  Style.merge(Style.make(declarations));
// Out of use, a button is dimmed and takes no press: the cursor says so too.
const resting = Style.when(disabled, { opacity: "0.38", cursor: "default" });
// In forced colours the browser takes every gradient and shadow, which is all a button is
// drawn with: its parts are lines in the user's button colours, and the highlight is what
// is lit or under the finger.
const gone = Style.when(forced, { display: "none" });
const flat = { boxSizing: "border-box", boxShadow: "none", filter: "none" } as const;

const skin = {
  // An icon on the face, sized against the button and not the text.
  engraving: Style.make({ display: "grid", width: "44cqi", height: "44cqi" }),
  root: Style.make({
    appearance: "none",
    border: "0",
    padding: "0",
    margin: "0",
    background: "none",
    position: "relative",
    display: "block",
    width: "100%",
    aspectRatio: "1",
    borderRadius: "50%",
    containerType: "inline-size",
    touchAction: "none",
    userSelect: "none",
    cursor: "pointer",
    outline: "none",
    font: "inherit",
  }).pipe(
    Style.when(When.focusVisible, { outline: "2px solid #ffffff", outlineOffset: "4px" }),
    resting,
  ),
  // The recess the button sits in.
  well: part.pipe(
    add({
      inset: "0",
      background: "#060607",
      boxShadow: "inset 0 1px 3px rgb(0 0 0 / 0.9), 0 0.5px 0 rgb(255 255 255 / 0.14)",
    }),
    gone,
  ),
  // The light the ring throws onto the faceplate round it.
  spill: part.pipe(
    add({ inset: "2%", background: ring, filter: "blur(8cqi)", opacity: "0" }),
    Style.when(When.motionSafe, { transition: "opacity 100ms ease-out" }),
    Style.when(lit, { opacity: "0.55" }),
    Style.when(pressed, { opacity: "0.85" }),
    gone,
  ),
  // The ring itself: a trace of its colour when dark, bright when lit.
  ring: part.pipe(
    add({
      inset: "5%",
      background: `color-mix(in srgb, ${ring} 22%, #101012)`,
      boxShadow: "inset 0 1px 2px rgb(0 0 0 / 0.7)",
    }),
    Style.when(lit, {
      background: `radial-gradient(circle, #ffffff 50%, ${ring} 72%)`,
      boxShadow: `0 0 4cqi ${ring}, inset 0 0 2cqi rgb(255 255 255 / 0.5)`,
    }),
    // A thin ring dark, a band of the highlight lit.
    Style.when(forced, { ...flat, background: "Canvas", border: "1px solid ButtonText" }),
    Style.when(When.all(forced, lit), {
      ...flat,
      forcedColorAdjust: "none",
      background: "Highlight",
      border: "1px solid Highlight",
    }),
  ),
  // A waiting button breathes: the lit ring fading in and out over the dark one.
  glow: part.pipe(
    add({
      inset: "5%",
      background: `radial-gradient(circle, #ffffff 50%, ${ring} 72%)`,
      boxShadow: `0 0 4cqi ${ring}`,
      opacity: "0",
    }),
    Style.when(pulse, { opacity: "1" }),
    Style.when(When.all(pulse, When.motionSafe), {
      animation: `${breathe} 1.1s ease-in-out infinite`,
    }),
    gone,
  ),
  // Brushed metal under light that does not move with the press.
  face: part.pipe(
    add({
      inset: "13%",
      display: "grid",
      placeItems: "center",
      background:
        "conic-gradient(from 25deg, #eceef0, #8b8e95 11%, #dfe1e5 24%, #7b7e85 38%, #eef0f2 50%, #8b8e95 61%, #dfe1e5 74%, #7b7e85 88%, #eceef0)",
      boxShadow:
        "inset 0 0.5px 0 rgb(255 255 255 / 0.8), inset 0 -2cqi 4cqi rgb(0 0 0 / 0.35), 0 2cqi 3cqi -1cqi rgb(0 0 0 / 0.8)",
      color: "#1b1c1f",
      fontFamily: "ui-sans-serif, system-ui, sans-serif",
      fontWeight: "700",
      fontSize: "13cqi",
      letterSpacing: "0.06em",
      textShadow: "0 0.5px 0 rgb(255 255 255 / 0.6)",
    }),
    Style.when(When.motionSafe, { transition: "transform 60ms ease-out" }),
    // Pressed, the face sinks and loses the shadow it stood on.
    Style.when(pressed, {
      transform: "scale(0.965)",
      filter: "brightness(0.9)",
      boxShadow:
        "inset 0 0.5px 0 rgb(255 255 255 / 0.6), inset 0 -1cqi 3cqi rgb(0 0 0 / 0.45), 0 0.5cqi 1cqi -0.5cqi rgb(0 0 0 / 0.9)",
    }),
    Style.when(forced, {
      ...flat,
      background: "ButtonFace",
      color: "ButtonText",
      border: "max(1px, 2.5cqi) solid ButtonText",
      textShadow: "none",
    }),
    Style.when(When.all(forced, pressed), { ...flat, borderColor: "Highlight" }),
  ),
};

// A function key: a moulded cap in a slot, with a lamp along its top edge that the
// round button's ring becomes. It fills the box it is given, which the caller sizes
// with the rest of its panel, and its lamp and legend scale with its height.
const keyPart = Style.make({ position: "absolute", borderRadius: "5px", pointerEvents: "none" });
// Narrower than this, a legend of seven letters at its smallest size fills the cap.
const narrowKey = When.container("(max-width: 52px)");
const lampPart = Style.make({
  position: "absolute",
  top: "13cqh",
  left: "26%",
  right: "26%",
  height: "max(1.5px, 6cqh)",
  borderRadius: "1px",
  pointerEvents: "none",
});
const key = {
  root: Style.make({
    appearance: "none",
    border: "0",
    margin: "0",
    background: "none",
    position: "relative",
    display: "block",
    width: "100%",
    height: "100%",
    // Never smaller than a legend can be read on: the caller's box decides the rest.
    minHeight: "14px",
    padding: "0",
    containerType: "size",
    borderRadius: "6px",
    color: ink,
    touchAction: "none",
    userSelect: "none",
    cursor: "pointer",
    outline: "none",
    font: "inherit",
  }).pipe(
    Style.when(When.focusVisible, { outline: "2px solid #ffffff", outlineOffset: "3px" }),
    resting,
  ),
  well: keyPart.pipe(
    add({
      inset: "0",
      borderRadius: "6px",
      background: "#060607",
      boxShadow: "inset 0 1px 3px rgb(0 0 0 / 0.9), 0 0.5px 0 rgb(255 255 255 / 0.14)",
    }),
    gone,
  ),
  // Dark moulded plastic lit from above, standing a little proud of the slot.
  cap: keyPart.pipe(
    add({
      inset: "2px",
      background: "linear-gradient(180deg, #3a3c41, #16171a)",
      boxShadow:
        "inset 0 0.5px 0 rgb(255 255 255 / 0.4), inset 0 -1px 0 rgb(0 0 0 / 0.5), 0 2px 3px -1px rgb(0 0 0 / 0.8)",
    }),
    Style.when(When.motionSafe, { transition: "transform 60ms ease-out" }),
    Style.when(pressed, {
      transform: "translateY(1px)",
      filter: "brightness(0.88)",
      boxShadow:
        "inset 0 0.5px 0 rgb(255 255 255 / 0.3), inset 0 -1px 0 rgb(0 0 0 / 0.5), 0 0.5px 1px rgb(0 0 0 / 0.9)",
    }),
    Style.when(forced, { ...flat, background: "ButtonFace", border: "1px solid ButtonText" }),
    Style.when(When.all(forced, pressed), { ...flat, border: "2px solid Highlight" }),
  ),
  lamp: lampPart.pipe(
    add({
      background: `color-mix(in srgb, ${ring} 22%, #101012)`,
      boxShadow: "inset 0 0.5px 1px rgb(0 0 0 / 0.8)",
    }),
    Style.when(lit, { background: ring, boxShadow: `0 0 6px ${ring}, 0 0 1px #ffffff` }),
    // Dark, the lamp is not drawn: a line there would read as lit. Lit, it is a bar of the
    // highlight, thick enough to see.
    Style.when(forced, { visibility: "hidden" }),
    Style.when(When.all(forced, lit), {
      visibility: "visible",
      forcedColorAdjust: "none",
      height: "max(3px, 10cqh)",
      background: "Highlight",
      boxShadow: "none",
    }),
  ),
  glow: lampPart.pipe(
    add({ background: ring, boxShadow: `0 0 6px ${ring}`, opacity: "0" }),
    Style.when(pulse, { opacity: "1" }),
    Style.when(When.all(pulse, When.motionSafe), {
      animation: `${breathe} 1.1s ease-in-out infinite`,
    }),
    gone,
  ),
  // Printed below the lamp, as large as the key's height allows.
  legend: Style.make({
    position: "absolute",
    inset: "0",
    paddingTop: "16cqh",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "0.45em",
    color: "inherit",
    fontFamily: "ui-sans-serif, system-ui, sans-serif",
    fontWeight: "700",
    fontSize: "clamp(8px, 36cqh, 11px)",
    lineHeight: "1",
    letterSpacing: "0.08em",
    whiteSpace: "nowrap",
    textShadow: "0 -0.5px 0 rgb(0 0 0 / 0.6)",
    pointerEvents: "none",
  }).pipe(
    // A narrow key sets its legend's letters close, so the word stays inside its cap.
    Style.when(narrowKey, { letterSpacing: "0.02em" }),
    // Drawn as given: the plate the browser lays behind forced text would cut the key's
    // edge where a legend reaches it.
    Style.when(forced, { forcedColorAdjust: "none", color: "ButtonText", textShadow: "none" }),
    Style.when(When.motionSafe, { transition: "transform 60ms ease-out" }),
    Style.when(pressed, { transform: "translateY(1px)" }),
  ),
  engraving: Style.make({ display: "grid", width: "1.4em", height: "1.4em" }),
};

/** A push button's semantics and input, put on a `button` of the caller's. */
export function buttonOn(element: Builder<Message, "button">, label: string, down: boolean) {
  return element
    .attrs({ type: "button", "aria-label": label })
    .attr("data-pressed", present(down))
    .on("pointerdown", ({ button }) => primary(button, Message.Down()), {
      capturePointer: true,
    })
    .on("pointerup", Message.Up())
    .on("pointercancel", Message.Up())
    .on("blur", Message.Up())
    .on("keydown", ({ key }) => pressing(key, Message.Down()), {
      preventDefault: true,
    })
    .on("keyup", ({ key }) => pressing(key, Message.Up()));
}

// What is on the face: the icon if there is one, and the printed legend if not.
const engraved = <M>(h: Html.H<M>, props: { readonly legend: string; readonly icon?: IconName }) =>
  Option.match(Option.fromUndefinedOr(props.icon), {
    onNone: () => props.legend,
    onSome: (name) => h.span.pipe(css(skin.engraving)).children(Icon(h, name)),
  });

// A key has room for both: the icon, then the legend.
const printed = <M>(h: Html.H<M>, props: { readonly legend: string; readonly icon?: IconName }) =>
  Option.match(Option.fromUndefinedOr(props.icon), {
    onNone: () => [props.legend],
    onSome: (name) => [h.span.pipe(css(key.engraving)).children(Icon(h, name)), props.legend],
  });

const shapes = ["Round", "Key"] as const;

const Props = Schema.Struct({
  /** What the button does, for assistive technology. */
  label: Schema.String,
  /** What is engraved on its face, e.g. "CUE". */
  legend: Schema.String,
  /**
   * One of the library's icons. A round button engraves it in place of the legend; a key
   * prints it beside the legend.
   */
  icon: Schema.optionalKey(Schema.Literals(iconNames)),
  /** The colour of the ring of light, or of a key's lamp, as any CSS colour. */
  ring: Schema.String,
  /** The colour a key's legend is printed in, as any CSS colour; a light grey if not given. */
  ink: Schema.optionalKey(Schema.String),
  lit: Schema.Boolean,
  /** Breathes the ring instead, for a state that is waiting on the user. */
  pulse: Schema.optionalKey(Schema.Boolean),
  /**
   * Round, the default, for a big transport button that is as tall as it is wide; Key
   * for a rectangular function key that fills the box it is given, width and height.
   */
  shape: Schema.optionalKey(Schema.Literals(shapes)),
  /** Out of use: dimmed, and it takes no press. */
  disabled: Schema.optionalKey(Schema.Boolean),
  /** For a button that latches, whether it is on: assistive technology hears it as pressed. */
  on: Schema.optionalKey(Schema.Boolean),
  /** For a button that shows and hides a panel: the panel's id, and whether it is open. */
  discloses: Schema.optionalKey(Schema.Struct({ panel: Schema.String, open: Schema.Boolean })),
  /** More words on what it does, shown to the pointer as a tooltip. */
  hint: Schema.optionalKey(Schema.String),
  /** A key on the keyboard that the caller also presses it with, e.g. "H". */
  shortcut: Schema.optionalKey(Schema.String),
});
type Props = typeof Props.Type;

// What the button says beyond its name: whether it is out of use, latched, or showing a
// panel, and what more it offers the pointer and the keyboard.
const described = (element: Builder<Message, "button">, props: Props) =>
  element
    .attr("disabled", present(props.disabled === true))
    .attr("data-disabled", present(props.disabled === true))
    .attr("aria-pressed", given(props.on, spelled))
    .attr("aria-controls", props.discloses?.panel)
    .attr("aria-expanded", given(props.discloses?.open, spelled))
    .attr("title", props.hint)
    .attr("aria-keyshortcuts", props.shortcut);

const round = <M>(h: Html.H<M>, props: Props, held: "" | undefined) => {
  const glowing = present(props.lit);
  return [
    h.span.pipe(css(skin.well)),
    h.span.attr("data-lit", glowing).attr("data-pressed", held).pipe(css(skin.spill)),
    h.span.attr("data-lit", glowing).pipe(css(skin.ring)),
    h.span.attr("data-pulse", present(props.pulse === true)).pipe(css(skin.glow)),
    h.span.attr("data-pressed", held).pipe(css(skin.face)).children(engraved(h, props)),
  ];
};

const keyFace = <M>(h: Html.H<M>, props: Props, held: "" | undefined) => [
  h.span.pipe(css(key.well)),
  h.span.attr("data-pressed", held).pipe(css(key.cap)),
  h.span.attr("data-lit", present(props.lit)).pipe(css(key.lamp)),
  h.span.attr("data-pulse", present(props.pulse === true)).pipe(css(key.glow)),
  h.span
    .attr("data-pressed", held)
    .pipe(css(key.legend))
    .children(...printed(h, props)),
];

// The panel's ink for a key's legend, bound only when the caller gives one.
const inked = (value: string | undefined) =>
  Option.match(Option.fromUndefinedOr(value), {
    onNone: () => [],
    onSome: (colour) => [Var.bind(ink, colour)],
  });

// The shape's own frame and the parts drawn in it.
const drawn = <M>(h: Html.H<M>, props: Props, held: "" | undefined) =>
  Match.value(props.shape ?? "Round").pipe(
    Match.when("Key", () => ({ frame: key.root, parts: keyFace(h, props, held) })),
    Match.orElse(() => ({ frame: skin.root, parts: round(h, props, held) })),
  );

export const PushButton = Html.component({
  name: "PushButton",
  props: Props,
  message: Message,
  events: ButtonEvent,
  model: Schema.Boolean,
}).make({
  init: () => false,
  update: ($, message) => {
    const next = step($.model, message, $.props.disabled === true);
    return $.set(next.down).emit(...next.events);
  },
  view: (h, down) => {
    // A button disabled while it was held is drawn let go: it is out of the hand's reach.
    const held = down && h.props.disabled !== true;
    const shape = drawn(h, h.props, present(held));
    return described(buttonOn(h.button, h.props.label, held), h.props)
      .attr("data-shape", h.props.shape ?? "Round")
      .attr("data-lit", present(h.props.lit))
      .attr("data-pulse", present(h.props.pulse === true))
      .pipe(css(shape.frame, Var.bind(ring, h.props.ring), ...inked(h.props.ink)))
      .children(...shape.parts);
  },
});
