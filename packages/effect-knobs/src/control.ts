import { Mount, UiSchema, type View } from "effect/ui";
import { type Html, HtmlSubscription } from "effect/ui/html";
import { Boolean as Bool, Match, Option, Queue, Schema, Stream } from "effect";

import { present, primary } from "./decide.ts";
import { Feedback, felt } from "./feedback.ts";
import { listening } from "./press.ts";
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
  // A click, and a nudge where the device vibrates, when a drag lands on the detent; or
  // the nudge alone.
  feedback: Schema.optionalKey(Feedback),
};
export interface ControlProps extends Range {
  readonly label: string;
  readonly valueText: string;
  readonly value: number;
  readonly rest: number;
  readonly feedback?: Feedback;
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

export const fineRatio = 8;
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

type Drag = NonNullable<Model["drag"]>;

// The model after a step, with the value it asks for when that is not the one in props.
const asking = (props: ControlProps, next: Model, position: number): Step => {
  const value = toValue(props, position);
  return Bool.match(value === props.value, {
    onTrue: () => ({ model: next }),
    onFalse: () => ({ model: next, request: value }),
  });
};

// A fine drag is geared down, and passes through the detent without catching.
const travelled = (props: ControlProps, drag: Drag, distance: number, fine: boolean) =>
  Bool.match(fine, {
    onTrue: () => {
      const travel = clamp(drag.travel + distance / fineRatio);
      return { travel, position: travel };
    },
    onFalse: () => {
      const travel = clamp(drag.travel + distance);
      return { travel, position: snap(travel, [toPosition(props, props.rest)], detentWidth) };
    },
  });

interface Move {
  readonly at: number;
  readonly fine: boolean;
  readonly gearing: number;
}
const dragged = (model: Model, props: ControlProps, drag: Drag, move: Move): Step => {
  const { travel, position } = travelled(
    props,
    drag,
    (move.at - drag.at) / move.gearing,
    move.fine,
  );
  const moved = asking(
    props,
    { ...model, drag: { at: move.at, travel }, position, velocity: 0 },
    position,
  );
  const detent = toPosition(props, props.rest);
  // Arriving counts once; resting there, or passing through on a fine drag, does not.
  return Bool.match(!move.fine && position === detent && model.position !== detent, {
    onTrue: () => ({ ...moved, landed: true as const }),
    onFalse: () => moved,
  });
};
const moved = (model: Model, props: ControlProps, move: Move): Step =>
  Option.match(Option.fromNullOr(model.drag), {
    onNone: () => ({ model }),
    onSome: (drag) => dragged(model, props, drag, move),
  });

const settling = (model: Model, props: ControlProps, delta: number): Step => {
  const target = toPosition(props, props.value);
  const motion = Bool.match(model.reducedMotion, {
    onTrue: () => ({ position: target, velocity: 0 }),
    onFalse: () => spring(model, target, delta),
  });
  return { model: { ...model, ...motion } };
};
// A control in the hand is wherever the hand has put it.
const framed = (model: Model, props: ControlProps, delta: number): Step =>
  Option.match(Option.fromNullOr(model.drag), {
    onSome: () => ({ model }),
    onNone: () => settling(model, props, delta),
  });

const pressedAt = (model: Model, props: ControlProps, at: number): Step => {
  const travel = toPosition(props, props.value);
  return { model: { ...model, drag: { at, travel }, position: travel, velocity: 0 } };
};

// `gearing` is the pointer distance, in pixels, that covers the whole travel.
export const step = (model: Model, props: ControlProps, message: Message, gearing: number): Step =>
  Message.match(message, {
    Pressed: ({ at }) => pressedAt(model, props, at),
    Moved: ({ at, fine }) => moved(model, props, { at, fine, gearing }),
    Released: () => ({ model: { ...model, drag: null } }),
    Reset: () => asking(props, model, toPosition(props, props.rest)),
    Nudged: ({ travel }) => asking(props, model, clamp(toPosition(props, props.value) + travel)),
    Jumped: ({ position }) => asking(props, model, position),
    Frame: ({ delta }) => framed(model, props, delta),
    Motion: ({ reduced }) => ({ model: { ...model, reducedMotion: reduced } }),
  });

/** What a step reports to the control's owner: the value asked for, if one was. */
export const changes = (next: Step) =>
  Option.match(Option.fromUndefinedOr(next.request), {
    onNone: () => [],
    onSome: (value) => [ControlEvent.Changed({ value })],
  });

/** The click a step makes: one, on landing on the detent with feedback on. */
export const ticks = (next: Step, props: ControlProps) =>
  Bool.match(next.landed === true, {
    onTrue: () => felt(props.feedback),
    onFalse: () => [],
  });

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

// Shift and wheel arrives as sideways scrolling on many platforms.
const scrolled = (turn: WheelTurn) =>
  Match.value(turn.deltaY).pipe(
    Match.when(0, () => turn.deltaX),
    Match.orElse((deltaY) => deltaY),
  );
const turnTravel = (turn: WheelTurn) => {
  const pixels = scrolled(turn) * (unitPixels[turn.deltaMode] ?? 1);
  return geared(turn.shift, (-pixels / notchPixels) * notchTravel);
};

/** The travel a wheel movement asks for. Scrolling up raises the value. */
export const wheelTravel = (turn: WheelTurn) =>
  // Control and wheel is a pinch or a page zoom, which is not ours to take.
  Bool.match(turn.ctrl, { onTrue: () => 0, onFalse: () => turnTravel(turn) });

// The wheel adjusts a control only while it has focus. A page full of controls must
// still scroll when the pointer happens to pass over one.
/** The travel a wheel asks for, a frame at a time, while `node` has focus. */
export const wheelTurns = (node: HTMLElement) =>
  Stream.callback<number>((queue) =>
    listening(() => {
      let pending = 0;
      let frame: number | undefined;
      const flush = () => {
        frame = undefined;
        const travel = pending;
        pending = 0;
        return Match.value(travel).pipe(
          Match.when(0, () => false),
          Match.orElse(() => Queue.offerUnsafe(queue, travel)),
        );
      };
      // The movement is the control's now, so the page stays put.
      const take = (event: WheelEvent, travel: number) => {
        event.preventDefault();
        pending += travel;
        frame ??= requestAnimationFrame(flush);
      };
      const wheel = (event: WheelEvent) => {
        const travel = wheelTravel({
          deltaX: event.deltaX,
          deltaY: event.deltaY,
          deltaMode: event.deltaMode,
          shift: event.shiftKey,
          ctrl: event.ctrlKey,
        });
        return Bool.match(document.activeElement === node && travel !== 0, {
          onTrue: () => take(event, travel),
          onFalse: () => undefined,
        });
      };
      node.addEventListener("wheel", wheel, { passive: false });
      return () => {
        Option.map(Option.fromUndefinedOr(frame), cancelAnimationFrame);
        node.removeEventListener("wheel", wheel);
      };
    }),
  );
export const Wheel = Mount.makeStream("ControlWheel", {}, wheelTurns);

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

/** A pointer's place along a control's axis, growing toward the higher value. */
export const along =
  (orientation: Orientation) =>
  ({ x, y }: { readonly x: number; readonly y: number }) =>
    Match.value(orientation).pipe(
      Match.when("Horizontal", () => x),
      Match.when("Vertical", () => -y),
      Match.exhaustive,
    );

/** `aria-orientation` for a control laid out this way. */
export const ariaOrientation = (orientation: Orientation) =>
  Match.value(orientation).pipe(
    Match.when("Horizontal", () => "horizontal" as const),
    Match.when("Vertical", () => "vertical" as const),
    Match.exhaustive,
  );

// Shift gears a keyboard or wheel movement down to a tenth.
const geared = (shift: boolean, travel: number) =>
  Bool.match(shift, { onTrue: () => travel / 10, onFalse: () => travel });

/** A slider's semantics and input, put on an element of the caller's. */
export function sliderOn(
  element: Div<Message>,
  props: ControlProps,
  model: Model,
  orientation: Orientation,
) {
  const place = along(orientation);
  return element
    .attrs({
      role: "slider",
      tabindex: "0",
      "aria-label": props.label,
      "aria-orientation": ariaOrientation(orientation),
      "aria-valuemin": String(props.min),
      "aria-valuemax": String(props.max),
      // Spoken and read by tools, so without the noise arithmetic leaves in its last digits.
      "aria-valuenow": String(Number(props.value.toPrecision(12))),
      "aria-valuetext": props.valueText,
    })
    .attr("data-pressed", pressed(model))
    .onMount(Wheel().pipe(Mount.map((travel) => Message.Nudged({ travel }))))
    .on(
      "pointerdown",
      (pointer) => primary(pointer.button, Message.Pressed({ at: place(pointer) })),
      { capturePointer: true, preventDefault: true },
    )
    .on("pointermove", (pointer) =>
      Option.match(Option.fromNullOr(model.drag), {
        onNone: () => undefined,
        onSome: () => Message.Moved({ at: place(pointer), fine: pointer.shift }),
      }),
    )
    .on("pointerup", Message.Released())
    .on("pointercancel", Message.Released())
    .on("dblclick", Message.Reset())
    .on(
      "keydown",
      ({ key, shift }) =>
        Option.fromUndefinedOr(nudges[key]).pipe(
          Option.map((travel) => Message.Nudged({ travel: geared(shift, travel) })),
          Option.orElse(() =>
            Option.map(Option.fromUndefinedOr(jumps[key]), (position) =>
              Message.Jumped({ position }),
            ),
          ),
          Option.getOrUndefined,
        ),
      { preventDefault: true },
    );
}

// The value of `data-pressed` for the parts of a skin that react to a held control.
export const pressed = (model: Model) => present(model.drag !== null);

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
