import { UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool, Match, Schema } from "effect";

import { round, type Builder } from "./control.ts";
import { present, pressing, spelled } from "./decide.ts";
import { ticked } from "./feedback.ts";
import { atRest, spring } from "./motion.ts";
import { forced, tokens } from "./skin.ts";
import { signalFloor, turnedMetal } from "./sockets.ts";

// A jack socket with its plug. Whether anything is connected is the caller's to say:
// the jack reports that the user wants the plug in or out, and draws the plug wherever
// the connection is. What is on the other end of the cable is the caller's business.
export const JackEvent = UiSchema.TaggedEnum({
  // The user wants the plug in, or wants it out.
  Plugged: { plugged: Schema.Boolean },
});
type JackEvent = (typeof JackEvent)["Type"];

export const Message = UiSchema.TaggedEnum({
  Pressed: {},
  Frame: { delta: Schema.Number },
  Motion: { reduced: Schema.Boolean },
});
export type Message = (typeof Message)["Type"];

const Model = Schema.Struct({
  // How far in the plug is drawn, from 0 out to 1 home, and how fast it is moving.
  seat: Schema.Number,
  velocity: Schema.Number,
  reducedMotion: Schema.Boolean,
});
export type Model = (typeof Model)["Type"];

/** What the caller knows about the connection. */
export interface Socket {
  readonly connected: boolean;
  // Asked for and not yet answered, as while a browser asks permission.
  readonly pending: boolean;
}

// While it waits to be let in, the plug rests at the mouth of the socket.
export const half = 0.5;
const reducedMotion = "(prefers-reduced-motion: reduce)";

/** Where the plug belongs for this connection. */
export const target = (socket: Socket) =>
  Match.value(socket).pipe(
    Match.when({ connected: true }, () => 1),
    Match.when({ pending: true }, () => half),
    Match.orElse(() => 0),
  );

/** A plug starts wherever the connection already is, so a page that loads connected does not animate. */
export const init = (socket: Socket): Model => ({
  seat: target(socket),
  velocity: 0,
  reducedMotion: false,
});

export interface Step {
  readonly model: Model;
  readonly events: ReadonlyArray<JackEvent>;
  // Set on the frame the plug comes to rest fully home.
  readonly seated?: true;
}

const still = (model: Model): Step => ({ model, events: [] });

// A press on an empty socket asks for the plug; on one that is connected, or waiting
// to be, it asks for it back.
const pressed = (model: Model, socket: Socket): Step => ({
  model,
  events: [JackEvent.Plugged({ plugged: !(socket.connected || socket.pending) })],
});

const framed = (model: Model, socket: Socket, delta: number): Step => {
  const goal = target(socket);
  const before = { position: model.seat, velocity: model.velocity };
  const motion = Bool.match(model.reducedMotion, {
    onTrue: () => ({ position: goal, velocity: 0 }),
    onFalse: () => spring(before, goal, delta),
  });
  const moved = { ...model, seat: motion.position, velocity: motion.velocity };
  // Arriving home counts once: on the frame it comes to rest there.
  const arrived = goal === 1 && !atRest(before, 1) && atRest(motion, 1);
  return Bool.match(arrived, {
    onTrue: () => ({ model: moved, events: [], seated: true as const }),
    onFalse: () => still(moved),
  });
};

export const step = (model: Model, message: Message, socket: Socket): Step =>
  Message.match(message, {
    Pressed: () => pressed(model, socket),
    Frame: ({ delta }) => framed(model, socket, delta),
    Motion: ({ reduced }) => still({ ...model, reducedMotion: reduced }),
  });

// The click a step makes: one, as the plug seats, with feedback on.
const ticks = (next: Step, feedback: boolean) =>
  Bool.match(next.seated === true && feedback, {
    onTrue: () => [ticked()],
    onFalse: () => [],
  });

const subscriptions = (model: Model, socket: Socket) => [
  HtmlSubscription.onMediaQuery(reducedMotion, (reduced) => Message.Motion({ reduced })),
  !atRest({ position: model.seat, velocity: model.velocity }, target(socket)) &&
    HtmlSubscription.onAnimationFrame((delta) => Message.Frame({ delta })),
];

interface JackProps {
  readonly label: string;
  readonly connected: boolean;
  readonly pending?: boolean;
  readonly device?: string;
  readonly signal?: number;
}
const socketOf = (props: JackProps): Socket => ({
  connected: props.connected,
  pending: props.pending === true,
});
// What it is connected to is part of its name, once there is something to name.
const nameOf = (props: JackProps) =>
  Match.value(props).pipe(
    Match.when(
      { connected: true, device: Match.string },
      ({ label, device }) => `${label}, ${device}`,
    ),
    Match.orElse(({ label }) => label),
  );
// Whether the signal lamp is lit: something is connected, and it is making sound.
const signalling = (props: JackProps) => props.connected && (props.signal ?? 0) > signalFloor;

// The jack's semantics and input, kept apart from its skin.
const jackOn = (element: Builder<Message, "button">, props: JackProps) =>
  element
    .attrs({
      type: "button",
      role: "switch",
      "aria-label": nameOf(props),
      "aria-checked": spelled(props.connected),
    })
    .attr(
      "aria-busy",
      Bool.match(props.pending === true, { onTrue: () => "true", onFalse: () => undefined }),
    )
    .attr("data-connected", present(props.connected))
    .attr("data-pending", present(props.pending === true))
    .attr("data-signal", present(signalling(props)))
    .on("click", Message.Pressed())
    // A button already presses on Enter and Space; this keeps the page from scrolling too.
    .on("keydown", ({ key }) => pressing(key, Message.Pressed()), { preventDefault: true });

const seat = Var.number("jack-seat");
const connected = When.data("connected");
const pending = When.data("pending");
const signal = When.data("signal");
const part = Style.make({ position: "absolute", pointerEvents: "none" });
const add = (declarations: Parameters<typeof Style.make>[0]) =>
  Style.merge(Style.make(declarations));
// With colours forced the browser takes every gradient, and the jack is nothing else: its
// parts are lines in the text colour, its mouth and cable filled.
const drawn = {
  boxSizing: "border-box",
  border: "1px solid CanvasText",
  boxShadow: "none",
} as const;
// Turned metal, lit from above, the same on the collar and the plug's barrel.
const metal = turnedMetal;

const skin = {
  // Seen from the side: the socket's collar at the top of the panel, and the plug
  // coming up into it from below on its cable.
  root: Style.make({
    appearance: "none",
    border: "0",
    padding: "0",
    margin: "0",
    background: "none",
    position: "relative",
    display: "block",
    width: "100%",
    aspectRatio: "1 / 1.9",
    containerType: "inline-size",
    overflow: "hidden",
    touchAction: "none",
    userSelect: "none",
    cursor: "pointer",
    outline: "none",
    font: "inherit",
    borderRadius: "8cqi",
  }).pipe(
    Style.when(When.focusVisible, { outline: `2px solid ${tokens.accent}`, outlineOffset: "3px" }),
  ),
  // The plug and its cable move as one. Out, the whole barrel shows below the collar;
  // home, the barrel is inside and only the boot is left.
  plug: part.pipe(add({ inset: "0", transform: `translateY(calc((1 - ${seat}) * 46cqi))` })),
  cable: part.pipe(
    add({
      left: "41%",
      width: "18%",
      top: "92cqi",
      height: "200cqi",
      background: "linear-gradient(90deg, #0c0c0d, #2b2c30 45%, #131315)",
    }),
    Style.when(forced, { forcedColorAdjust: "none", background: "CanvasText" }),
  ),
  // The moulded grip, tapering to the cable.
  boot: part.pipe(
    add({
      left: "27%",
      width: "46%",
      top: "56cqi",
      height: "40cqi",
      borderRadius: "5cqi 5cqi 14cqi 14cqi",
      background: "linear-gradient(90deg, #101012, #34363b 40%, #1a1b1e 70%, #0b0b0c)",
      boxShadow: "inset 0 1cqi 0 rgb(255 255 255 / 0.14), 0 2cqi 4cqi rgb(0 0 0 / 0.6)",
    }),
    Style.when(forced, { ...drawn, background: "Canvas" }),
  ),
  // Tip, ring and sleeve, parted by their insulating bands.
  barrel: part.pipe(
    add({
      left: "39%",
      width: "22%",
      top: "10cqi",
      height: "48cqi",
      borderRadius: "11cqi 11cqi 2cqi 2cqi",
      backgroundImage: `linear-gradient(180deg, transparent 0 22%, #111113 22% 26%, transparent 26% 40%, #111113 40% 44%, transparent 44%), ${metal}`,
      boxShadow: "inset 0 0.5px 0 rgb(255 255 255 / 0.8)",
    }),
    Style.when(forced, { ...drawn, backgroundImage: "none", backgroundColor: "Canvas" }),
  ),
  // The socket's threaded collar and its nut, fixed to the panel.
  collar: part.pipe(
    add({
      left: "22%",
      width: "56%",
      top: "0",
      height: "58cqi",
      borderRadius: "4cqi 4cqi 10cqi 10cqi",
      backgroundImage: `repeating-linear-gradient(180deg, rgb(0 0 0 / 0.22) 0 1px, transparent 1px 4px), ${metal}`,
      boxShadow:
        "inset 0 0.5px 0 rgb(255 255 255 / 0.7), inset 0 -3cqi 5cqi rgb(0 0 0 / 0.45), 0 4cqi 6cqi -2cqi rgb(0 0 0 / 0.75)",
    }),
    Style.when(forced, { ...drawn, backgroundImage: "none", backgroundColor: "Canvas" }),
  ),
  // The mouth the plug goes into, dark until something is in it.
  mouth: part.pipe(
    add({
      left: "33%",
      width: "34%",
      top: "46cqi",
      height: "12cqi",
      borderRadius: "0 0 6cqi 6cqi",
      background: "#050506",
      boxShadow: "inset 0 2cqi 3cqi rgb(0 0 0 / 0.9)",
    }),
    Style.when(forced, { forcedColorAdjust: "none", background: "CanvasText", boxShadow: "none" }),
  ),
  // The lamp beside the socket: lit while connected, brighter while signal arrives,
  // and breathing while the socket waits to be let in.
  lamp: part.pipe(
    add({
      right: "3%",
      top: "22cqi",
      width: "12cqi",
      height: "12cqi",
      borderRadius: "50%",
      background: `color-mix(in srgb, ${tokens.accent} 18%, #0b0b0c)`,
      boxShadow: "inset 0 1px 2px rgb(0 0 0 / 0.8)",
    }),
    Style.when(When.motionSafe, { transition: "background 80ms linear, box-shadow 80ms linear" }),
    Style.when(pending, { background: `color-mix(in srgb, ${tokens.accent} 45%, #0b0b0c)` }),
    Style.when(connected, { background: `color-mix(in srgb, ${tokens.accent} 60%, #0b0b0c)` }),
    Style.when(signal, {
      background: `radial-gradient(circle at 40% 34%, #ffffff, ${tokens.accent} 55%)`,
      boxShadow: `0 0 6cqi ${tokens.accent}`,
    }),
    // A ring dark, and filled with the highlight while the socket is connected.
    Style.when(forced, { ...drawn, background: "Canvas" }),
    Style.when(When.all(forced, connected), {
      ...drawn,
      forcedColorAdjust: "none",
      background: "Highlight",
    }),
  ),
};

export const Jack = Html.component({
  name: "Jack",
  props: Schema.Struct({
    /** What the socket is, e.g. "Line in". */
    label: Schema.String,
    connected: Schema.Boolean,
    /** Asked for and not yet answered: the plug waits at the mouth of the socket. */
    pending: Schema.optionalKey(Schema.Boolean),
    /** What is on the other end, once connected, e.g. the input device's name. */
    device: Schema.optionalKey(Schema.String),
    /** How loud what is arriving is, from 0 to 1. Lights the lamp. */
    signal: Schema.optionalKey(Schema.Number),
    /** A click, and a nudge where the device vibrates, as the plug seats. */
    feedback: Schema.optionalKey(Schema.Boolean),
  }),
  message: Message,
  events: JackEvent,
  model: Model,
}).make({
  init: ({ props }) => init(socketOf(props)),
  update: ($, message) => {
    const next = step($.model, message, socketOf($.props));
    return $.set(next.model)
      .emit(...next.events)
      .run(...ticks(next, $.props.feedback === true));
  },
  subscriptions: ({ model, props }) => subscriptions(model, socketOf(props)),
  view: (h, model) => {
    const lit = {
      connected: present(h.props.connected),
      pending: present(h.props.pending === true),
      signal: present(signalling(h.props)),
    };
    return jackOn(h.button, h.props)
      .pipe(css(skin.root, Var.bind(seat, round(model.seat))))
      .children(
        // The mouth sits behind the plug, so a plug that is home fills it.
        h.span.pipe(css(skin.mouth)),
        h.span
          .pipe(css(skin.plug))
          .children(
            h.span.pipe(css(skin.cable)),
            h.span.pipe(css(skin.barrel)),
            h.span.pipe(css(skin.boot)),
          ),
        h.span.pipe(css(skin.collar)),
        h.span
          .attr("data-connected", lit.connected)
          .attr("data-pending", lit.pending)
          .attr("data-signal", lit.signal)
          .pipe(css(skin.lamp)),
      );
  },
});
