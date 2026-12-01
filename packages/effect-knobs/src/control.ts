import { Mount, UiSchema, type View } from "@effect/ui";
import { type Html, HtmlSubscription } from "@effect/ui/html";
import { Effect, Queue, Schema, Stream } from "effect";

import { atRest, clamp, snap, spring, toPosition, toValue, type Range } from "./motion.ts";

// What every control shares: one value on a range, dragged along one axis.
export const rangeFields = {
  label: Schema.String,
  // Read aloud and shown to assistive technology, e.g. "+3 dB".
  valueText: Schema.String,
  value: Schema.Number,
  min: Schema.Number,
  max: Schema.Number,
  // Where the control rests: the detent, the double-click reset and the lit origin.
  rest: Schema.Number,
  taper: Schema.Literals(["Linear", "Log"]),
  // A click, and a nudge where the device vibrates, when a drag lands on the detent.
  feedback: Schema.optionalKey(Schema.Boolean),
};
export interface ControlProps extends Range {
  readonly label: string;
  readonly valueText: string;
  readonly value: number;
  readonly rest: number;
  readonly feedback?: boolean;
}
export type Orientation = "Vertical" | "Horizontal";

export const Message = UiSchema.TaggedEnum({
  // `at` is the pointer's place along the control's axis, growing with the value.
  Pressed: { at: Schema.Number },
  Moved: { at: Schema.Number, fine: Schema.Boolean },
  Released: {},
  Reset: {},
  Nudged: { travel: Schema.Number },
  Jumped: { position: Schema.Number },
  Frame: { delta: Schema.Number },
  Motion: { reduced: Schema.Boolean },
});
export type Message = (typeof Message)["Type"];
export const ControlEvent = UiSchema.TaggedEnum({ Changed: { value: Schema.Number } });

export const Model = Schema.Struct({
  // The last pointer place and the undetented travel of the press in progress.
  drag: Schema.NullOr(Schema.Struct({ at: Schema.Number, travel: Schema.Number })),
  // What is drawn. It follows the hand exactly and springs to any other change.
  position: Schema.Number,
  velocity: Schema.Number,
  reducedMotion: Schema.Boolean,
});
export type Model = (typeof Model)["Type"];

const fineRatio = 8;
const detentWidth = 0.025;
const reducedMotion = "(prefers-reduced-motion: reduce)";

export const init = (props: ControlProps): Model => ({
  drag: null,
  position: toPosition(props, props.value),
  velocity: 0,
  reducedMotion: false,
});

export interface Step {
  readonly model: Model;
  // Set when the user asked for a value other than the one in props.
  readonly request?: number;
  // Set when a drag has just come to rest on the detent.
  readonly landed?: true;
}

// `gearing` is the pointer distance, in pixels, that covers the whole travel.
export function step(model: Model, props: ControlProps, message: Message, gearing: number): Step {
  const asking = (next: Model, position: number): Step => {
    const value = toValue(props, position);
    return value === props.value ? { model: next } : { model: next, request: value };
  };
  switch (message._tag) {
    case "Pressed": {
      const travel = toPosition(props, props.value);
      return {
        model: { ...model, drag: { at: message.at, travel }, position: travel, velocity: 0 },
      };
    }
    case "Moved": {
      if (model.drag === null) return { model };
      const distance = (message.at - model.drag.at) / gearing;
      const travel = clamp(model.drag.travel + (message.fine ? distance / fineRatio : distance));
      const detent = toPosition(props, props.rest);
      const position = message.fine ? travel : snap(travel, [detent], detentWidth);
      const moved = asking(
        { ...model, drag: { at: message.at, travel }, position, velocity: 0 },
        position,
      );
      // Arriving counts once; resting there, or passing through on a fine drag, does not.
      const landed = !message.fine && position === detent && model.position !== detent;
      return landed ? { ...moved, landed } : moved;
    }
    case "Released":
      return { model: { ...model, drag: null } };
    case "Reset":
      return asking(model, toPosition(props, props.rest));
    case "Nudged":
      return asking(model, clamp(toPosition(props, props.value) + message.travel));
    case "Jumped":
      return asking(model, message.position);
    case "Frame": {
      if (model.drag !== null) return { model };
      const target = toPosition(props, props.value);
      const motion = model.reducedMotion
        ? { position: target, velocity: 0 }
        : spring(model, target, message.delta);
      return { model: { ...model, ...motion } };
    }
    case "Motion":
      return { model: { ...model, reducedMotion: message.reduced } };
  }
}

export const subscriptions = (model: Model, props: ControlProps) => [
  HtmlSubscription.onMediaQuery(reducedMotion, (reduced) => Message.Motion({ reduced })),
  model.drag === null &&
    !atRest(model, toPosition(props, props.value)) &&
    HtmlSubscription.onAnimationFrame((delta) => Message.Frame({ delta })),
];

const nudges: Readonly<Record<string, number>> = {
  ArrowUp: 0.02,
  ArrowRight: 0.02,
  ArrowDown: -0.02,
  ArrowLeft: -0.02,
  PageUp: 0.1,
  PageDown: -0.1,
};
const jumps: Readonly<Record<string, number>> = { Home: 0, End: 1 };

export interface WheelTurn {
  readonly deltaX: number;
  readonly deltaY: number;
  // 0 for pixels, 1 for lines, 2 for pages, as a wheel event reports it.
  readonly deltaMode: number;
  readonly shift: boolean;
  readonly ctrl: boolean;
}
// A hundred pixels is about one notch of a wheel, and is worth one arrow-key step.
const notchPixels = 100;
const notchTravel = 0.02;
const unitPixels = [1, notchPixels / 3, 800];

/** The travel a wheel movement asks for. Scrolling up raises the value. */
export function wheelTravel(turn: WheelTurn) {
  // Control and wheel is a pinch or a page zoom, which is not ours to take.
  if (turn.ctrl) return 0;
  // Shift and wheel arrives as sideways scrolling on many platforms.
  const delta = turn.deltaY !== 0 ? turn.deltaY : turn.deltaX;
  const pixels = delta * (unitPixels[turn.deltaMode] ?? 1);
  const travel = (-pixels / notchPixels) * notchTravel;
  return turn.shift ? travel / 10 : travel;
}

// The wheel adjusts a control only while it has focus. A page full of controls must
// still scroll when the pointer happens to pass over one.
export const Wheel = Mount.makeStream("ControlWheel", {}, (node: HTMLElement) =>
  Stream.callback<number>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        let pending = 0;
        let frame: number | undefined;
        const flush = () => {
          frame = undefined;
          const travel = pending;
          pending = 0;
          if (travel !== 0) Queue.offerUnsafe(queue, travel);
        };
        const wheel = (event: WheelEvent) => {
          if (document.activeElement !== node) return;
          const travel = wheelTravel({
            deltaX: event.deltaX,
            deltaY: event.deltaY,
            deltaMode: event.deltaMode,
            shift: event.shiftKey,
            ctrl: event.ctrlKey,
          });
          if (travel === 0) return;
          // The movement is the control's now, so the page stays put.
          event.preventDefault();
          pending += travel;
          frame ??= requestAnimationFrame(flush);
        };
        node.addEventListener("wheel", wheel, { passive: false });
        return () => {
          if (frame !== undefined) cancelAnimationFrame(frame);
          node.removeEventListener("wheel", wheel);
        };
      }),
      (remove) => Effect.sync(remove),
    ),
  ),
);

// The focusable slider element with its semantics and input, ready for a skin.
export const slider = (
  h: Html.H<Message>,
  props: ControlProps,
  model: Model,
  orientation: Orientation,
) => sliderOn(h.div, props, model, orientation);

/** An element being built: one of ours from `h`, or one a caller hands to a part. */
export type Builder<M, Tag extends keyof Html.H<M>> =
  Html.H<M>[Tag] extends View.Shorthand<infer Element> ? Element : never;
export type Div<M> = Builder<M, "div">;

/** A slider's semantics and input, put on an element of the caller's. */
export function sliderOn(
  element: Div<Message>,
  props: ControlProps,
  model: Model,
  orientation: Orientation,
) {
  const along = ({ x, y }: { readonly x: number; readonly y: number }) =>
    orientation === "Horizontal" ? x : -y;
  return element
    .attrs({
      role: "slider",
      tabindex: "0",
      "aria-label": props.label,
      "aria-orientation": orientation === "Horizontal" ? "horizontal" : "vertical",
      "aria-valuemin": String(props.min),
      "aria-valuemax": String(props.max),
      "aria-valuenow": String(props.value),
      "aria-valuetext": props.valueText,
    })
    .attr("data-pressed", pressed(model))
    .onMount(Wheel().pipe(Mount.map((travel) => Message.Nudged({ travel }))))
    .on(
      "pointerdown",
      (pointer) => (pointer.button === 0 ? Message.Pressed({ at: along(pointer) }) : undefined),
      { capturePointer: true, preventDefault: true },
    )
    .on("pointermove", (pointer) =>
      model.drag === null ? undefined : Message.Moved({ at: along(pointer), fine: pointer.shift }),
    )
    .on("pointerup", Message.Released())
    .on("pointercancel", Message.Released())
    .on("dblclick", Message.Reset())
    .on(
      "keydown",
      ({ key, shift }) => {
        const travel = nudges[key];
        if (travel !== undefined) return Message.Nudged({ travel: shift ? travel / 10 : travel });
        const position = jumps[key];
        return position === undefined ? undefined : Message.Jumped({ position });
      },
      { preventDefault: true },
    );
}

// The value of `data-pressed` for the parts of a skin that react to a held control.
export const pressed = (model: Model) => (model.drag === null ? undefined : "");

// Positions for a skin's custom properties, rounded so settled frames compare equal.
export const round = (value: number) => Math.round(value * 10000) / 10000;
export function lit(model: Model, props: ControlProps) {
  const origin = toPosition(props, props.rest);
  // A control may overshoot its stops by a hair; its lit range never does.
  const shown = clamp(model.position);
  return {
    turn: round(model.position),
    from: round(Math.min(shown, origin)),
    to: round(Math.max(shown, origin)),
  };
}
