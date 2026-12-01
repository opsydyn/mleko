import { UiSchema } from "@effect/ui";
import { type Html, HtmlSubscription } from "@effect/ui/html";
import { Schema } from "effect";

import type { Div, Orientation } from "./control.ts";
import { atRest, spring } from "./motion.ts";

// What a selector and a toggle share: one of a few named positions, with a detent
// at each and nothing in between.
export const choiceFields = {
  label: Schema.String,
  options: Schema.Array(Schema.String),
  // The chosen option. One that is not among the options counts as the first.
  value: Schema.String,
  // A click, and a nudge where the device vibrates, at each position passed.
  feedback: Schema.optionalKey(Schema.Boolean),
};
export interface ChoiceProps {
  readonly label: string;
  readonly options: ReadonlyArray<string>;
  readonly value: string;
  readonly feedback?: boolean;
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

// `gearing` is the pointer distance, in pixels, from one position to the next.
export function step(model: Model, props: ChoiceProps, message: Message, gearing: number): Step {
  const current = indexOf(props);
  const last = props.options.length - 1;
  const asking = (next: Model, index: number): Step => {
    const bounded = Math.min(last, Math.max(0, index));
    return bounded === current ? { model: next } : { model: next, select: bounded };
  };
  switch (message._tag) {
    case "Pressed":
      return { model: { ...model, drag: { at: message.at, from: current, moved: false } } };
    case "Moved": {
      if (model.drag === null) return { model };
      const distance = message.at - model.drag.at;
      const moved = model.drag.moved || Math.abs(distance) > slop;
      return asking(
        { ...model, drag: { ...model.drag, moved } },
        Math.round(model.drag.from + distance / gearing),
      );
    }
    case "Released": {
      if (model.drag === null) return { model };
      const released = { ...model, drag: null };
      // A press that never became a drag throws the switch on, wrapping at the end.
      return message.cycles && !model.drag.moved
        ? asking(released, current === last ? 0 : current + 1)
        : { model: released };
    }
    case "Stepped":
      return asking(model, current + message.by);
    case "Jumped":
      return asking(model, message.index);
    case "Frame": {
      const motion = model.reducedMotion
        ? { position: current, velocity: 0 }
        : spring(model, current, message.delta);
      return { model: { ...model, ...motion } };
    }
    case "Motion":
      return { model: { ...model, reducedMotion: message.reduced } };
  }
}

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
  const along = ({ x, y }: { readonly x: number; readonly y: number }) =>
    orientation === "Horizontal" ? x : -y;
  const index = indexOf(props);
  return element
    .attrs({
      role: "slider",
      tabindex: "0",
      "aria-label": props.label,
      "aria-orientation": orientation === "Horizontal" ? "horizontal" : "vertical",
      "aria-valuemin": "0",
      "aria-valuemax": String(Math.max(0, props.options.length - 1)),
      "aria-valuenow": String(index),
      "aria-valuetext": props.options[index] ?? "",
    })
    .attr("data-pressed", model.drag === null ? undefined : "")
    .on(
      "pointerdown",
      (pointer) => (pointer.button === 0 ? Message.Pressed({ at: along(pointer) }) : undefined),
      { capturePointer: true, preventDefault: true },
    )
    .on("pointermove", (pointer) =>
      model.drag === null ? undefined : Message.Moved({ at: along(pointer) }),
    )
    .on("pointerup", Message.Released({ cycles }))
    .on("pointercancel", Message.Released({ cycles: false }))
    .on(
      "keydown",
      ({ key }) => {
        const by = steps[key];
        if (by !== undefined) return Message.Stepped({ by });
        if (key === "Home") return Message.Jumped({ index: 0 });
        if (key === "End") return Message.Jumped({ index: props.options.length - 1 });
        return undefined;
      },
      { preventDefault: true },
    );
}
