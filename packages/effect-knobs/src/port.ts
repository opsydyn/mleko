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
import { Plug } from "./plug.ts";
import { Socket } from "./socket.ts";
import { Lamp, lampSize, type LampColour } from "./lamp.ts";
import { forced, forcedFocus, tokens } from "./skin.ts";
import { joinable, SignalKind, signalColours } from "./signal.ts";
import { signalFloor } from "./sockets.ts";

// A patch point in a rack's panel, seen face-on: a 3.5 mm jack behind its washer and hex
// nut, an output or an input. It says what the user wants: to pick up or put down a cable
// here, to cancel, or to unpatch. Which cables exist, and where they go, are the caller's.

const Direction = Schema.Literals(["Out", "In"]);
export type Direction = typeof Direction.Type;
/**
 * What it carries. The lamp shows control voltages by sign, and audio and pictures by
 * strength alone. A held cable is only offered ports it may go into.
 */
const Kind = SignalKind;
export type Kind = SignalKind;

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

/**
 * The port's spoken name: its label, then what it is joined to, or else the default it
 * takes with nothing plugged in, if it has one.
 */
export const portName = (label: string, joined: ReadonlyArray<string>, normal?: string) => {
  const alone = Option.match(Option.fromUndefinedOr(normal), {
    onNone: () => label,
    onSome: (from) => `${label}, taking ${from} by default`,
  });
  return Bool.match(joined.length === 0, {
    onTrue: () => alone,
    onFalse: () => `${label}, joined to ${listed(joined)}`,
  });
};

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

const Held = Schema.Struct({
  id: Schema.String,
  direction: Direction,
  /** What the held cable carries. Audio if not given. */
  kind: Schema.optionalKey(Kind),
});

const Props = Schema.Struct({
  /** Found by the cable overlay as `data-port`. */
  id: Schema.String,
  /** What it is, e.g. "Filter in". */
  label: Schema.String,
  direction: Direction,
  /** The labels of the ports at the other ends of its cables. */
  joined: Schema.Array(Schema.String),
  /**
   * Each cable's colour, the first plugged in first; a second plug stacks on the first. If
   * not given, each is the colour of this port's kind.
   */
  plugs: Schema.optionalKey(Schema.Array(Schema.String)),
  /** The end of a cable the user is holding, if any, wherever it is. */
  held: Schema.optionalKey(Held),
  /**
   * For an input that is normalled: the label of the output it takes while nothing is
   * plugged in, e.g. "Sequencer gate out".
   */
  normal: Schema.optionalKey(Schema.String),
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
  Option.exists(
    Option.fromUndefinedOr(props.held),
    (end) =>
      end.direction !== props.direction && joinable(end.kind ?? "Audio", props.kind ?? "Audio"),
  );

const portOn = (element: Builder<Message, "button">, props: PortProps) => {
  const here = holding(props);
  const accepts = accepting(props);
  const lamp = lampOf(props.level, props.kind ?? "Audio");
  return element
    .attrs({ type: "button", "aria-label": portName(props.label, props.joined, props.normal) })
    .attr(
      "aria-pressed",
      given(props.held, () => spelled(here)),
    )
    .attr("data-port", props.id)
    .attr("data-direction", props.direction)
    .attr("data-kind", props.kind ?? "Audio")
    .attr("data-normalled", present(props.normal !== undefined && props.joined.length === 0))
    .attr("data-plugs", String(props.joined.length))
    .attr("data-held", present(here))
    .attr("data-accepts", present(accepts))
    .attr("data-polarity", lamp.polarity)
    .on("click", Message.Pressed())
    .on("keydown", ({ key }) => keyed(key), { preventDefault: true });
};

const seat = Var.number("port-seat");
const stacked = Var.string("port-stack", { fallback: "0%" });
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
const polarityColours: Readonly<Record<Polarity, LampColour>> = {
  Positive: "Green",
  Negative: "Red",
  Off: "Green",
};

// The least width and height of what takes a press on a port, however small it is drawn.
const leastPress = "24px";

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
    aspectRatio: "1",
    containerType: "inline-size",
    touchAction: "none",
    userSelect: "none",
    cursor: "pointer",
    outline: "none",
    font: "inherit",
    borderRadius: "50%",
  }).pipe(
    // A finger needs 24px of it, however small the panel draws it. So a small port is
    // drawn at its panel's scale, and what takes the press reaches out round it to 24px;
    // a port drawn that size or larger takes the press on itself alone.
    Style.when(When.after, {
      content: '""',
      position: "absolute",
      inset: `min(0px, calc((100% - ${leastPress}) / 2))`,
      borderRadius: "50%",
    }),
    Style.when(When.focusVisible, { outline: `2px solid ${tokens.accent}`, outlineOffset: "3px" }),
    Style.when(forcedFocus, { outline: "2px solid Highlight" }),
  ),
  // The socket fills the port, under its plugs and lamp.
  socket: Style.make({ position: "absolute", inset: "0" }),
  // A seated plug: the `Plug` bit, sized to the port. It comes in from in front of the
  // panel, larger and fainter, and seats flush.
  plug: part.pipe(
    centred(68),
    add({
      boxShadow: "0 1.6cqi 3cqi rgb(0 0 0 / 0.6), inset 0 -1cqi 1.6cqi rgb(0 0 0 / 0.35)",
      transform: `scale(calc(1 + (1 - ${seat}) * 0.35))`,
      opacity: `${seat}`,
      translate: `${stacked} ${stacked}`,
    }),
    Style.when(forced, { border: "max(1px, 2.5cqi) solid CanvasText", boxShadow: "none" }),
  ),
  // The LED above the nut: a round lamp, placed there and sized to the port.
  lamp: part.pipe(add({ width: "13%", height: "13%", right: "0", top: "0" })),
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
    // With no colours given, each plug is the colour of this port's kind of cable.
    const colours =
      h.props.plugs ?? h.props.joined.map(() => signalColours[h.props.kind ?? "Audio"]);
    const lamp = lampOf(h.props.level, h.props.kind ?? "Audio");
    return portOn(h.button, h.props)
      .pipe(css(skin.root, Var.bind(seat, round(model.seat))))
      .children(
        Socket(h, { held: holding(h.props), accepts: accepting(h.props) }).pipe(css(skin.socket)),
        ...colours.map((colour, i) =>
          Plug(h, { colour })
            .attr("data-part", "plug")
            .pipe(css(skin.plug, Var.bind(stacked, `${i * stackStep}%`))),
        ),
        // Green, or red for a control signal below zero.
        Lamp(h, { kind: "Round", colour: polarityColours[lamp.polarity], level: lamp.strength })
          .attr("data-polarity", lamp.polarity)
          .pipe(css(skin.lamp, Var.bind(lampSize, "13cqi"))),
      );
  },
});
