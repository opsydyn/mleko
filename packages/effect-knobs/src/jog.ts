import { Mount, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool, Match, Option, Schema } from "effect";

import { round, type Div } from "./control.ts";
import { given, present, unlessZero } from "./decide.ts";
import { presses, type Press } from "./press.ts";
import { forced, tokens, turn } from "./skin.ts";

// An endless wheel. It has no value of its own: it reports how far it turned, in
// turns, clockwise positive, and whether a hand is on it.
export const JogEvent = UiSchema.TaggedEnum({
  Turned: { turns: Schema.Number },
  Held: { held: Schema.Boolean },
});
type JogEvent = (typeof JogEvent)["Type"];

export const Message = UiSchema.TaggedEnum({
  Grabbed: {},
  // How far the hand has turned the wheel since the last report.
  Swept: { turns: Schema.Number },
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
  // The hold in progress: turns since the last frame, from which the hand's speed is measured.
  drag: Schema.NullOr(Schema.Struct({ swept: Schema.Number })),
  reducedMotion: Schema.Boolean,
});
export type Model = (typeof Model)["Type"];

// Within this many pixels of the centre a pointer's angle is too jumpy to use.
const deadRadius = 10;
// Velocity lost per second while coasting, and the speed below which the wheel is still.
const friction = 1.6;
const stillness = 0.03;
// Turns per second. About as hard as a hand can throw a platter; anything faster is a
// reading taken across a stalled frame, and would send the wheel spinning for seconds.
export const topSpeed = 4;
const maxFrameMs = 64;
const reducedMotion = "(prefers-reduced-motion: reduce)";

const wrap = (turns: number) => turns - Math.round(turns);
// Kept below one turn even when a tiny negative turn would round up to exactly one.
const within = (turns: number) => ((turns % 1) + 1) % 1;

const angleAt = (cx: number, cy: number, x: number, y: number) => {
  const dx = x - cx;
  const dy = y - cy;
  return Bool.match(Math.hypot(dx, dy) < deadRadius, {
    onTrue: () => null,
    // Screen y grows downward, so a growing angle is a clockwise turn.
    onFalse: () => Math.atan2(dy, dx) / (2 * Math.PI),
  });
};

// A hand's path round the wheel's centre. Two readings can only say which way the
// hand went if less than half a turn lies between them, so the path is followed at
// every pointer movement rather than once a frame, when frames may be far apart.
export interface Sweep {
  readonly cx: number;
  readonly cy: number;
  // The pointer's angle at the last movement, or null while it crosses the centre.
  readonly at: number | null;
}
export const startSweep = (cx: number, cy: number, x: number, y: number): Sweep => ({
  cx,
  cy,
  at: angleAt(cx, cy, x, y),
});
export const sweepTo = (sweep: Sweep, x: number, y: number) => {
  const at = angleAt(sweep.cx, sweep.cy, x, y);
  // Leaving the centre re-anchors without turning: the angle there was unknown.
  const turns = Option.match(Option.all([Option.fromNullOr(at), Option.fromNullOr(sweep.at)]), {
    onNone: () => 0,
    onSome: ([now, before]) => wrap(now - before),
  });
  return { sweep: { ...sweep, at }, turns };
};

export const init = (): Model => ({ angle: 0, velocity: 0, drag: null, reducedMotion: false });

export interface Step {
  readonly model: Model;
  readonly events: ReadonlyArray<JogEvent>;
}
const still = (model: Model): Step => ({ model, events: [] });
const turned = (model: Model, turns: number): Step =>
  Match.value(turns).pipe(
    Match.when(0, () => still(model)),
    Match.orElse(() => ({
      model: { ...model, angle: within(model.angle + turns) },
      events: [JogEvent.Turned({ turns })],
    })),
  );
// A wheel turning slower than this has stopped.
const settled = (velocity: number) =>
  Bool.match(Math.abs(velocity) < stillness, { onTrue: () => 0, onFalse: () => velocity });

type Drag = NonNullable<Model["drag"]>;
// The hand's speed is measured against real time, however late the frame. Smoothed,
// so one hurried or idle frame does not set the momentum.
const measured = (model: Model, drag: Drag, elapsed: number): Step => {
  const speed = 0.5 * model.velocity + 0.5 * (drag.swept / elapsed);
  const velocity = Math.min(topSpeed, Math.max(-topSpeed, speed));
  return still({ ...model, velocity: settled(velocity), drag: { ...drag, swept: 0 } });
};
const coasting = (model: Model, elapsed: number): Step => {
  // A tab returning from the background reports one very long frame.
  const seconds = Math.min(elapsed, maxFrameMs / 1000);
  const slowed = model.velocity * Math.exp(-friction * seconds);
  // The distance covered while slowing from one speed to the other.
  return turned({ ...model, velocity: settled(slowed) }, (model.velocity - slowed) / friction);
};

const swept = (model: Model, turns: number): Step =>
  Option.match(Option.fromNullOr(model.drag), {
    onNone: () => still(model),
    onSome: (drag) => turned({ ...model, drag: { swept: drag.swept + turns } }, turns),
  });

// Thrown hard enough, it coasts.
const letGo = (model: Model): Step => {
  const velocity = Bool.match(model.reducedMotion, {
    onTrue: () => 0,
    onFalse: () => settled(model.velocity),
  });
  return { model: { ...model, drag: null, velocity }, events: [JogEvent.Held({ held: false })] };
};
const released = (model: Model): Step =>
  Option.match(Option.fromNullOr(model.drag), {
    onNone: () => still(model),
    onSome: () => letGo(model),
  });

const moving = (model: Model, elapsed: number): Step =>
  Option.match(Option.fromNullOr(model.drag), {
    onSome: (drag) => measured(model, drag, elapsed),
    onNone: () => coasting(model, elapsed),
  });
const framed = (model: Model, delta: number): Step =>
  Match.value(Math.max(delta, 0) / 1000).pipe(
    Match.when(0, () => still(model)),
    Match.orElse((elapsed) => moving(model, elapsed)),
  );

// A wheel left coasting stops; one in the hand is the hand's.
const motionSet = (model: Model, reduced: boolean): Step => {
  const velocity = Bool.match(reduced && model.drag === null, {
    onTrue: () => 0,
    onFalse: () => model.velocity,
  });
  return still({ ...model, reducedMotion: reduced, velocity });
};

export const step = (model: Model, message: Message): Step =>
  Message.match(message, {
    // A hand on the platter stops it, as it does a record.
    Grabbed: () => ({
      model: { ...model, velocity: 0, drag: { swept: 0 } },
      events: [JogEvent.Held({ held: true })],
    }),
    Swept: ({ turns }) => swept(model, turns),
    Released: () => released(model),
    Nudged: ({ turns }) => turned({ ...model, velocity: 0 }, turns),
    Frame: ({ delta }) => framed(model, delta),
    Motion: ({ reduced }) => motionSet(model, reduced),
  });

// The hand's path since the last movement. Before a press there is no path to follow.
const traced = (sweep: Sweep | undefined, event: PointerEvent) =>
  Option.match(Option.fromUndefinedOr(sweep), {
    onNone: () => ({ sweep, turns: 0 }),
    onSome: (from) => sweepTo(from, event.clientX, event.clientY),
  });

// The view cannot know where the wheel is on screen, so the press and the hand's
// path are read from the element itself.
/** Presses on `node`, with the turns the hand sweeps while it holds. */
export const grabs = (node: HTMLElement) => {
  let sweep: Sweep | undefined;
  let pending = 0;
  return presses(
    node,
    (event, box) => {
      sweep = startSweep(
        box.left + box.width / 2,
        box.top + box.height / 2,
        event.clientX,
        event.clientY,
      );
      pending = 0;
      return null;
    },
    {
      move(event) {
        const next = traced(sweep, event);
        sweep = next.sweep;
        pending += next.turns;
      },
      take() {
        const turns = pending;
        pending = 0;
        return unlessZero(turns);
      },
    },
  );
};
export const Grab = Mount.makeStream("JogGrab", {}, grabs);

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
const lit = When.data("lit");
// Where the rim's light points, in turns. Not wrapped, so a transition never runs backwards.
const needle = Var.number("jog-needle");
const layer = Style.make({ position: "absolute", borderRadius: "50%", pointerEvents: "none" });
const add = (declarations: Parameters<typeof Style.make>[0]) =>
  Style.merge(Style.make(declarations));
const rotation = `rotate(calc(${turn} * 360deg))`;
const annulus = "radial-gradient(closest-side, transparent 93%, #000 94% 98.5%, transparent 99%)";
// A wedge of `ink` centred on twelve o'clock, on a ring of `rest`.
const wedge = (degrees: number, rest: string, ink: string = `${tokens.accent}`) =>
  `conic-gradient(from ${-degrees / 2}deg, ${ink} 0 ${degrees}deg, ${rest} 0)`;
const ringLayer = layer.pipe(
  add({ inset: "0", maskImage: annulus, transform: `rotate(calc(${needle} * 360deg))` }),
);
const glowing = (background: string) =>
  ringLayer.pipe(
    add({ background, filter: "blur(1.6cqi)", opacity: "0.55" }),
    Style.when(When.motionSafe, { transition: "opacity 120ms ease-out" }),
    Style.when(held, { opacity: "1" }),
  );
// Between two reports of a playing track the light glides. Under a hand it keeps up.
const gliding = Style.make({}).pipe(
  Style.when(When.motionSafe, { transition: "transform 110ms linear, opacity 120ms ease-out" }),
  Style.when(held, { transition: "none" }),
);

const rings = ["Segment", "Needle", "Halo"] as const;
const surfaces = ["Machined", "Turntable"] as const;
type Ring = (typeof rings)[number];
type Surface = (typeof surfaces)[number];

// The rim's light. A segment is the wheel's own marker; a needle is a fine one, for a
// track's position; a halo is the whole ring alight, with a white notch for the position.
const ringSkin: Readonly<Record<Ring, { readonly glow: Style.Style; readonly led: Style.Style }>> =
  {
    Segment: {
      glow: glowing(wedge(28, "transparent")),
      led: ringLayer.pipe(add({ background: wedge(28, `${tokens.track}`) })),
    },
    Needle: {
      glow: glowing(wedge(9, "transparent")),
      led: ringLayer.pipe(add({ background: wedge(9, `${tokens.track}`) })),
    },
    Halo: {
      glow: ringLayer.pipe(
        add({ background: `${tokens.accent}`, filter: "blur(2.4cqi)", opacity: "0.3" }),
        Style.when(When.motionSafe, { transition: "opacity 200ms ease-out" }),
        Style.when(lit, { opacity: "0.9" }),
        Style.when(held, { opacity: "1" }),
      ),
      led: ringLayer.pipe(
        add({ background: wedge(5, `${tokens.accent}`, "#ffffff"), opacity: "0.4" }),
        Style.when(lit, { opacity: "1" }),
        Style.when(held, { opacity: "1" }),
      ),
    },
  };

// A ring in the text colour, thick enough to see on a small wheel.
const ringed = {
  boxSizing: "border-box",
  border: "max(1px, 1.2cqi) solid CanvasText",
  boxShadow: "none",
} as const;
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
  // The light a halo throws onto the faceplate round the wheel.
  spill: layer.pipe(
    add({
      inset: "1%",
      boxShadow: `0 0 6cqi 0.6cqi ${tokens.accent}`,
      opacity: "0.15",
    }),
    Style.when(When.motionSafe, { transition: "opacity 200ms ease-out" }),
    Style.when(lit, { opacity: "0.7" }),
    Style.when(held, { opacity: "0.85" }),
  ),
  rim: layer.pipe(
    add({
      inset: "0",
      background: `radial-gradient(circle at 50% 25%, ${tokens.bodyLit}, ${tokens.bodyShade} 70%)`,
      boxShadow:
        "0 5cqi 8cqi -3cqi rgb(0 0 0 / 0.75), 0 1cqi 2cqi rgb(0 0 0 / 0.5), inset 0 0.5px 0 rgb(255 255 255 / 0.2)",
    }),
    // In forced colours the wheel is its rim and its hub as two rings, and the mark that
    // shows it turning.
    Style.when(forced, { ...ringed, background: "Canvas" }),
  ),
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
  }).pipe(
    Style.when(forced, { forcedColorAdjust: "none", background: "CanvasText", boxShadow: "none" }),
  ),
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
    Style.when(forced, { ...ringed, background: "Canvas" }),
    Style.when(When.all(forced, held), { borderColor: "Highlight" }),
  ),
};

// A direct-drive deck's platter: a wide silver disc that turns with the track, a strobe
// band at its edge, and a readout under glass at the spindle.
const turntable = {
  // Spun aluminium looks the same at every angle, so the disc itself stays put.
  disc: layer.pipe(
    add({
      inset: "4.5%",
      background:
        "repeating-radial-gradient(circle, #c3c6cb 0 0.35cqi, #b4b7bd 0.35cqi 0.7cqi), #bdc0c5",
      boxShadow:
        "inset 0 0 0 0.5px rgb(0 0 0 / 0.7), inset 0 0.6cqi 0.6cqi rgb(255 255 255 / 0.55), inset 0 -1cqi 2cqi rgb(0 0 0 / 0.3)",
    }),
    Style.when(forced, { ...ringed, background: "Canvas" }),
  ),
  // What shows that it is turning: the strobe band, and one line scored from edge to hub.
  marks: layer.pipe(add({ inset: "4.5%", transform: rotation })),
  strobe: layer.pipe(
    add({
      inset: "0",
      maskImage: "radial-gradient(closest-side, transparent 86%, #000 87% 95%, transparent 96%)",
      background: "repeating-conic-gradient(#eef0f2 0 1.3deg, #1b1c1f 1.3deg 3deg)",
    }),
  ),
  score: Style.make({
    position: "absolute",
    left: "49.6%",
    top: "8%",
    width: "0.8%",
    height: "20%",
    borderRadius: "1cqi",
    background: "#17181b",
    pointerEvents: "none",
  }).pipe(Style.when(forced, { forcedColorAdjust: "none", background: "CanvasText" })),
  lighting: layer.pipe(
    add({
      inset: "4.5%",
      background:
        "conic-gradient(from -20deg, rgb(255 255 255 / 0.6), transparent 10%, transparent 40%, rgb(255 255 255 / 0.45) 50%, transparent 60%, transparent 90%, rgb(255 255 255 / 0.6)), linear-gradient(180deg, rgb(255 255 255 / 0.12), transparent 45%, rgb(0 0 0 / 0.25))",
    }),
  ),
  hub: layer.pipe(
    add({
      inset: "29%",
      background:
        "conic-gradient(from 20deg, #e9eaed, #8e9198 12%, #dcdee2 25%, #7d8087 38%, #eceef0 50%, #8e9198 62%, #dcdee2 75%, #7d8087 88%, #e9eaed)",
      boxShadow:
        "inset 0 0.5px 0 rgb(255 255 255 / 0.7), inset 0 -1cqi 2cqi rgb(0 0 0 / 0.35), 0 1cqi 3cqi rgb(0 0 0 / 0.5)",
    }),
    Style.when(When.motionSafe, { transition: "transform 90ms ease-out" }),
    Style.when(held, { transform: "scale(0.985)" }),
    Style.when(forced, { ...ringed, background: "Canvas" }),
    Style.when(When.all(forced, held), { borderColor: "Highlight" }),
  ),
  glass: Style.make({
    position: "absolute",
    inset: "17%",
    borderRadius: "50%",
    display: "grid",
    placeItems: "center",
    pointerEvents: "none",
    // The glass is a few characters wide. A longer reading is cut off, not wrapped.
    overflow: "hidden",
    whiteSpace: "nowrap",
    background: "radial-gradient(circle at 50% 28%, #2c3554, #080a12 72%)",
    boxShadow: "inset 0 0 0 0.4cqi #0b0c10, inset 0 0.8cqi 1.6cqi rgb(0 0 0 / 0.7)",
    color: "#a9c9ff",
    font: "600 5.4cqi ui-monospace, SFMono-Regular, Consolas, monospace",
    fontVariantNumeric: "tabular-nums",
    textShadow: "0 0 1.4cqi rgb(120 170 255 / 0.7)",
  }).pipe(
    Style.when(forced, {
      background: "Canvas",
      color: "CanvasText",
      boxShadow: "none",
      textShadow: "none",
    }),
  ),
};

// A tonearm over the platter, drawn in the wheel's box taken as 100 units square with the
// spindle at its centre. It pivots in the top right-hand corner, clear of the record, and
// its stylus sweeps an arc across the grooves as a real one does.
const spindle = { x: 50, y: 50 };
const pivot = { x: 87, y: 13 };
const armLength = 50;
/** How far from the spindle the stylus lies: the first groove, the last, and the arm's rest off the record. */
export const grooves = { leadIn: 40, runOut: 24, rest: 47 } as const;
const reach = Math.hypot(spindle.x - pivot.x, spindle.y - pivot.y);
const towardSpindle = Math.atan2(spindle.y - pivot.y, spindle.x - pivot.x);
// Which way the arm points from its pivot, in radians clockwise from three o'clock, for its
// stylus to lie `radius` from the spindle: on the near side of the record, as an arm swung
// in from its rest reaches it.
const pointing = (radius: number) =>
  towardSpindle - Math.acos((armLength ** 2 + reach ** 2 - radius ** 2) / (2 * armLength * reach));
const grooveAt = (progress: number) =>
  grooves.leadIn + (grooves.runOut - grooves.leadIn) * Math.min(1, Math.max(0, progress));

/**
 * Where the tonearm lies with its stylus `progress` through the record, from 0 at the
 * first groove to 1 at the last, or on its rest when there is nothing to play: how far
 * it is turned from hanging straight down, in degrees clockwise, and where the stylus is
 * in the wheel's 100-unit box.
 */
export const armAt = (progress: number | undefined) => {
  const radius = Option.match(Option.filter(Option.fromUndefinedOr(progress), Number.isFinite), {
    onNone: () => grooves.rest,
    onSome: grooveAt,
  });
  const angle = pointing(radius);
  return {
    rotation: round((angle * 180) / Math.PI - 90),
    stylus: { x: pivot.x + armLength * Math.cos(angle), y: pivot.y + armLength * Math.sin(angle) },
  };
};

const armShapes = ["S", "Straight"] as const;
const armFinishes = ["Silver", "Black", "Gold"] as const;
const Arm = Schema.Struct({
  /** How far the stylus is through the record, 0 to 1. Parked on its rest unless given. */
  progress: Schema.optionalKey(Schema.Number),
  /** The arm's tube: S-shaped unless given. */
  shape: Schema.optionalKey(Schema.Literals(armShapes)),
  /** The tube and headshell's metal: silver unless given. */
  finish: Schema.optionalKey(Schema.Literals(armFinishes)),
  /** A lamp lighting the stylus, in the accent colour: e.g. while the deck plays. */
  lamp: Schema.optionalKey(Schema.Boolean),
});
type Arm = typeof Arm.Type;

// The tube from behind the pivot to the headshell, hanging down from the pivot at the origin.
const tubes = {
  S: "M0 -6 L0 9 C0 16 4.2 19 4.2 25.5 C4.2 32 0 35 0 41",
  Straight: "M0 -6 L0 41",
};
// Each metal's body, highlight and shade.
const metals = {
  Silver: { body: "#c5c9cf", lit: "#f6f7f9", shade: "#7b8088" },
  Black: { body: "#2a2b2f", lit: "#71747b", shade: "#101114" },
  Gold: { body: "#c39a46", lit: "#f7df98", shade: "#7a5b21" },
};
// Where the arm points, in degrees from hanging straight down.
const armTurn = Var.number("jog-arm");
const parked = When.data("parked");
const tonearmSkin = {
  frame: Style.make({
    position: "absolute",
    inset: "0",
    width: "100%",
    height: "100%",
    overflow: "visible",
    pointerEvents: "none",
  }),
  // The arm rests on the record and casts a tight shadow on it; parked, it is lifted clear.
  swing: Style.make({
    transform: `rotate(calc(${armTurn} * 1deg))`,
    transformOrigin: "0 0",
    filter: "drop-shadow(0.5cqi 1cqi 0.5cqi rgb(0 0 0 / 0.6))",
  }).pipe(
    Style.when(When.motionSafe, {
      transition: "transform 450ms cubic-bezier(0.3, 0.7, 0.4, 1), filter 300ms ease-out",
    }),
    Style.when(parked, { filter: "drop-shadow(1.6cqi 2.6cqi 1.4cqi rgb(0 0 0 / 0.45))" }),
  ),
  // The lamp's pool of light round the stylus.
  glow: Style.make({ fill: `${tokens.accent}`, opacity: "0.7", filter: "blur(1cqi)" }),
};

const tonearm = <M>(h: Html.H<M>, arm: Arm) => {
  const finish = arm.finish ?? "Silver";
  const metal = metals[finish];
  const tube = tubes[arm.shape ?? "S"];
  const isParked = arm.progress === undefined || !Number.isFinite(arm.progress);
  return h.svg
    .attrs({ viewBox: "0 0 100 100", "aria-hidden": "true" })
    .attr("data-part", "arm")
    .attr("data-shape", arm.shape ?? "S")
    .attr("data-finish", finish)
    .attr("data-parked", present(isParked))
    .attr("data-lamp", present(arm.lamp === true))
    .pipe(css(tonearmSkin.frame))
    .children(
      h.g.attr("transform", `translate(${pivot.x} ${pivot.y})`).children(
        // The base the arm turns on, fixed to the deck.
        h.circle.attrs({ r: "6.4", fill: "#1b1c1f", stroke: "#45474d", "stroke-width": "0.6" }),
        h.circle.attrs({ r: "3.9", fill: metal.shade }),
        h.g
          .attr("data-parked", present(isParked))
          .pipe(css(tonearmSkin.swing))
          .children(
            // The counterweight behind the pivot.
            h.rect.attrs({
              x: "-3.6",
              y: "-13.5",
              width: "7.2",
              height: "7.5",
              rx: "1.4",
              fill: "#26272b",
              stroke: "#55575d",
              "stroke-width": "0.5",
            }),
            h.rect.attrs({ x: "-3.6", y: "-11.2", width: "7.2", height: "0.6", fill: "#0e0f11" }),
            h.path.attrs({
              d: tube,
              fill: "none",
              stroke: metal.shade,
              "stroke-width": "2.6",
              "stroke-linecap": "round",
            }),
            h.path.attrs({
              d: tube,
              fill: "none",
              stroke: metal.body,
              "stroke-width": "1.9",
              "stroke-linecap": "round",
            }),
            h.path.attrs({
              d: tube,
              fill: "none",
              stroke: metal.lit,
              "stroke-width": "0.5",
              "stroke-linecap": "round",
              transform: "translate(-0.45 0)",
            }),
            // The bearing cap over the pivot.
            h.circle.attrs({
              r: "2.3",
              fill: metal.body,
              stroke: metal.shade,
              "stroke-width": "0.4",
            }),
            h.circle.attrs({ cx: "-0.6", cy: "-0.6", r: "0.8", fill: metal.lit }),
            // The headshell, its finger lift, and the cartridge with the stylus beneath it.
            h.path.attrs({
              d: "M-2.3 40 L2.3 40 L2.8 51.6 L-2.8 51.6 Z",
              fill: metal.body,
              stroke: metal.shade,
              "stroke-width": "0.4",
              "stroke-linejoin": "round",
            }),
            h.path.attrs({
              d: "M2.4 43 L6.2 41.2",
              stroke: metal.body,
              "stroke-width": "0.9",
              "stroke-linecap": "round",
            }),
            h.rect.attrs({
              x: "-1.8",
              y: "46.4",
              width: "3.6",
              height: "4.4",
              rx: "0.4",
              fill: "#17181b",
            }),
            arm.lamp === true && h.circle.attrs({ cy: "50", r: "3.4" }).pipe(css(tonearmSkin.glow)),
            h.circle.attrs({ cy: "50", r: "0.6", fill: "#f1f2f4" }).attr("data-part", "stylus"),
          ),
      ),
    );
};

export const subscriptions = (model: Model) => [
  HtmlSubscription.onMediaQuery(reducedMotion, (reduced) => Message.Motion({ reduced })),
  (model.drag !== null || model.velocity !== 0) &&
    HtmlSubscription.onAnimationFrame((delta) => Message.Frame({ delta })),
];

const grabbedBy = (press: Press<null, number>) =>
  Match.value(press).pipe(
    Match.tag("Down", () => Message.Grabbed()),
    Match.tag("Move", ({ value }) => Message.Swept({ turns: value })),
    Match.tag("Up", () => Message.Released()),
    Match.exhaustive,
  );

/** A jog wheel's semantics and input, put on an element of the caller's. */
export const jogOn = (
  element: Div<Message>,
  props: { readonly label: string; readonly valueText: string },
  model: Model,
) =>
  element
    .attrs({
      role: "spinbutton",
      tabindex: "0",
      "aria-roledescription": "jog wheel",
      "aria-label": props.label,
      "aria-valuetext": props.valueText,
    })
    .attr("data-pressed", present(model.drag !== null))
    .onMount(Grab().pipe(Mount.map(grabbedBy)))
    .on(
      "keydown",
      ({ key, shift }) =>
        Option.getOrUndefined(
          Option.map(Option.fromUndefinedOr(nudges[key]), (turns) =>
            Message.Nudged({
              turns: Bool.match(shift, { onTrue: () => turns / 10, onFalse: () => turns }),
            }),
          ),
        ),
      { preventDefault: true },
    );

// The platter's face, bottom layer first.
type Pressed = ReturnType<typeof present>;
const faces = {
  Machined: (h: Html.H<Message>, pressed: Pressed) => [
    h.div
      .key("platter")
      .pipe(css(skin.platter))
      .children(h.div.pipe(css(skin.dot))),
    h.div.key("lighting").pipe(css(skin.lighting)),
    h.div.key("hub").attr("data-pressed", pressed).pipe(css(skin.hub)),
  ],
  Turntable: (h: Html.H<Message>, pressed: Pressed, follows: Style.Style, readout: string) => [
    h.div.key("disc").pipe(css(turntable.disc)),
    h.div
      .key("marks")
      .attr("data-pressed", pressed)
      .pipe(css(turntable.marks, follows))
      .children(h.div.pipe(css(turntable.strobe)), h.div.pipe(css(turntable.score))),
    h.div.key("lighting").pipe(css(turntable.lighting)),
    h.div
      .key("hub")
      .attr("data-pressed", pressed)
      .pipe(css(turntable.hub))
      .children(h.div.attr("aria-hidden", "true").pipe(css(turntable.glass)).children(readout)),
  ],
};

interface Look {
  readonly ring?: Ring | undefined;
  readonly surface?: Surface | undefined;
  readonly turns?: number | undefined;
}
/** Where the platter and the rim's light are drawn, in turns. */
export const drawn = (model: Model, look: Look) => {
  const hand = round(model.angle);
  const playback = Option.match(Option.fromUndefinedOr(look.turns), {
    onNone: () => hand,
    onSome: round,
  });
  // A motor turns the platter with the track. Reduced motion leaves it to the hand.
  const motorised = look.surface === "Turntable" && !model.reducedMotion;
  return {
    needle: playback,
    platter: Bool.match(motorised, { onTrue: () => playback, onFalse: () => hand }),
  };
};

export const JogWheel = Html.component({
  name: "JogWheel",
  props: Schema.Struct({
    label: Schema.String,
    // What the wheel currently points at, e.g. a track position.
    valueText: Schema.String,
    /** The rim's light. A segment unless given. */
    ring: Schema.optionalKey(Schema.Literals(rings)),
    /** The platter's face. Machined grooves unless given. */
    surface: Schema.optionalKey(Schema.Literals(surfaces)),
    /** The track's position in turns, for the rim's light and a turntable's platter to follow. */
    turns: Schema.optionalKey(Schema.Number),
    /** Whether a halo is alight, e.g. while the deck plays. */
    lit: Schema.optionalKey(Schema.Boolean),
    /** A tonearm over the platter, showing how far through the track it is. None unless given. */
    arm: Schema.optionalKey(Arm),
  }),
  message: Message,
  events: JogEvent,
  model: Model,
}).make({
  init: () => init(),
  update: ($, message) => {
    const next = step($.model, message);
    return $.set(next.model).emit(...next.events);
  },
  subscriptions: ({ model }) => subscriptions(model),
  view: (h, model) => {
    const pressed = present(model.drag !== null);
    const alight = present(h.props.lit === true);
    const ring = h.props.ring ?? "Segment";
    const surface = h.props.surface ?? "Machined";
    const at = drawn(model, h.props);
    const follows = Bool.match(h.props.turns === undefined, {
      onTrue: () => Style.make({}),
      onFalse: () => gliding,
    });
    const light = (style: Style.Style) =>
      h.div.attr("data-pressed", pressed).attr("data-lit", alight).pipe(css(style, follows));
    return jogOn(h.div, h.props, model)
      .attr("data-ring", ring)
      .attr("data-surface", surface)
      .pipe(
        css(
          skin.root,
          Var.bind(turn, at.platter),
          Var.bind(needle, at.needle),
          given(h.props.arm, (arm) => Var.bind(armTurn, armAt(arm.progress).rotation)),
        ),
      )
      .children(
        ring === "Halo" && light(skin.spill).key("spill"),
        h.div.key("rim").pipe(css(skin.rim)),
        light(ringSkin[ring].glow).key("glow"),
        light(ringSkin[ring].led).key("led"),
        ...faces[surface](h, pressed, follows, h.props.valueText),
        given(h.props.arm, (arm) => tonearm(h, arm).key("arm")),
      );
  },
});
