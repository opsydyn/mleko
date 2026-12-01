import { Mount, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Effect, Queue, Schema, Stream } from "effect";

import type { Builder, Div } from "./control.ts";
import { Led } from "./led.ts";
import { tokens } from "./skin.ts";

// A row of step keys, as on a drum machine: each step is on or off, and a play
// position moves along them. Which steps are on and where playback is are the
// caller's. The row reports the key that was pressed and what it asks for.
export const StepEvent = UiSchema.TaggedEnum({
  Toggled: { index: Schema.Number, on: Schema.Boolean },
});

export const Message = UiSchema.TaggedEnum({
  Pressed: { index: Schema.Number },
  // Focus moved to this step from the keyboard.
  Focused: { index: Schema.Number },
});

/** The step focus moves to for `key`, or undefined for a key that does not move it. */
export function nextStep(key: string, current: number, count: number) {
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return Math.min(count - 1, current + 1);
    case "ArrowLeft":
    case "ArrowUp":
      return Math.max(0, current - 1);
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return undefined;
  }
}

// Moving focus is work on the page itself, so it is done where the keys are. The row
// is told which step now has focus so that Tab returns to it.
export const StepFocus = Mount.makeStream("StepFocus", {}, (node: HTMLElement) =>
  Stream.callback<number>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const keydown = (event: KeyboardEvent) => {
          const keys = [...node.querySelectorAll<HTMLElement>("button")];
          const current = keys.findIndex((key) => key === document.activeElement);
          if (current === -1) return;
          const next = nextStep(event.key, current, keys.length);
          if (next === undefined) return;
          // The arrows belong to the row here, not to the page's scrolling.
          event.preventDefault();
          keys[next]?.focus();
          Queue.offerUnsafe(queue, next);
        };
        node.addEventListener("keydown", keydown);
        return () => node.removeEventListener("keydown", keydown);
      }),
      (remove) => Effect.sync(remove),
    ),
  ),
);

// Four to a group, coloured the way a sixteen-step row usually is.
const palette = ["#d9482f", "#e9822c", "#e9c53c", "#e8e5db"];
const cap = Var.string("step-cap", { fallback: palette[0]! });

// Groups of four sit a little apart, and every key in the row is the same width.
const row = Style.make({ display: "flex", gap: "14px", width: "100%" });
const group = Style.make({
  display: "grid",
  gridAutoFlow: "column",
  gridAutoColumns: "minmax(0, 1fr)",
  gap: "6px",
  // A short last group keeps its keys the size of the others.
  flex: "var(--step-count) 1 0",
  minWidth: "0",
});
const cell = Style.make({ display: "grid", justifyItems: "center", gap: "7px" });
const lampSize = Style.make({ fontSize: "8px", lineHeight: "1" });
const key = Style.make({
  appearance: "none",
  border: "0",
  padding: "0",
  margin: "0",
  cursor: "pointer",
  outline: "none",
  width: "100%",
  aspectRatio: "3 / 5",
  borderRadius: "12%",
  // Hard plastic, lit from above, with its own thickness showing along the bottom.
  background: `linear-gradient(180deg, color-mix(in srgb, ${cap} 80%, #ffffff), ${cap} 42%, color-mix(in srgb, ${cap} 78%, #000000))`,
  boxShadow: `0 3px 0 color-mix(in srgb, ${cap} 52%, #000000), 0 6px 7px rgb(0 0 0 / 0.65), inset 0 1px 0 rgb(255 255 255 / 0.5)`,
}).pipe(
  Style.when(When.motionSafe, { transition: "transform 50ms ease-out, box-shadow 50ms ease-out" }),
  Style.when(When.focusVisible, { outline: `2px solid ${tokens.accent}`, outlineOffset: "3px" }),
  // The step under the play position brightens as it is passed.
  Style.when(When.data("playing"), { filter: "brightness(1.3)" }),
  // A key in travel sits lower, with less of its side showing.
  Style.when(When.active, {
    transform: "translateY(2px)",
    boxShadow: `0 1px 0 color-mix(in srgb, ${cap} 52%, #000000), 0 2px 3px rgb(0 0 0 / 0.7), inset 0 1px 0 rgb(255 255 255 / 0.4)`,
  }),
);
const number = Style.make({
  fontFamily: "ui-monospace, monospace",
  fontSize: "9px",
  lineHeight: "1",
  color: "#8d8f8a",
});

export type Message = (typeof Message)["Type"];
export const Model = Schema.Struct({ cursor: Schema.Number });

/** The row's semantics and arrow keys, put on an element of the caller's. */
export const rowOn = (element: Div<Message>, label: string) =>
  element
    .attrs({ role: "group", "aria-label": label })
    .onMount(StepFocus().pipe(Mount.map((index) => Message.Focused({ index }))));

/** One step key's semantics and input, put on a `button` of the caller's. */
export function stepOn(
  element: Builder<Message, "button">,
  index: number,
  steps: ReadonlyArray<boolean>,
  cursor: number,
) {
  const on = steps[index] === true;
  return element
    .attrs({
      type: "button",
      "aria-pressed": on ? "true" : "false",
      "aria-label": `Step ${index + 1}, ${on ? "on" : "off"}`,
      // A row that has got shorter keeps its tab stop on a step that still exists.
      tabindex: index === Math.min(cursor, steps.length - 1) ? "0" : "-1",
    })
    .on("click", Message.Pressed({ index }));
}

export const StepRow = Html.component({
  name: "StepRow",
  props: Schema.Struct({
    /** What the row sequences, e.g. "Bass drum". */
    label: Schema.String,
    steps: Schema.Array(Schema.Boolean),
    /** The step being played, or -1 for none. */
    playing: Schema.Number,
    /** A key-cap colour for each group of four, repeated if there are more groups. */
    colors: Schema.optionalKey(Schema.Array(Schema.String)),
  }),
  message: Message,
  events: StepEvent,
  // The step Tab lands on: the last one pressed or reached with the arrow keys.
  model: Model,
}).make({
  init: () => ({ cursor: 0 }),
  update: {
    Pressed: ($, { index }) =>
      $.set({ cursor: index }).emit(
        StepEvent.Toggled({ index, on: $.props.steps[index] !== true }),
      ),
    Focused: ($, { index }) => $.set({ cursor: index }),
  },
  view: (h, model) => {
    const { steps, playing } = h.props;
    const colors = h.props.colors?.length ? h.props.colors : palette;
    const step = (index: number) => {
      const on = steps[index] === true;
      const passing = index === playing;
      return h.div
        .key(`${index}`)
        .pipe(css(cell))
        .children(
          h.span.pipe(css(lampSize)).children(
            // The lamp shows the step, and flashes white as playback passes.
            Led(h, { on: on || passing, color: passing ? "#ffffff" : undefined }),
          ),
          stepOn(h.button, index, steps, model.cursor)
            .attr("data-playing", passing ? "" : undefined)
            .pipe(css(key, Var.bind(cap, colors[Math.floor(index / 4) % colors.length]!)))
            .children(),
          h.span
            .attr("aria-hidden", "true")
            .pipe(css(number))
            .children(`${index + 1}`),
        );
    };
    const groups = Array.from({ length: Math.ceil(steps.length / 4) }, (_, at) =>
      Array.from({ length: Math.min(4, steps.length - at * 4) }, (_, member) => at * 4 + member),
    );
    return rowOn(h.div, h.props.label)
      .pipe(css(row))
      .children(
        groups.map((members, at) =>
          h.div
            .key(`group-${at}`)
            .style({ "--step-count": String(members.length) })
            .pipe(css(group))
            .children(members.map((index) => step(index))),
        ),
      );
  },
});
