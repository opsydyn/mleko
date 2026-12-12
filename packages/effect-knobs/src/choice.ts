import { UiSchema } from "effect/ui";
import { type Html, HtmlSubscription } from "effect/ui/html";
import { Boolean as Bool, Match, Option, Schema } from "effect";

import { along, ariaOrientation, type Div, type Orientation } from "./control.ts";
import { present, primary } from "./decide.ts";
import { Feedback, felt } from "./feedback.ts";
import { atRest, spring } from "./motion.ts";

// What a selector and a toggle share: one of a few named positions, with a detent
// at each and nothing in between.
export const choiceFields = {
  label: Schema.String,
  options: Schema.Array(Schema.String),
  // The chosen option. One that is not among the options counts as the first.
  value: Schema.String,
  // A click, and a nudge where the device vibrates, at each position passed; or the nudge
  // alone.
  feedback: Schema.optionalKey(Feedback),
};
export interface ChoiceProps {
  readonly label: string;
  readonly options: ReadonlyArray<string>;
  readonly value: string;
  readonly feedback?: Feedback;
}

export const ChoiceEvent = UiSchema.TaggedEnum({
  Selected: { value: Schema.String, index: Schema.Number },
});

export const Message = UiSchema.TaggedEnum({
  // `at` is the pointer's place along the control's axis, growing toward later options.
  Pressed: { at: Schema.Number },
  Moved: { at: Schema.Number },
  // `cycles` says whether a press that never moved throws the control to its next position.
  Released: { cycles: Schema.Boolean },
  Stepped: { by: Schema.Number },
  Jumped: { index: Schema.Number },
  Frame: { delta: Schema.Number },
  Motion: { reduced: Schema.Boolean },
});
export type Message = (typeof Message)["Type"];

export const Model = Schema.Struct({
  // The press in progress: where the pointer started, the position it started from,
  // and whether it has moved far enough to be a drag.
  drag: Schema.NullOr(
    Schema.Struct({ at: Schema.Number, from: Schema.Number, moved: Schema.Boolean }),
  ),
  // Where the control is drawn, in positions. It springs from one detent to the next.
  position: Schema.Number,
  velocity: Schema.Number,
  reducedMotion: Schema.Boolean,
});
export type Model = (typeof Model)["Type"];

const reducedMotion = "(prefers-reduced-motion: reduce)";
// A press that travels less than this is a tap, not a drag.
const slop = 4;

/** The position of the chosen option, or the first if the value is not among them. */
export const indexOf = (props: ChoiceProps) => Math.max(0, props.options.indexOf(props.value));

export const init = (props: ChoiceProps): Model => ({
  drag: null,
  position: indexOf(props),
  velocity: 0,
  reducedMotion: false,
});

export interface Step {
  readonly model: Model;
  // Set when the user asked for a position other than the one in props.
  readonly select?: number;
}

type Drag = NonNullable<Model["drag"]>;

// The model after a step, with the position it asks for when that is not the chosen one.
const asking = (props: ChoiceProps, next: Model, index: number): Step => {
  const bounded = Math.min(props.options.length - 1, Math.max(0, index));
  return Bool.match(bounded === indexOf(props), {
    onTrue: () => ({ model: next }),
    onFalse: () => ({ model: next, select: bounded }),
  });
};

interface Move {
  readonly at: number;
  readonly gearing: number;
}
const movedTo = (model: Model, props: ChoiceProps, drag: Drag, move: Move): Step => {
  const distance = move.at - drag.at;
  const moved = drag.moved || Math.abs(distance) > slop;
  return asking(
    props,
    { ...model, drag: { ...drag, moved } },
    Math.round(drag.from + distance / move.gearing),
  );
};

// The position after the chosen one, wrapping at the end.
const following = (props: ChoiceProps) =>
  Match.value(indexOf(props)).pipe(
    Match.when(props.options.length - 1, () => 0),
    Match.orElse((current) => current + 1),
  );
// A press that never became a drag throws the switch on.
const released = (model: Model, props: ChoiceProps, drag: Drag, cycles: boolean): Step => {
  const free = { ...model, drag: null };
  return Bool.match(cycles && !drag.moved, {
    onTrue: () => asking(props, free, following(props)),
    onFalse: () => ({ model: free }),
  });
};

const framed = (model: Model, props: ChoiceProps, delta: number): Step => {
  const current = indexOf(props);
  const motion = Bool.match(model.reducedMotion, {
    onTrue: () => ({ position: current, velocity: 0 }),
    onFalse: () => spring(model, current, delta),
  });
  return { model: { ...model, ...motion } };
};

// What a press in progress does with a message; with no press, nothing.
const whileDragging = (model: Model, then: (drag: Drag) => Step): Step =>
  Option.match(Option.fromNullOr(model.drag), { onNone: () => ({ model }), onSome: then });

// `gearing` is the pointer distance, in pixels, from one position to the next.
export const step = (model: Model, props: ChoiceProps, message: Message, gearing: number): Step =>
  Message.match(message, {
    Pressed: ({ at }) => ({
      model: { ...model, drag: { at, from: indexOf(props), moved: false } },
    }),
    Moved: ({ at }) => whileDragging(model, (drag) => movedTo(model, props, drag, { at, gearing })),
    Released: ({ cycles }) => whileDragging(model, (drag) => released(model, props, drag, cycles)),
    Stepped: ({ by }) => asking(props, model, indexOf(props) + by),
    Jumped: ({ index }) => asking(props, model, index),
    Frame: ({ delta }) => framed(model, props, delta),
    Motion: ({ reduced }) => ({ model: { ...model, reducedMotion: reduced } }),
  });

/** What a step reports to the control's owner: the option asked for, if one was. */
export const selections = (next: Step, props: ChoiceProps) =>
  Option.match(Option.fromUndefinedOr(next.select), {
    onNone: () => [],
    onSome: (index) => [ChoiceEvent.Selected({ value: props.options[index] ?? "", index })],
  });

/** The click a step makes: one for each position passed, with feedback on. */
export const ticks = (next: Step, props: ChoiceProps) =>
  Bool.match(next.select !== undefined, {
    onTrue: () => felt(props.feedback),
    onFalse: () => [],
  });

export const subscriptions = (model: Model, props: ChoiceProps) => [
  HtmlSubscription.onMediaQuery(reducedMotion, (reduced) => Message.Motion({ reduced })),
  !atRest(model, indexOf(props)) &&
    HtmlSubscription.onAnimationFrame((delta) => Message.Frame({ delta })),
];

const steps: Readonly<Record<string, number>> = {
  ArrowUp: 1,
  ArrowRight: 1,
  ArrowDown: -1,
  ArrowLeft: -1,
};

// The focusable element with its semantics and input, ready for a skin. A few named
// positions on one control read best as a slider whose value is spoken as its option.
export const chooser = (
  h: Html.H<Message>,
  props: ChoiceProps,
  model: Model,
  orientation: Orientation,
  cycles: boolean,
) => chooserOn(h.div, props, model, orientation, cycles);

/** A selector's semantics and input, put on an element of the caller's. */
export function chooserOn(
  element: Div<Message>,
  props: ChoiceProps,
  model: Model,
  orientation: Orientation,
  cycles: boolean,
) {
  const place = along(orientation);
  const index = indexOf(props);
  return element
    .attrs({
      role: "slider",
      tabindex: "0",
      "aria-label": props.label,
      "aria-orientation": ariaOrientation(orientation),
      "aria-valuemin": "0",
      "aria-valuemax": String(Math.max(0, props.options.length - 1)),
      "aria-valuenow": String(index),
      "aria-valuetext": props.options[index] ?? "",
    })
    .attr("data-pressed", present(model.drag !== null))
    .on(
      "pointerdown",
      (pointer) => primary(pointer.button, Message.Pressed({ at: place(pointer) })),
      { capturePointer: true, preventDefault: true },
    )
    .on("pointermove", (pointer) =>
      Option.match(Option.fromNullOr(model.drag), {
        onNone: () => undefined,
        onSome: () => Message.Moved({ at: place(pointer) }),
      }),
    )
    .on("pointerup", Message.Released({ cycles }))
    .on("pointercancel", Message.Released({ cycles: false }))
    .on(
      "keydown",
      ({ key }) =>
        Match.value(key).pipe(
          Match.when("Home", () => Message.Jumped({ index: 0 })),
          Match.when("End", () => Message.Jumped({ index: props.options.length - 1 })),
          Match.orElse(() =>
            Option.getOrUndefined(
              Option.map(Option.fromUndefinedOr(steps[key]), (by) => Message.Stepped({ by })),
            ),
          ),
        ),
      { preventDefault: true },
    );
}
