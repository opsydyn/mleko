import { UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool, Match, Number as Num, Option, Schema } from "effect";

import { round, type Builder } from "./control.ts";
import { given, present, spelled } from "./decide.ts";
import { ticked } from "./feedback.ts";
import { init as seatAt, Message as Seat, step as seatStep, target, type Model } from "./jack.ts";
import { atRest } from "./motion.ts";
import { forced, forcedFocus, tokens } from "./skin.ts";
import { signalFloor, turnedMetal } from "./sockets.ts";

// A patch point in a rack's panel, seen face-on: a 3.5 mm jack behind its washer and hex
// nut, an output or an input. It says what the user wants: to pick up or put down a cable
// here, to cancel, or to unpatch. Which cables exist, and where they go, are the caller's.

const Direction = Schema.Literals(["Out", "In"]);
export type Direction = typeof Direction.Type;
/** What the lamp shows: control voltages by sign, audio by loudness alone. */
const Kind = Schema.Literals(["Audio", "Control"]);
export type Kind = typeof Kind.Type;

export const PortEvent = UiSchema.TaggedEnum({
  // A press or Enter: pick up a cable here, or bring the held one here.
  Pressed: {},
  // Escape: put the held cable down.
  Cancelled: {},
  // Delete or Backspace: take this port's cables out.
  Unpatched: {},
});

export const Message = UiSchema.TaggedEnum({
  Pressed: {},
  Cancelled: {},
  Unpatched: {},
  Frame: { delta: Schema.Number },
  Motion: { reduced: Schema.Boolean },
});
type Message = (typeof Message)["Type"];

/** "A", "A and B", "A, B and C". */
const listed = (names: ReadonlyArray<string>) =>
  Match.value(names.length).pipe(
    Match.when(1, () => names[0]!),
    Match.orElse(() => `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`),
  );

/** The port's spoken name: its label, then what it is joined to, if anything. */
export const portName = (label: string, joined: ReadonlyArray<string>) =>
  Bool.match(joined.length === 0, {
    onTrue: () => label,
    onFalse: () => `${label}, joined to ${listed(joined)}`,
  });

type Polarity = "Positive" | "Negative" | "Off";

/** How the lamp is lit for a level from -1 to 1. Below the noise floor it is dark. */
export const lampOf = (level: number | undefined, kind: Kind) => {
  const reading = Option.filter(Option.fromUndefinedOr(level), Number.isFinite);
  const strength = Option.match(reading, {
    onNone: () => 0,
    onSome: (value) => Num.clamp(Math.abs(value), { minimum: 0, maximum: 1 }),
  });
  const negative = kind === "Control" && Option.getOrElse(reading, () => 0) < 0;
  return Match.value({ lit: strength > signalFloor, negative }).pipe(
    Match.when({ lit: false }, () => ({ polarity: "Off" as Polarity, strength: 0 })),
    Match.when({ negative: true }, () => ({ polarity: "Negative" as Polarity, strength })),
    Match.orElse(() => ({ polarity: "Positive" as Polarity, strength })),
  );
};

const Held = Schema.Struct({ id: Schema.String, direction: Direction });

const Props = Schema.Struct({
  /** Found by the cable overlay as `data-port`. */
  id: Schema.String,
  /** What it is, e.g. "Filter in". */
  label: Schema.String,
  direction: Direction,
  /** The labels of the ports at the other ends of its cables. */
  joined: Schema.Array(Schema.String),
  /** Each cable's colour, the first plugged in first; a second plug stacks on the first. */
  plugs: Schema.optionalKey(Schema.Array(Schema.String)),
  /** The end of a cable the user is holding, if any, wherever it is. */
  held: Schema.optionalKey(Held),
  /** The signal's level, from -1 to 1. Lights the lamp. */
  level: Schema.optionalKey(Schema.Number),
  kind: Schema.optionalKey(Kind),
  /** A click, and a nudge where the device vibrates, as a plug seats. */
  feedback: Schema.optionalKey(Schema.Boolean),
});
type PortProps = typeof Props.Type;

// The plug's motion is the jack's: it comes home with some weight and clicks once.
const socketOf = (props: PortProps) => ({ connected: props.joined.length > 0, pending: false });

const reducedMotion = "(prefers-reduced-motion: reduce)";
const subscriptions = (model: Model, props: PortProps) => [
  HtmlSubscription.onMediaQuery(reducedMotion, (reduced) => Message.Motion({ reduced })),
  !atRest({ position: model.seat, velocity: model.velocity }, target(socketOf(props))) &&
    HtmlSubscription.onAnimationFrame((delta) => Message.Frame({ delta })),
];

const keyed = (key: string) =>
  Match.value(key).pipe(
    Match.whenOr(" ", "Enter", () => Message.Pressed()),
    Match.when("Escape", () => Message.Cancelled()),
    Match.whenOr("Delete", "Backspace", () => Message.Unpatched()),
    Match.orElse(() => undefined),
  );

// The port's semantics and input, kept apart from its skin.
// Whether this is the end being held, and whether it would take the held cable. The skin's
// parts carry these too, as pleat's conditions test the element they style.
const holding = (props: PortProps) =>
  Option.exists(Option.fromUndefinedOr(props.held), (end) => end.id === props.id);
const accepting = (props: PortProps) =>
  Option.exists(Option.fromUndefinedOr(props.held), (end) => end.direction !== props.direction);

const portOn = (element: Builder<Message, "button">, props: PortProps) => {
  const here = holding(props);
  const accepts = accepting(props);
  const lamp = lampOf(props.level, props.kind ?? "Audio");
  return element
    .attrs({ type: "button", "aria-label": portName(props.label, props.joined) })
    .attr(
      "aria-pressed",
      given(props.held, () => spelled(here)),
    )
    .attr("data-port", props.id)
    .attr("data-direction", props.direction)
    .attr("data-plugs", String(props.joined.length))
    .attr("data-held", present(here))
    .attr("data-accepts", present(accepts))
    .attr("data-polarity", lamp.polarity)
    .on("click", Message.Pressed())
    .on("keydown", ({ key }) => keyed(key), { preventDefault: true });
};

const seat = Var.number("port-seat");
const glow = Var.number("port-glow");
const plugColour = Var.string("port-plug", { fallback: "#26272b" });
const held = When.data("held");
const accepts = When.data("accepts");
const positive = When.data("polarity", "Positive");
const negative = When.data("polarity", "Negative");
// In forced colours: a drawn ring for the washer and one for the bushing, and the mouth
// filled in the text colour, so a port reads as a socket and not a dot.
const forcedRing = (width: string) =>
  Style.when(forced, {
    boxSizing: "border-box",
    background: "Canvas",
    border: `max(1px, ${width}) solid CanvasText`,
    boxShadow: "none",
  });
const part = Style.make({ position: "absolute", pointerEvents: "none", borderRadius: "50%" });
const add = (declarations: Parameters<typeof Style.make>[0]) =>
  Style.merge(Style.make(declarations));
const centred = (size: number) =>
  add({
    width: `${size}%`,
    height: `${size}%`,
    left: `${(100 - size) / 2}%`,
    top: `${(100 - size) / 2}%`,
  });
// A lit LED behind its lens: dark tinted glass until driven.
const led = (colour: string) => ({
  background: `color-mix(in srgb, ${colour} calc(25% + ${glow} * 75%), #0b0d0c)`,
  boxShadow: `inset 0 1px 1px rgb(0 0 0 / 0.6), 0 0 calc(${glow} * 7cqi) color-mix(in srgb, ${colour} calc(${glow} * 70%), transparent)`,
});

const skin = {
  root: Style.make({
    appearance: "none",
    border: "0",
    padding: "0",
    margin: "0",
    background: "none",
    position: "relative",
    display: "block",
    width: "100%",
    minWidth: "24px",
    aspectRatio: "1",
    containerType: "inline-size",
    touchAction: "none",
    userSelect: "none",
    cursor: "pointer",
    outline: "none",
    font: "inherit",
    borderRadius: "50%",
  }).pipe(
    Style.when(When.focusVisible, { outline: `2px solid ${tokens.accent}`, outlineOffset: "3px" }),
    Style.when(forcedFocus, { outline: "2px solid Highlight" }),
  ),
  // The washer, spun on a lathe: fine rings round its face.
  washer: part.pipe(
    centred(82),
    add({
      backgroundImage: `repeating-radial-gradient(circle, rgb(0 0 0 / 0.1) 0 0.6cqi, transparent 0.6cqi 1.6cqi), radial-gradient(circle at 42% 30%, #f2f3f5, #a3a6ac 55%, #6a6d73)`,
      boxShadow: "0 1.5cqi 2.5cqi rgb(0 0 0 / 0.55), inset 0 0.5px 0 rgb(255 255 255 / 0.6)",
    }),
    // A free input, while a cable is held from an output: a fine ring, as a lit panel
    // marking would be, and nothing brighter.
    Style.when(accepts, {
      boxShadow: `0 0 0 0.8cqi color-mix(in srgb, ${tokens.accent} 70%, transparent), 0 1.5cqi 2.5cqi rgb(0 0 0 / 0.55)`,
    }),
    forcedRing("3cqi"),
    Style.when(When.all(forced, accepts), { borderColor: "Highlight" }),
  ),
  // The hex nut: its six flats catch the light from above at different strengths.
  nut: part.pipe(
    centred(64),
    add({
      borderRadius: "0",
      clipPath: "polygon(25% 6%, 75% 6%, 100% 50%, 75% 94%, 25% 94%, 0 50%)",
      background:
        // From 30deg each band is one flat: upper right, lower right, bottom, lower left,
        // upper left, top, lit from above and a little to the left.
        "conic-gradient(from 30deg, #c9ccd1 0 60deg, #7b7e84 60deg 120deg, #63666c 120deg 180deg, #a3a6ac 180deg 240deg, #f6f7f8 240deg 300deg, #eef0f2 300deg 360deg)",
    }),
    Style.when(forced, { display: "none" }),
  ),
  // The threaded bushing the nut runs on, its threads seen end-on as rings.
  bushing: part.pipe(
    centred(42),
    add({
      backgroundImage: `repeating-radial-gradient(circle, rgb(0 0 0 / 0.28) 0 0.5cqi, transparent 0.5cqi 1.4cqi), ${turnedMetal}`,
      boxShadow: "inset 0 0.8cqi 1.4cqi rgb(0 0 0 / 0.5)",
    }),
    forcedRing("2.5cqi"),
  ),
  // The bore the plug goes into.
  bore: part.pipe(
    centred(24),
    add({ background: "#040405", boxShadow: "inset 0 1.2cqi 1.6cqi rgb(0 0 0 / 1)" }),
    Style.when(held, { boxShadow: `inset 0 1.2cqi 1.6cqi #000, 0 0 0 0.8cqi ${tokens.accent}` }),
    Style.when(forced, { background: "CanvasText", boxShadow: "none" }),
    Style.when(When.all(forced, held), { background: "Highlight", boxShadow: "none" }),
  ),
  // A plug seen end-on: its ribbed moulded boot in the cable's colour, matte, with one soft
  // highlight, and the cable leaving from its centre. It comes in from in front of the
  // panel, larger and fainter, and seats flush.
  plug: part.pipe(
    centred(68),
    add({
      backgroundImage: `radial-gradient(circle, #0d0d0f 0 15%, color-mix(in srgb, ${plugColour} 70%, #000) 16% 20%, transparent 21%), repeating-conic-gradient(rgb(0 0 0 / 0.16) 0 5deg, transparent 5deg 15deg), radial-gradient(circle at 38% 30%, color-mix(in srgb, ${plugColour} 78%, #fff), ${plugColour} 50%, color-mix(in srgb, ${plugColour} 62%, #000))`,
      boxShadow: "0 1.6cqi 3cqi rgb(0 0 0 / 0.6), inset 0 -1cqi 1.6cqi rgb(0 0 0 / 0.35)",
      transform: `scale(calc(1 + (1 - ${seat}) * 0.35))`,
      opacity: `${seat}`,
    }),
    // A plug as a ring round the cable, both in the text colour: system colours alone, so
    // the browser may keep the gradient.
    Style.when(forced, {
      forcedColorAdjust: "none",
      boxSizing: "border-box",
      backgroundImage: "radial-gradient(circle, CanvasText 0 22%, Canvas 23%)",
      border: "max(1px, 2.5cqi) solid CanvasText",
      boxShadow: "none",
    }),
  ),
  // The LED above the nut, lit by level: green, or red for a control signal below zero.
  lamp: part.pipe(
    add({ width: "13%", height: "13%", right: "0", top: "0", ...led("#39e06a") }),
    Style.when(When.motionSafe, { transition: "background 60ms linear, box-shadow 60ms linear" }),
    Style.when(negative, led("#ff3b30")),
    Style.when(positive, led("#39e06a")),
    // Dark, a ring; lit, filled, whichever way the signal goes.
    Style.when(forced, {
      boxSizing: "border-box",
      background: "Canvas",
      border: "1px solid CanvasText",
      boxShadow: "none",
    }),
    Style.when(When.all(forced, positive), { background: "CanvasText" }),
    Style.when(When.all(forced, negative), { background: "CanvasText" }),
  ),
};

// Stacked plugs sit one on the back of the next, each nudged down and right so the edge of
// the one beneath shows, as a stack of real plugs does.
const stackStep = 5;

export const Port = Html.component({
  name: "Port",
  props: Props,
  message: Message,
  events: PortEvent,
  model: Schema.Struct({
    seat: Schema.Number,
    velocity: Schema.Number,
    reducedMotion: Schema.Boolean,
  }),
}).make({
  init: ({ props }) => seatAt(socketOf(props)),
  update: ($, message) =>
    Message.match(message, {
      Pressed: () => $.emit(PortEvent.Pressed()),
      Cancelled: () => $.emit(PortEvent.Cancelled()),
      Unpatched: () => $.emit(PortEvent.Unpatched()),
      Frame: ({ delta }) => {
        const next = seatStep($.model, Seat.Frame({ delta }), socketOf($.props));
        return $.set(next.model).run(
          ...Bool.match(next.seated === true && $.props.feedback === true, {
            onTrue: () => [ticked()],
            onFalse: () => [],
          }),
        );
      },
      Motion: ({ reduced }) => $.set({ ...$.model, reducedMotion: reduced }),
    }),
  subscriptions: ({ model, props }) => subscriptions(model, props),
  view: (h, model) => {
    const colours = h.props.plugs ?? h.props.joined.map(() => "#26272b");
    const lamp = lampOf(h.props.level, h.props.kind ?? "Audio");
    return portOn(h.button, h.props)
      .pipe(css(skin.root, Var.bind(seat, round(model.seat)), Var.bind(glow, round(lamp.strength))))
      .children(
        h.span.attr("data-accepts", present(accepting(h.props))).pipe(css(skin.washer)),
        h.span.pipe(css(skin.nut)),
        h.span.pipe(css(skin.bushing)),
        h.span.attr("data-held", present(holding(h.props))).pipe(css(skin.bore)),
        ...colours.map((colour, i) =>
          h.span
            .attr("data-part", "plug")
            .attr("style", `translate: ${i * stackStep}% ${i * stackStep}%`)
            .pipe(css(skin.plug, Var.bind(plugColour, colour))),
        ),
        h.span.attr("data-polarity", lamp.polarity).pipe(css(skin.lamp)),
      );
  },
});
