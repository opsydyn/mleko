import { UiSchema } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Schema } from "effect";

import { round } from "./control";
import { atRest, spring } from "./motion";
import { tokens } from "./skin";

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

export function step(model: Model, message: Message): Step {
  switch (message._tag) {
    case "CoverPressed":
      return model.armed
        ? disarm(model)
        : {
            model: { ...model, armed: true, idle: 0 },
            events: [KillEvent.Armed({ armed: true })],
          };
    case "SwitchDown":
      return !model.armed || model.pressed
        ? { model, events: [] }
        : {
            model: { ...model, pressed: true, idle: 0 },
            events: [KillEvent.Killed({ killed: true })],
          };
    case "SwitchUp":
      return model.pressed
        ? {
            model: { ...model, pressed: false, idle: 0 },
            events: [KillEvent.Killed({ killed: false })],
          }
        : { model, events: [] };
    case "Dismissed":
      return model.armed ? disarm(model) : { model, events: [] };
    case "Frame": {
      const target = model.armed ? 1 : 0;
      const swing = model.reducedMotion
        ? { position: target, velocity: 0 }
        : spring({ position: model.lift, velocity: model.velocity }, target, message.delta);
      const moved = { ...model, lift: swing.position, velocity: swing.velocity };
      if (!model.armed || model.pressed) return { model: moved, events: [] };
      // Waiting is measured in real time, so a slow frame counts in full.
      const idle = model.idle + Math.max(message.delta, 0);
      return idle >= autoCloseMs ? disarm(moved) : { model: { ...moved, idle }, events: [] };
    }
    case "Motion":
      return { model: { ...model, reducedMotion: message.reduced }, events: [] };
  }
}

// Frames are needed while the cover is swinging or an open guard is counting down.
const animating = (model: Model) =>
  model.armed || !atRest({ position: model.lift, velocity: model.velocity }, 0);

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

export const KillSwitch = Html.component({
  name: "KillSwitch",
  // What the switch kills, e.g. "Kill audio". The guard is named after it.
  props: Schema.Struct({ label: Schema.String }),
  message: Message,
  events: KillEvent,
  model: Model,
}).make({
  init: () => init(),
  update: ($, message) => {
    const next = step($.model, message);
    return $.set(next.model).emit(...next.events);
  },
  subscriptions: ({ model }) => [
    HtmlSubscription.onMediaQuery(reducedMotion, (reduced) => Message.Motion({ reduced })),
    animating(model) && HtmlSubscription.onAnimationFrame((delta) => Message.Frame({ delta })),
  ],
  view: (h, model) => {
    const held = model.pressed ? "" : undefined;
    const fires = (key: string) => key === " " || key === "Enter";
    return (
      h.div
        .pipe(css(skin.root, Var.bind(lift, round(model.lift))))
        // Focus moving between the guard and the switch stays inside; anywhere else closes it.
        .on("focusout", ({ within }) => (within ? undefined : Message.Dismissed()))
        .children(
          h.div.pipe(css(skin.bay)),
          h.div.attr("data-pressed", held).pipe(css(skin.floor)),
          h.button
            .attrs({ type: "button", "aria-label": h.props.label })
            // Under a closed guard the switch cannot be reached by pointer, key or reader.
            .attr("inert", model.armed ? undefined : "")
            .attr("data-pressed", held)
            .pipe(css(skin.switch))
            .on("pointerdown", ({ button }) => (button === 0 ? Message.SwitchDown() : undefined), {
              capturePointer: true,
            })
            .on("pointerup", Message.SwitchUp())
            .on("pointercancel", Message.SwitchUp())
            .on(
              "keydown",
              ({ key }) =>
                fires(key)
                  ? Message.SwitchDown()
                  : key === "Escape"
                    ? Message.Dismissed()
                    : undefined,
              { preventDefault: true },
            )
            .on("keyup", ({ key }) => (fires(key) ? Message.SwitchUp() : undefined))
            .children(),
          h.button
            .attrs({
              type: "button",
              "aria-label": `${h.props.label} guard`,
              "aria-expanded": model.armed ? "true" : "false",
            })
            .pipe(css(skin.cover))
            .on("click", Message.CoverPressed())
            .on("keydown", ({ key }) => (key === "Escape" ? Message.Dismissed() : undefined))
            .children(h.span.pipe(css(skin.band)), h.span.pipe(css(skin.notch))),
        )
    );
  },
});
