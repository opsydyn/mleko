import { Mount, UiSchema } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Effect, Queue, Schema, Stream } from "effect";

import { round } from "./control";
import { tokens, turn } from "./skin";

// An endless wheel. It has no value of its own: it reports how far it turned, in
// turns, clockwise positive, and whether a hand is on it.
export const JogEvent = UiSchema.TaggedEnum({
  Turned: { turns: Schema.Number },
  Held: { held: Schema.Boolean },
});
type JogEvent = (typeof JogEvent)["Type"];

const point = { x: Schema.Number, y: Schema.Number };
export const Message = UiSchema.TaggedEnum({
  // A press, with the wheel's centre as it was on screen at that moment.
  Grabbed: { ...point, cx: Schema.Number, cy: Schema.Number },
  Moved: point,
  Released: {},
  Nudged: { turns: Schema.Number },
  Frame: { delta: Schema.Number },
  Motion: { reduced: Schema.Boolean },
});
export type Message = (typeof Message)["Type"];

export const Model = Schema.Struct({
  // Where the platter is drawn, in turns within [0, 1).
  angle: Schema.Number,
  // Turns per second. Measured while held, spent as momentum once released.
  velocity: Schema.Number,
  drag: Schema.NullOr(
    Schema.Struct({
      cx: Schema.Number,
      cy: Schema.Number,
      // The pointer's angle at the last move, or null while it crosses the centre.
      at: Schema.NullOr(Schema.Number),
      // Turns since the last frame, from which the hand's speed is measured.
      swept: Schema.Number,
    }),
  ),
  reducedMotion: Schema.Boolean,
});
export type Model = (typeof Model)["Type"];

// Within this many pixels of the centre a pointer's angle is too jumpy to use.
const deadRadius = 10;
// Velocity lost per second while coasting, and the speed below which the wheel is still.
const friction = 1.6;
const stillness = 0.03;
const maxFrameMs = 64;
const reducedMotion = "(prefers-reduced-motion: reduce)";

const wrap = (turns: number) => turns - Math.round(turns);
const within = (turns: number) => turns - Math.floor(turns);

function angleAt(cx: number, cy: number, x: number, y: number) {
  const dx = x - cx;
  const dy = y - cy;
  // Screen y grows downward, so a growing angle is a clockwise turn.
  return Math.hypot(dx, dy) < deadRadius ? null : Math.atan2(dy, dx) / (2 * Math.PI);
}

export const init = (): Model => ({ angle: 0, velocity: 0, drag: null, reducedMotion: false });

export interface Step {
  readonly model: Model;
  readonly events: ReadonlyArray<JogEvent>;
}
const turned = (model: Model, turns: number): Step =>
  turns === 0
    ? { model, events: [] }
    : {
        model: { ...model, angle: within(model.angle + turns) },
        events: [JogEvent.Turned({ turns })],
      };

export function step(model: Model, message: Message): Step {
  switch (message._tag) {
    case "Grabbed": {
      const { cx, cy, x, y } = message;
      // A hand on the platter stops it, as it does a record.
      return {
        model: { ...model, velocity: 0, drag: { cx, cy, at: angleAt(cx, cy, x, y), swept: 0 } },
        events: [JogEvent.Held({ held: true })],
      };
    }
    case "Moved": {
      const { drag } = model;
      if (drag === null) return { model, events: [] };
      const at = angleAt(drag.cx, drag.cy, message.x, message.y);
      const turns = at === null || drag.at === null ? 0 : wrap(at - drag.at);
      return turned({ ...model, drag: { ...drag, at, swept: drag.swept + turns } }, turns);
    }
    case "Released": {
      if (model.drag === null) return { model, events: [] };
      const coasts = !model.reducedMotion && Math.abs(model.velocity) >= stillness;
      return {
        model: { ...model, drag: null, velocity: coasts ? model.velocity : 0 },
        events: [JogEvent.Held({ held: false })],
      };
    }
    case "Nudged":
      return turned({ ...model, velocity: 0 }, message.turns);
    case "Frame": {
      const seconds = Math.min(Math.max(message.delta, 0), maxFrameMs) / 1000;
      if (seconds === 0) return { model, events: [] };
      if (model.drag !== null) {
        // Smoothed, so one hurried or idle frame does not set the momentum.
        const velocity = 0.5 * model.velocity + 0.5 * (model.drag.swept / seconds);
        return {
          model: {
            ...model,
            velocity: Math.abs(velocity) < stillness ? 0 : velocity,
            drag: { ...model.drag, swept: 0 },
          },
          events: [],
        };
      }
      const slowed = model.velocity * Math.exp(-friction * seconds);
      const velocity = Math.abs(slowed) < stillness ? 0 : slowed;
      // The distance covered while slowing from one speed to the other.
      return turned({ ...model, velocity }, (model.velocity - slowed) / friction);
    }
    case "Motion":
      return {
        model: {
          ...model,
          reducedMotion: message.reduced,
          velocity: message.reduced && model.drag === null ? 0 : model.velocity,
        },
        events: [],
      };
  }
}

interface Grabbed {
  readonly x: number;
  readonly y: number;
  readonly cx: number;
  readonly cy: number;
}
// The view cannot know where the wheel is on screen, so the press is read from the
// element itself, which also keeps the rest of the drag coming to it.
export const Grab = Mount.makeStream("JogGrab", {}, (node: HTMLElement) =>
  Stream.callback<Grabbed>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const listener = (event: PointerEvent) => {
          if (event.button !== 0) return;
          const box = node.getBoundingClientRect();
          Queue.offerUnsafe(queue, {
            x: event.clientX,
            y: event.clientY,
            cx: box.left + box.width / 2,
            cy: box.top + box.height / 2,
          });
          // A pointer that is already gone cannot be captured; the grab still stands
          // and simply ends when the pointer leaves the wheel.
          try {
            node.setPointerCapture(event.pointerId);
          } catch {}
        };
        node.addEventListener("pointerdown", listener);
        return () => node.removeEventListener("pointerdown", listener);
      }),
      (remove) => Effect.sync(remove),
    ),
  ),
);

const step96 = 1 / 96;
const nudges: Readonly<Record<string, number>> = {
  ArrowUp: step96,
  ArrowRight: step96,
  ArrowDown: -step96,
  ArrowLeft: -step96,
  PageUp: 1 / 8,
  PageDown: -1 / 8,
};

const held = When.data("pressed");
const layer = Style.make({ position: "absolute", borderRadius: "50%", pointerEvents: "none" });
const add = (declarations: Parameters<typeof Style.make>[0]) =>
  Style.merge(Style.make(declarations));
const rotation = `rotate(calc(${turn} * 360deg))`;
const annulus = "radial-gradient(closest-side, transparent 93%, #000 94% 98.5%, transparent 99%)";
const marker = (rest: string) =>
  `conic-gradient(from calc(${turn} * 360deg - 14deg), ${tokens.accent} 0 28deg, ${rest} 0)`;

const skin = {
  root: Style.make({
    position: "relative",
    display: "block",
    width: "100%",
    aspectRatio: "1",
    borderRadius: "50%",
    containerType: "inline-size",
    touchAction: "none",
    userSelect: "none",
    cursor: "grab",
    outline: "none",
  }).pipe(
    Style.when(When.focusVisible, { outline: `2px solid ${tokens.accent}`, outlineOffset: "4px" }),
    Style.when(held, { cursor: "grabbing" }),
  ),
  rim: layer.pipe(
    add({
      inset: "0",
      background: `radial-gradient(circle at 50% 25%, ${tokens.bodyLit}, ${tokens.bodyShade} 70%)`,
      boxShadow:
        "0 5cqi 8cqi -3cqi rgb(0 0 0 / 0.75), 0 1cqi 2cqi rgb(0 0 0 / 0.5), inset 0 0.5px 0 rgb(255 255 255 / 0.2)",
    }),
  ),
  // A lit segment that travels round the rim with the platter.
  glow: layer.pipe(
    add({
      inset: "0",
      maskImage: annulus,
      background: marker("transparent"),
      filter: "blur(1.6cqi)",
      opacity: "0.55",
    }),
    Style.when(When.motionSafe, { transition: "opacity 120ms ease-out" }),
    Style.when(held, { opacity: "1" }),
  ),
  led: layer.pipe(add({ inset: "0", maskImage: annulus, background: marker(`${tokens.track}`) })),
  // Fine grooves that turn, so slow movement is visible across the whole surface.
  platter: layer.pipe(
    add({
      inset: "8%",
      transform: rotation,
      background: `repeating-conic-gradient(${tokens.bodyShade} 0 1.5deg, color-mix(in srgb, ${tokens.bodyLit} 30%, ${tokens.bodyShade}) 1.5deg 3deg)`,
      boxShadow: "inset 0 0 0 0.5px rgb(0 0 0 / 0.8)",
    }),
  ),
  dot: Style.make({
    position: "absolute",
    left: "47%",
    top: "5%",
    width: "6%",
    height: "6%",
    borderRadius: "50%",
    background: tokens.indicator,
    boxShadow: "0 0.3cqi 0.8cqi rgb(0 0 0 / 0.6)",
  }),
  // The sheen across the platter belongs to the room's light, so it never turns.
  lighting: layer.pipe(
    add({
      inset: "8%",
      background:
        "conic-gradient(from -20deg, rgb(255 255 255 / 0.16), transparent 9%, transparent 41%, rgb(255 255 255 / 0.1) 50%, transparent 59%, transparent 91%, rgb(255 255 255 / 0.16)), linear-gradient(180deg, rgb(255 255 255 / 0.1), transparent 45%, rgb(0 0 0 / 0.45))",
    }),
  ),
  hub: layer.pipe(
    add({
      inset: "34%",
      background: tokens.face,
      boxShadow:
        "inset 0 0.5px 0 rgb(255 255 255 / 0.4), inset 0 -1cqi 2cqi rgb(0 0 0 / 0.45), 0 1cqi 3cqi rgb(0 0 0 / 0.6)",
    }),
    Style.when(When.motionSafe, { transition: "transform 90ms ease-out" }),
    Style.when(held, { transform: "scale(0.985)" }),
  ),
};

export const JogWheel = Html.component({
  name: "JogWheel",
  props: Schema.Struct({
    label: Schema.String,
    // What the wheel currently points at, e.g. a track position.
    valueText: Schema.String,
  }),
  message: Message,
  events: JogEvent,
  model: Model,
}).make({
  init: () => init(),
  update: ($, message) => {
    const next = step($.model, message);
    const set = $.set(next.model);
    const [first, ...rest] = next.events;
    return first === undefined ? set : set.emit(first, ...rest);
  },
  subscriptions: ({ model }) => [
    HtmlSubscription.onMediaQuery(reducedMotion, (reduced) => Message.Motion({ reduced })),
    (model.drag !== null || model.velocity !== 0) &&
      HtmlSubscription.onAnimationFrame((delta) => Message.Frame({ delta })),
  ],
  view: (h, model) => {
    const pressed = model.drag === null ? undefined : "";
    return h.div
      .attrs({
        role: "spinbutton",
        tabindex: "0",
        "aria-roledescription": "jog wheel",
        "aria-label": h.props.label,
        "aria-valuetext": h.props.valueText,
      })
      .attr("data-pressed", pressed)
      .pipe(css(skin.root, Var.bind(turn, round(model.angle))))
      .onMount(Grab().pipe(Mount.map((grabbed) => Message.Grabbed(grabbed))))
      .on("pointermove", ({ x, y }) => (model.drag === null ? undefined : Message.Moved({ x, y })))
      .on("pointerup", Message.Released())
      .on("pointercancel", Message.Released())
      .on(
        "keydown",
        ({ key, shift }) => {
          const turns = nudges[key];
          return turns === undefined
            ? undefined
            : Message.Nudged({ turns: shift ? turns / 10 : turns });
        },
        { preventDefault: true },
      )
      .children(
        h.div.pipe(css(skin.rim)),
        h.div.attr("data-pressed", pressed).pipe(css(skin.glow)),
        h.div.pipe(css(skin.led)),
        h.div.pipe(css(skin.platter)).children(h.div.pipe(css(skin.dot))),
        h.div.pipe(css(skin.lighting)),
        h.div.attr("data-pressed", pressed).pipe(css(skin.hub)),
      );
  },
});
