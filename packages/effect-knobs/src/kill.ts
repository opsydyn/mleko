import { UiSchema } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Schema } from "effect";

import { round, type Builder, type Div } from "./control.ts";
import { atRest, spring } from "./motion.ts";
import { tokens } from "./skin.ts";

// A momentary kill switch under an opaque guard. Opening the guard never fires the
// switch: it takes a second, separate press, and the kill lasts only while that
// press is held. What is killed is the caller's business.
export const KillEvent = UiSchema.TaggedEnum({
  Armed: { armed: Schema.Boolean },
  Killed: { killed: Schema.Boolean },
});
type KillEvent = (typeof KillEvent)["Type"];

export const Message = UiSchema.TaggedEnum({
  CoverPressed: {},
  SwitchDown: {},
  SwitchUp: {},
  // Escape, or focus leaving the control.
  Dismissed: {},
  Frame: { delta: Schema.Number },
  Motion: { reduced: Schema.Boolean },
});
export type Message = (typeof Message)["Type"];

export const Model = Schema.Struct({
  armed: Schema.Boolean,
  pressed: Schema.Boolean,
  // How long the open guard has been left alone, in milliseconds.
  idle: Schema.Number,
  // How far the cover is lifted, 0 shut to 1 open, and how fast it is swinging.
  lift: Schema.Number,
  velocity: Schema.Number,
  reducedMotion: Schema.Boolean,
});
export type Model = (typeof Model)["Type"];

// An open guard left untouched this long closes itself, so it is never left armed.
export const autoCloseMs = 4000;
const reducedMotion = "(prefers-reduced-motion: reduce)";

export const init = (): Model => ({
  armed: false,
  pressed: false,
  idle: 0,
  lift: 0,
  velocity: 0,
  reducedMotion: false,
});

export interface Step {
  readonly model: Model;
  readonly events: ReadonlyArray<KillEvent>;
}

// The guard closes. A switch still held under it is released first.
const disarm = (model: Model): Step => ({
  model: { ...model, armed: false, pressed: false, idle: 0 },
  events: [
    ...(model.pressed ? [KillEvent.Killed({ killed: false })] : []),
    KillEvent.Armed({ armed: false }),
  ],
});

// A latching switch stays thrown until it is pressed again, so whether it is thrown is
// the caller's to hold and to pass back in.
export interface Latch {
  readonly killed: boolean;
}

// The guard closes on a latching switch, which switches it off, as a real guard does.
const closeLatch = (model: Model, latch: Latch): Step => ({
  model: { ...model, armed: false, pressed: false, idle: 0 },
  events: [
    ...(latch.killed ? [KillEvent.Killed({ killed: false })] : []),
    KillEvent.Armed({ armed: false }),
  ],
});

/** `latch` is given for a latching switch and left out for a momentary one. */
export function step(model: Model, message: Message, latch?: Latch): Step {
  switch (message._tag) {
    case "CoverPressed":
      return model.armed
        ? latch === undefined
          ? disarm(model)
          : closeLatch(model, latch)
        : {
            model: { ...model, armed: true, idle: 0 },
            events: [KillEvent.Armed({ armed: true })],
          };
    case "SwitchDown":
      return !model.armed || model.pressed
        ? { model, events: [] }
        : {
            model: { ...model, pressed: true, idle: 0 },
            // A momentary switch kills; a latching one flips whatever it was.
            events: [KillEvent.Killed({ killed: latch === undefined ? true : !latch.killed })],
          };
    case "SwitchUp":
      return model.pressed
        ? {
            model: { ...model, pressed: false, idle: 0 },
            // Letting go ends a momentary kill and leaves a latch as it is.
            events: latch === undefined ? [KillEvent.Killed({ killed: false })] : [],
          }
        : { model, events: [] };
    case "Dismissed":
      // Escape and a wandering focus must not undo a kill that was thrown on purpose.
      if (!model.armed || latch?.killed) return { model, events: [] };
      return latch === undefined ? disarm(model) : closeLatch(model, latch);
    case "Frame": {
      const target = model.armed ? 1 : 0;
      const swing = model.reducedMotion
        ? { position: target, velocity: 0 }
        : spring({ position: model.lift, velocity: model.velocity }, target, message.delta);
      const moved = { ...model, lift: swing.position, velocity: swing.velocity };
      // The guard stays open over a held switch or a thrown latch.
      if (!model.armed || model.pressed || latch?.killed) return { model: moved, events: [] };
      // Waiting is measured in real time, so a slow frame counts in full.
      const idle = model.idle + Math.max(message.delta, 0);
      if (idle < autoCloseMs) return { model: { ...moved, idle }, events: [] };
      return latch === undefined ? disarm(moved) : closeLatch(moved, latch);
    }
    case "Motion":
      return { model: { ...model, reducedMotion: message.reduced }, events: [] };
  }
}

// Frames are needed while the cover is swinging or an open guard is counting down. A
// guard held open by a thrown latch is doing neither.
const animating = (model: Model, latch?: Latch) =>
  (model.armed && !latch?.killed) ||
  !atRest({ position: model.lift, velocity: model.velocity }, model.armed ? 1 : 0);

const lift = Var.number("kill-lift");
const pressed = When.data("pressed");
const hazard = (size: string) =>
  `repeating-linear-gradient(135deg, #e6b422 0 ${size}, #151515 ${size} calc(${size} * 2))`;
const plain = Style.make({
  appearance: "none",
  border: "0",
  padding: "0",
  margin: "0",
  font: "inherit",
  color: "inherit",
  cursor: "pointer",
  outline: "none",
});

const skin = {
  root: Style.make({
    position: "relative",
    display: "block",
    width: "100%",
    aspectRatio: "4 / 5",
    containerType: "inline-size",
    // The cover swings toward the viewer, so the control needs depth to swing in.
    perspective: "160cqi",
    userSelect: "none",
  }),
  // The bay under the guard, edged in hazard stripes that only show once it is open.
  bay: Style.make({
    position: "absolute",
    inset: "0",
    borderRadius: "10%",
    background: hazard("5cqi"),
    boxShadow: "inset 0 1px 3px rgb(0 0 0 / 0.9), 0 0.5px 0 rgb(255 255 255 / 0.12)",
  }),
  floor: Style.make({
    position: "absolute",
    inset: "7%",
    borderRadius: "8%",
    background: "radial-gradient(circle at 50% 40%, #1b1c1f, #0a0a0b)",
    boxShadow: "inset 0 1px 4px rgb(0 0 0 / 0.9)",
  }).pipe(
    Style.when(When.motionSafe, { transition: "background 80ms ease-out" }),
    // The bay floods red while the kill is held.
    Style.when(pressed, { background: "radial-gradient(circle at 50% 40%, #5a0d0d, #1a0505)" }),
  ),
  switch: plain.pipe(
    Style.merge(
      Style.make({
        position: "absolute",
        left: "22%",
        top: "26%",
        width: "56%",
        aspectRatio: "1",
        borderRadius: "50%",
        background: "radial-gradient(circle at 50% 30%, #ff9a90, #e21f1f 46%, #6f0a0a)",
        boxShadow:
          "0 3cqi 4cqi -1cqi rgb(0 0 0 / 0.85), inset 0 0.5px 0 rgb(255 255 255 / 0.55), inset 0 -3cqi 6cqi rgb(0 0 0 / 0.35), 0 0 9cqi rgb(255 40 40 / 0.45)",
      }),
    ),
    Style.when(When.motionSafe, { transition: "transform 60ms ease-out" }),
    Style.when(When.focusVisible, { outline: "2px solid #ffffff", outlineOffset: "3px" }),
    Style.when(pressed, {
      transform: "translateY(1.6cqi) scale(0.965)",
      filter: "brightness(1.3)",
      boxShadow:
        "0 1cqi 1.5cqi -0.5cqi rgb(0 0 0 / 0.9), inset 0 0.5px 0 rgb(255 255 255 / 0.5), inset 0 -2cqi 5cqi rgb(0 0 0 / 0.3), 0 0 16cqi rgb(255 60 60 / 0.95)",
    }),
  ),
  // Opaque: nothing of the switch shows through. Hinged along its top edge.
  cover: plain.pipe(
    Style.merge(
      Style.make({
        position: "absolute",
        inset: "0",
        borderRadius: "10%",
        transformOrigin: "50% 0%",
        transform: `rotateX(calc(${lift} * 112deg))`,
        backgroundColor: tokens.bodyShade,
        backgroundImage: `linear-gradient(180deg, ${tokens.bodyLit}, ${tokens.bodyShade} 55%)`,
        boxShadow:
          "0 4cqi 6cqi -2cqi rgb(0 0 0 / 0.85), inset 0 0.5px 0 rgb(255 255 255 / 0.3), inset 0 -1px 0 rgb(0 0 0 / 0.6)",
      }),
    ),
    Style.when(When.focusVisible, { outline: `2px solid ${tokens.accent}`, outlineOffset: "3px" }),
  ),
  band: Style.make({
    position: "absolute",
    left: "0",
    right: "0",
    top: "12%",
    height: "7%",
    background: hazard("3cqi"),
    pointerEvents: "none",
  }),
  // Where a fingertip catches the cover's edge.
  notch: Style.make({
    position: "absolute",
    left: "32%",
    right: "32%",
    bottom: "7%",
    height: "5%",
    borderRadius: "999px",
    background: "rgb(0 0 0 / 0.5)",
    boxShadow: "inset 0 1px 2px rgb(0 0 0 / 0.8), 0 0.5px 0 rgb(255 255 255 / 0.15)",
    pointerEvents: "none",
  }),
};

export const latchOf = (props: {
  readonly latching?: boolean;
  readonly killed?: boolean;
}): Latch | undefined => (props.latching ? { killed: props.killed === true } : undefined);

export const subscriptions = (model: Model, latch: Latch | undefined) => [
  HtmlSubscription.onMediaQuery(reducedMotion, (reduced) => Message.Motion({ reduced })),
  animating(model, latch) && HtmlSubscription.onAnimationFrame((delta) => Message.Frame({ delta })),
];

/** A thrown latch looks held down with no finger on it. */
export const heldDown = (model: Model, latch: Latch | undefined) =>
  model.pressed || latch?.killed === true;

/** What holds the guard and the switch: focus leaving both closes the guard. */
export const killRootOn = (element: Div<Message>) =>
  // Focus moving between the guard and the switch stays inside; anywhere else closes it.
  element.on("focusout", ({ within }) => (within ? undefined : Message.Dismissed()));

/** The switch's semantics and input, put on a `button` of the caller's. */
export function killButtonOn(
  element: Builder<Message, "button">,
  label: string,
  model: Model,
  latch: Latch | undefined,
) {
  const fires = (key: string) => key === " " || key === "Enter";
  return (
    element
      .attrs({ type: "button", "aria-label": label })
      .attr("aria-pressed", latch === undefined ? undefined : latch.killed ? "true" : "false")
      // Under a closed guard the switch cannot be reached by pointer, key or reader.
      .attr("inert", model.armed ? undefined : "")
      .attr("data-pressed", heldDown(model, latch) ? "" : undefined)
      .on("pointerdown", ({ button }) => (button === 0 ? Message.SwitchDown() : undefined), {
        capturePointer: true,
      })
      .on("pointerup", Message.SwitchUp())
      .on("pointercancel", Message.SwitchUp())
      .on(
        "keydown",
        ({ key }) =>
          fires(key) ? Message.SwitchDown() : key === "Escape" ? Message.Dismissed() : undefined,
        { preventDefault: true },
      )
      .on("keyup", ({ key }) => (fires(key) ? Message.SwitchUp() : undefined))
  );
}

/** The guard's semantics and input, put on a `button` of the caller's. */
export const killGuardOn = (element: Builder<Message, "button">, label: string, model: Model) =>
  element
    .attrs({
      type: "button",
      "aria-label": `${label} guard`,
      "aria-expanded": model.armed ? "true" : "false",
    })
    .on("click", Message.CoverPressed())
    .on("keydown", ({ key }) => (key === "Escape" ? Message.Dismissed() : undefined));

export const KillSwitch = Html.component({
  name: "KillSwitch",
  // What the switch kills, e.g. "Kill audio". The guard is named after it.
  props: Schema.Struct({
    label: Schema.String,
    // A latching switch stays thrown until pressed again. It needs `killed` passed back.
    latching: Schema.optionalKey(Schema.Boolean),
    killed: Schema.optionalKey(Schema.Boolean),
  }),
  message: Message,
  events: KillEvent,
  model: Model,
}).make({
  init: () => init(),
  update: ($, message) => {
    const next = step($.model, message, latchOf($.props));
    return $.set(next.model).emit(...next.events);
  },
  subscriptions: ({ model, props }) => subscriptions(model, latchOf(props)),
  view: (h, model) => {
    const latch = latchOf(h.props);
    const held = heldDown(model, latch) ? "" : undefined;
    return killRootOn(h.div.pipe(css(skin.root, Var.bind(lift, round(model.lift))))).children(
      h.div.pipe(css(skin.bay)),
      h.div.attr("data-pressed", held).pipe(css(skin.floor)),
      killButtonOn(h.button, h.props.label, model, latch).pipe(css(skin.switch)).children(),
      killGuardOn(h.button, h.props.label, model)
        .pipe(css(skin.cover))
        .children(h.span.pipe(css(skin.band)), h.span.pipe(css(skin.notch))),
    );
  },
});
