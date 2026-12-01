import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Global, Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Match, Option, Schema } from "effect";

import type { Builder } from "./control.ts";
import { present, pressing, primary } from "./decide.ts";
import { Icon, iconNames, type IconName } from "./icons.ts";

// A big transport button: a metal face in a ring of light. It reports when it is
// pressed and when it is let go. What the ring shows, and in what colour, is the
// caller's: lit for running, pulsing for waiting, dark for stopped.
export const ButtonEvent = UiSchema.TaggedEnum({ Pressed: {}, Released: {} });
type ButtonEvent = (typeof ButtonEvent)["Type"];

export const Message = UiSchema.TaggedEnum({ Down: {}, Up: {} });
export type Message = (typeof Message)["Type"];

/** Whether the button is down after `message`, and what to report. Repeats report nothing. */
export const step = (down: boolean, message: Message) => {
  const next = Message.match(message, { Down: () => true, Up: () => false });
  const events: ReadonlyArray<ButtonEvent> = Match.value({ changed: next !== down, next }).pipe(
    Match.when({ changed: false }, () => []),
    Match.when({ next: true }, () => [ButtonEvent.Pressed()]),
    Match.orElse(() => [ButtonEvent.Released()]),
  );
  return { down: next, events };
};

const ring = Var.string("button-ring", { fallback: "#ff8a3d" });
const breathe = Global.keyframes("effect-knobs-button-pulse", {
  "0%, 100%": { opacity: "0.2" },
  "50%": { opacity: "1" },
});
const pressed = When.data("pressed");
const lit = When.data("lit");
const pulse = When.data("pulse");
const part = Style.make({ position: "absolute", borderRadius: "50%", pointerEvents: "none" });
const add = (declarations: Parameters<typeof Style.make>[0]) =>
  Style.merge(Style.make(declarations));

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
  }).pipe(Style.when(When.focusVisible, { outline: "2px solid #ffffff", outlineOffset: "4px" })),
  // The recess the button sits in.
  well: part.pipe(
    add({
      inset: "0",
      background: "#060607",
      boxShadow: "inset 0 1px 3px rgb(0 0 0 / 0.9), 0 0.5px 0 rgb(255 255 255 / 0.14)",
    }),
  ),
  // The light the ring throws onto the faceplate round it.
  spill: part.pipe(
    add({ inset: "2%", background: ring, filter: "blur(8cqi)", opacity: "0" }),
    Style.when(When.motionSafe, { transition: "opacity 100ms ease-out" }),
    Style.when(lit, { opacity: "0.55" }),
    Style.when(pressed, { opacity: "0.85" }),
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
  ),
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

export const PushButton = Html.component({
  name: "PushButton",
  props: Schema.Struct({
    /** What the button does, for assistive technology. */
    label: Schema.String,
    /** What is engraved on its face, e.g. "CUE". */
    legend: Schema.String,
    /** One of the library's icons, engraved on the face in place of the legend. */
    icon: Schema.optionalKey(Schema.Literals(iconNames)),
    /** The colour of the ring of light, as any CSS colour. */
    ring: Schema.String,
    lit: Schema.Boolean,
    /** Breathes the ring instead, for a state that is waiting on the user. */
    pulse: Schema.optionalKey(Schema.Boolean),
  }),
  message: Message,
  events: ButtonEvent,
  model: Schema.Boolean,
}).make({
  init: () => false,
  update: ($, message) => {
    const next = step($.model, message);
    return $.set(next.down).emit(...next.events);
  },
  view: (h, down) => {
    const { lit: isLit, pulse: pulses } = h.props;
    const held = present(down);
    const glowing = present(isLit);
    return buttonOn(h.button, h.props.label, down)
      .attr("data-lit", glowing)
      .attr("data-pulse", present(pulses === true))
      .pipe(css(skin.root, Var.bind(ring, h.props.ring)))
      .children(
        h.span.pipe(css(skin.well)),
        h.span.attr("data-lit", glowing).attr("data-pressed", held).pipe(css(skin.spill)),
        h.span.attr("data-lit", glowing).pipe(css(skin.ring)),
        h.span.attr("data-pulse", present(pulses === true)).pipe(css(skin.glow)),
        h.span.attr("data-pressed", held).pipe(css(skin.face)).children(engraved(h, h.props)),
      );
  },
});
