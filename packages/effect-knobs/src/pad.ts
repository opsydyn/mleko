import { Mount, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool, Match, Option, Schema } from "effect";

import { round, type Div } from "./control.ts";
import { present, pressing } from "./decide.ts";
import { clamp } from "./motion.ts";
import { presses, type Press } from "./press.ts";
import { forced, tokens } from "./skin.ts";

// A pad reports what the hand did. Whether it is lit, and in what colour, is the
// caller's to decide from those reports.
export const PadEvent = UiSchema.TaggedEnum({
  // How hard it was hit, from just above 0 to 1.
  Struck: { velocity: Schema.Number },
  // The press has lasted `holdMs`.
  Held: {},
  Released: {},
});
type PadEvent = (typeof PadEvent)["Type"];

export const Message = UiSchema.TaggedEnum({
  Struck: { velocity: Schema.Number },
  Lifted: {},
  Frame: { delta: Schema.Number },
  Motion: { reduced: Schema.Boolean },
});
export type Message = (typeof Message)["Type"];

export const Model = Schema.Struct({
  // The press in progress: how long it has lasted and whether the hold was reported.
  down: Schema.NullOr(Schema.Struct({ heldFor: Schema.Number, reported: Schema.Boolean })),
  // The strike's afterglow, from the strike's velocity down to 0.
  flash: Schema.Number,
  reducedMotion: Schema.Boolean,
});
export type Model = (typeof Model)["Type"];

export const holdMs = 450;
// The flash falls to about a third of its brightness in this long.
const flashMs = 140;
const softest = 0.25;
const reducedMotion = "(prefers-reduced-motion: reduce)";

export const init = (): Model => ({ down: null, flash: 0, reducedMotion: false });

export interface Step {
  readonly model: Model;
  readonly events: ReadonlyArray<PadEvent>;
}

const still = (model: Model): Step => ({ model, events: [] });
// Nothing flashes for someone who has asked for less motion.
const unlessReduced = (reduced: boolean, flash: number) =>
  Bool.match(reduced, { onTrue: () => 0, onFalse: () => flash });

type Down = NonNullable<Model["down"]>;

const struck = (model: Model, velocity: number): Step =>
  Option.match(Option.fromNullOr(model.down), {
    // Key repeat and a second finger arrive as strikes on a pad that is already down.
    onSome: () => still(model),
    onNone: () => ({
      model: {
        ...model,
        down: { heldFor: 0, reported: false },
        flash: unlessReduced(model.reducedMotion, velocity),
      },
      events: [PadEvent.Struck({ velocity })],
    }),
  });

const lifted = (model: Model): Step =>
  Option.match(Option.fromNullOr(model.down), {
    onNone: () => still(model),
    onSome: () => ({ model: { ...model, down: null }, events: [PadEvent.Released()] }),
  });

// A hold is reported once, when the pad has been down long enough.
const holding = (model: Model, down: Down, delta: number): Step => {
  const heldFor = down.heldFor + delta;
  const holds = !down.reported && heldFor >= holdMs;
  const events = Bool.match(holds, { onTrue: () => [PadEvent.Held()], onFalse: () => [] });
  return { model: { ...model, down: { heldFor, reported: down.reported || holds } }, events };
};

const framed = (model: Model, elapsed: number): Step => {
  // A hold is measured in real time, so a slow frame counts in full.
  const delta = Math.max(elapsed, 0);
  const faded = model.flash * Math.exp(-delta / flashMs);
  const flash = Bool.match(faded < 0.01, { onTrue: () => 0, onFalse: () => faded });
  const dimmed = { ...model, flash };
  return Option.match(Option.fromNullOr(model.down), {
    onNone: () => still(dimmed),
    onSome: (down) => holding(dimmed, down, delta),
  });
};

export const step = (model: Model, message: Message): Step =>
  Message.match(message, {
    Struck: ({ velocity }) => struck(model, velocity),
    Lifted: () => lifted(model),
    Frame: ({ delta }) => framed(model, delta),
    Motion: ({ reduced }) =>
      still({ ...model, reducedMotion: reduced, flash: unlessReduced(reduced, model.flash) }),
  });

// Frames are needed while a hold is still to be reported or a flash is still fading.
const animating = (model: Model) =>
  model.flash > 0 || (model.down !== null && !model.down.reported);

export interface Hit {
  readonly pointerType: string;
  readonly pressure: number;
  // Where the pad was hit, from its centre, and the pad's half-size.
  readonly dx: number;
  readonly dy: number;
  readonly halfWidth: number;
  readonly halfHeight: number;
}
export const velocityOf = (hit: Hit) =>
  // A mouse always reports 0.5 and a screen without force sensing 0 or 0.5, so only a
  // pen or a touch with another reading is telling us about force.
  Bool.match(hit.pointerType !== "mouse" && hit.pressure > 0 && hit.pressure !== 0.5, {
    onTrue: () => clamp(hit.pressure, 0.05, 1),
    // Otherwise a pad is loudest in the middle and softer toward its edge, as a drum is.
    onFalse: () => {
      const off = Math.max(
        Math.abs(hit.dx) / Math.max(hit.halfWidth, 1),
        Math.abs(hit.dy) / Math.max(hit.halfHeight, 1),
      );
      return round(1 - (1 - softest) * clamp(off));
    },
  });

// Force and the place of the hit are only known to the element, so the press is
// read there.
/** Presses on `node`, each with how hard it was hit. */
export const strikes = (node: HTMLElement) =>
  presses(node, (event, box) =>
    velocityOf({
      pointerType: event.pointerType,
      pressure: event.pressure,
      dx: event.clientX - (box.left + box.width / 2),
      dy: event.clientY - (box.top + box.height / 2),
      halfWidth: box.width / 2,
      halfHeight: box.height / 2,
    }),
  );
export const Strike = Mount.makeStream("PadStrike", {}, strikes);

const color = Var.string("pad-color");
const flash = Var.number("pad-flash");
const pressed = When.data("pressed");
const lit = When.data("lit");
const radius = "15%";
const layer = Style.make({ position: "absolute", borderRadius: radius, pointerEvents: "none" });
const add = (declarations: Parameters<typeof Style.make>[0]) =>
  Style.merge(Style.make(declarations));

const skin = {
  root: Style.make({
    position: "relative",
    display: "block",
    width: "100%",
    aspectRatio: "1",
    borderRadius: radius,
    containerType: "inline-size",
    touchAction: "none",
    userSelect: "none",
    cursor: "pointer",
    outline: "none",
  }).pipe(
    Style.when(When.focusVisible, { outline: `2px solid ${tokens.accent}`, outlineOffset: "3px" }),
  ),
  // The recess in the faceplate that the pad sits in.
  well: layer.pipe(
    add({
      inset: "0",
      background: "#060607",
      boxShadow: "inset 0 1px 3px rgb(0 0 0 / 0.9), 0 0.5px 0 rgb(255 255 255 / 0.12)",
    }),
    Style.when(forced, { display: "none" }),
  ),
  // Light spilling from under a lit pad onto the faceplate.
  spill: layer.pipe(
    add({ inset: "4%", background: color, filter: "blur(7cqi)", opacity: "0" }),
    Style.when(When.motionSafe, { transition: "opacity 120ms ease-out" }),
    Style.when(lit, { opacity: "0.5" }),
    Style.when(pressed, { opacity: "0.85" }),
    Style.when(forced, { display: "none" }),
  ),
  // Translucent rubber: dark with a trace of its colour when off, glowing when lit.
  cap: layer.pipe(
    add({
      inset: "5%",
      backgroundColor: `color-mix(in srgb, ${color} 13%, #18191c)`,
      backgroundImage:
        "linear-gradient(180deg, rgb(255 255 255 / 0.12), transparent 42%, rgb(0 0 0 / 0.28))",
      boxShadow:
        "inset 0 0.5px 0 rgb(255 255 255 / 0.35), inset 0 -2cqi 4cqi rgb(0 0 0 / 0.35), 0 2.5cqi 3cqi -1cqi rgb(0 0 0 / 0.75)",
    }),
    Style.when(When.motionSafe, { transition: "transform 70ms ease-out" }),
    Style.when(lit, {
      backgroundColor: color,
      backgroundImage: `radial-gradient(circle at 50% 38%, rgb(255 255 255 / 0.5), transparent 62%), linear-gradient(180deg, rgb(255 255 255 / 0.18), transparent 42%, rgb(0 0 0 / 0.28))`,
    }),
    // Rubber gives under a finger: the pad sinks and its shadow closes up.
    Style.when(pressed, {
      transform: "translateY(1.2cqi) scale(0.985)",
      boxShadow:
        "inset 0 0.5px 0 rgb(255 255 255 / 0.3), inset 0 -1cqi 3cqi rgb(0 0 0 / 0.45), 0 0.8cqi 1cqi -0.5cqi rgb(0 0 0 / 0.85)",
    }),
    // In forced colours a pad is a square outlined in the button's colour. One that is lit
    // is filled with the highlight; one under the finger, edged in it.
    Style.when(forced, {
      boxSizing: "border-box",
      backgroundColor: "ButtonFace",
      backgroundImage: "none",
      border: "max(1px, 2.5cqi) solid ButtonText",
      boxShadow: "none",
    }),
    Style.when(When.all(forced, lit), {
      forcedColorAdjust: "none",
      backgroundImage: "none",
      backgroundColor: "Highlight",
      border: "max(1px, 2.5cqi) solid Highlight",
    }),
    Style.when(When.all(forced, lit, pressed), { borderColor: "ButtonText" }),
    Style.when(When.all(forced, pressed), { boxShadow: "none", borderColor: "Highlight" }),
  ),
  flash: layer.pipe(
    add({
      inset: "5%",
      background: `color-mix(in srgb, ${color} 35%, white)`,
      opacity: `calc(${flash} * 0.7)`,
    }),
    Style.when(forced, { display: "none" }),
  ),
};

export const subscriptions = (model: Model) => [
  HtmlSubscription.onMediaQuery(reducedMotion, (reduced) => Message.Motion({ reduced })),
  animating(model) && HtmlSubscription.onAnimationFrame((delta) => Message.Frame({ delta })),
];

// A press on the element becomes a strike, and its release a lift.
const struckBy = (press: Press<number>) =>
  Match.value(press).pipe(
    Match.tag("Down", ({ value }) => Message.Struck({ velocity: value })),
    Match.orElse(() => Message.Lifted()),
  );

/** A pad's semantics and input, put on an element of the caller's. */
export function padOn(
  element: Div<Message>,
  props: { readonly label: string; readonly status: string },
  model: Model,
) {
  const strike = Message.Struck({ velocity: 1 });
  const name = Match.value(props.status).pipe(
    Match.when("", () => props.label),
    Match.orElse((status) => `${props.label}, ${status}`),
  );
  return element
    .attrs({ role: "button", tabindex: "0", "aria-label": name })
    .attr("data-pressed", present(model.down !== null))
    .onMount(Strike().pipe(Mount.map(struckBy)))
    .on("blur", Message.Lifted())
    .on("keydown", ({ key }) => pressing(key, strike), {
      preventDefault: true,
    })
    .on("keyup", ({ key }) => pressing(key, Message.Lifted()));
}

export const Pad = Html.component({
  name: "Pad",
  props: Schema.Struct({
    label: Schema.String,
    // What the pad currently holds, e.g. "set" or "empty". Empty for none.
    status: Schema.String,
    // The backlight colour, as any CSS colour.
    color: Schema.String,
    lit: Schema.Boolean,
  }),
  message: Message,
  events: PadEvent,
  model: Model,
}).make({
  init: () => init(),
  update: ($, message) => {
    const next = step($.model, message);
    return $.set(next.model).emit(...next.events);
  },
  subscriptions: ({ model }) => subscriptions(model),
  view: (h, model) => {
    const down = present(model.down !== null);
    const glowing = present(h.props.lit);
    return padOn(h.div, h.props, model)
      .attr("data-lit", glowing)
      .pipe(css(skin.root, Var.bind(color, h.props.color), Var.bind(flash, round(model.flash))))
      .children(
        h.div.pipe(css(skin.well)),
        h.div.attr("data-lit", glowing).attr("data-pressed", down).pipe(css(skin.spill)),
        h.div.attr("data-lit", glowing).attr("data-pressed", down).pipe(css(skin.cap)),
        h.div.pipe(css(skin.flash)),
      );
  },
});
