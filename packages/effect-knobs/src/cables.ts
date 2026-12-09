import { Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Style } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool, Data, Effect, Match, Option, Queue, Schema, Stream } from "effect";

import { attempt, given, primary } from "./decide.ts";
import { plugPaint, plugRadius as ofPlug } from "./plug.ts";
import { kindNamed, signalColours, type SignalKind } from "./signal.ts";
import { makeRope, ropePath, ropeSag, ropeStep, type End, type Rope } from "./rope.ts";

// The patch cables over a rack, drawn in one SVG laid over it. It finds every `Port` by its
// `data-port`, however deep inside the rack's modules it sits, and hangs a rope between each
// pair the patch joins, and from the cable in hand to the user's fingers. It reports where a
// cable is dragged from and let go; the patch itself, and its rules, are the caller's.
//
// The drawing layer is a plain object so it can be tested without a frame loop; `Cables`
// runs it on animation frames, and only while a cable is still moving.

/**
 * One cable to draw: from an output's id to an input's, in a colour of its own, or else in
 * the colour of its output's kind.
 */
export interface CableLine {
  readonly from: string;
  readonly to: string;
  readonly colour?: string | undefined;
}

/** The cable in hand: the port its fixed end is in, and its colour. */
export interface HeldCable {
  readonly port: string;
  readonly colour?: string | undefined;
}

// A moulded boot holds the cable straight out of the plug for a short way before it is
// free to bend: about half the jack's width, seen face-on as a short drop.
const boot = 0.45;
// A patch cable is about a seventh as thick as the panel nut around its jack.
const gauge = 0.14;
const hairline = 2;
// The plug is the same size as a seated one in `Port`: 68% of the port across.
const plugRadius = 0.34;
// Below this many pixels a frame moved, the cables are still and the loop stops.
const still = 0.02;
// A cable held up is nearer the eye than one hanging on the panel: its shadow falls further.
const lifted = 2.4;
const resting = 0.9;
// Held from the keyboard, with no pointer to follow, the plug hangs this far below and
// beside its port, in port sizes, so it does not hide the panel under the port.
const dangle = { x: 0.8, y: 2.6 };
// The fixed end's id for the cable in hand, whose other end is in the user's fingers.
const hand = "hand";
const heldKey = "held";

/**
 * Where a plug held from the keyboard rests: below its port and a little beside it. Where
 * the rack has no room below, it rests as far above the port instead, so neither the plug
 * nor the slack under it hangs out over whatever is under the rack. A rack not yet
 * measured has room.
 */
const restingPlug = (lead: End, size: number, room: { readonly height: number }): End => {
  const below = lead.y + size * dangle.y;
  return {
    x: lead.x + size * dangle.x,
    y: Bool.match(below <= room.height - size || room.height === 0, {
      onTrue: () => below,
      onFalse: () => lead.y - size * dangle.y,
    }),
  };
};

/**
 * How low a cable may hang: far enough above the rack's foot that the cable, its sheen and
 * the shadow it casts all lie on the rail.
 * A rack not yet measured has no floor.
 */
const floorOf = (room: { readonly height: number }, size: number) =>
  Bool.match(room.height === 0, {
    onTrue: () => Infinity,
    onFalse: () => room.height - 3 * cableWidth(size),
  });

/** Where a cable leaves its plug and starts to hang: straight below the port's centre. */
export const leadOf = (end: End, size: number): End => ({ x: end.x, y: end.y + size * boot });

/** How thick a cable is beside a port `size` pixels across, never thinner than a hairline. */
export const cableWidth = (size: number) => Math.max(hairline, size * gauge);

interface Socket {
  readonly centre: End;
  readonly size: number;
  // What the port carries, from its `data-kind`: a cable with no colour of its own is the
  // colour of its output's kind.
  readonly kind: SignalKind;
}

// One rope to hang: a cable between two ports, or the cable in hand.
interface Line {
  readonly key: string;
  readonly from: string;
  readonly to: string;
  readonly colour: string;
  // The port's centre, where the plug is, and the lead below it, where the rope starts.
  readonly start: End;
  readonly startLead: End;
  readonly finish: End;
  readonly finishLead: End;
  readonly size: number;
  readonly inHand: boolean;
}

interface Plug {
  readonly face: SVGCircleElement;
  readonly light: SVGCircleElement;
  readonly ribs: SVGCircleElement;
  readonly collar: SVGCircleElement;
  readonly bore: SVGCircleElement;
  readonly shadow: SVGCircleElement;
}

interface Drawn {
  readonly group: SVGGElement;
  readonly body: SVGPathElement;
  readonly sheen: SVGPathElement;
  readonly shadow: SVGPathElement;
  from: string;
  to: string;
  rope: Rope | undefined;
  plug: Plug | undefined;
}

const SVG = "http://www.w3.org/2000/svg";

/** How the patched cables are seen: as they are, dimmed to let the panel through, or not. */
export const CableVisibility = Schema.Literals(["Shown", "Dimmed", "Hidden"]);
export type CableVisibility = typeof CableVisibility.Type;
// What each way of seeing them sets on a patched cable and its shadow. The cable in hand is
// always seen: it is what the user is placing.
const seen: Record<CableVisibility, { readonly opacity?: string; readonly visibility?: string }> = {
  Shown: {},
  Dimmed: { opacity: "0.3" },
  Hidden: { visibility: "hidden" },
};
const look = (element: Element, as: CableVisibility) => {
  for (const name of ["opacity", "visibility"] as const)
    Option.match(Option.fromUndefinedOr(seen[as][name]), {
      onNone: () => element.removeAttribute(name),
      onSome: (value) => element.setAttribute(name, value),
    });
};
const keyOf = (cable: CableLine) => `${cable.from}>${cable.to}`;
const tenth = (value: number) => Math.round(value * 10) / 10 || 0;
const point = (end: End) => `${tenth(end.x)} ${tenth(end.y)}`;

// Turns a rope end for end in place, when the cable in hand goes in by the end that was
// held: the same rope, so it goes on swinging as it was.
const turnRope = (rope: Rope) => {
  for (const points of [rope.now, rope.before, rope.start])
    for (let i = 0, j = rope.count - 1; i < j; i++, j--) {
      const [x, y] = [points[i * 2]!, points[i * 2 + 1]!];
      points[i * 2] = points[j * 2]!;
      points[i * 2 + 1] = points[j * 2 + 1]!;
      points[j * 2] = x;
      points[j * 2 + 1] = y;
    }
};

// Each layer's shadow filter needs an id no other layer on the page uses.
let layers = 0;

/** The drawing over one rack: its SVG must sit directly inside the rack's root element. */
// How the cables are painted. In forced colours the system's own colours replace the
// caller's, which may vanish against the page, and nothing is drawn only for its look.
interface Paint {
  readonly cable: (colour: string, inHand: boolean) => string;
  readonly sheen: string;
  /** Beneath each cable: a soft shadow, or a casing in the page colour. */
  readonly under: string;
  /** How much wider than its cable that is, as a share of the cable's width. */
  readonly underWidth: number;
  /** Whether it falls below the cable, as a shadow does, or lies along it. */
  readonly falls: boolean;
  readonly blur: boolean;
  readonly plugFace: (colour: string) => string;
  readonly plugEdge: string;
  readonly plugUnder: string;
  readonly plugLight: (lit: string) => string;
  readonly plugRibs: string;
  readonly plugCollar: (colour: string) => string;
  readonly bore: string;
  /** How far out the cable at the plug's centre is drawn, in `plugPaint`'s terms. */
  readonly boreStop: number;
}
const ownPaint: Paint = {
  cable: (colour) => colour,
  sheen: "rgb(255 255 255 / 0.16)",
  under: "rgb(0 0 0 / 0.38)",
  underWidth: 1,
  falls: true,
  blur: true,
  plugFace: (colour) => colour,
  plugEdge: "rgb(0 0 0 / 0.45)",
  plugUnder: "rgb(0 0 0 / 0.45)",
  plugLight: (lit) => `url(#${lit})`,
  plugRibs: `rgb(0 0 0 / ${plugPaint.ribShade})`,
  plugCollar: (colour) => `color-mix(in srgb, ${colour} ${plugPaint.collarShade}%, #000)`,
  bore: plugPaint.boreColour,
  boreStop: plugPaint.bore,
};
const forcedPaint: Paint = {
  cable: (_, inHand) =>
    Bool.match(inHand, { onTrue: () => "Highlight", onFalse: () => "CanvasText" }),
  sheen: "none",
  under: "Canvas",
  underWidth: 2,
  falls: false,
  blur: false,
  plugFace: () => "Canvas",
  plugEdge: "CanvasText",
  plugUnder: "Canvas",
  plugLight: () => "none",
  plugRibs: "none",
  plugCollar: () => "none",
  bore: "CanvasText",
  boreStop: plugPaint.forcedBore,
};

export function cableLayer(
  svg: SVGSVGElement,
  { reduced, forced = false }: { readonly reduced: boolean; readonly forced?: boolean },
) {
  const paint = Bool.match(forced, { onTrue: () => forcedPaint, onFalse: () => ownPaint });
  const doc = svg.ownerDocument;
  const make = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>) => {
    const element = doc.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value);
    return element;
  };
  const blur = `cable-shadow-${++layers}`;
  const defs = make("defs", { "data-part": "defs" });
  const filter = make("filter", { id: blur, x: "-10%", y: "-10%", width: "120%", height: "120%" });
  filter.append(make("feGaussianBlur", { stdDeviation: "2.5" }));
  // The plug's moulded back is lit as the seated plugs in `Port` are, from the same
  // paint: brightest where the light falls, darkening out to the farthest corner of its box.
  const lit = `cable-plug-light-${layers}`;
  const toCorner = Math.hypot(1 - plugPaint.lightX / 100, 1 - plugPaint.lightY / 100);
  const light = make("radialGradient", {
    id: lit,
    cx: `${plugPaint.lightX}%`,
    cy: `${plugPaint.lightY}%`,
    r: `${tenth(toCorner * 100)}%`,
  });
  for (const [offset, colour] of [
    ["0%", `rgb(255 255 255 / ${plugPaint.lift / 100})`],
    ["50%", "rgb(255 255 255 / 0)"],
    ["100%", `rgb(0 0 0 / ${plugPaint.fall / 100})`],
  ] as const)
    light.append(make("stop", { offset, "stop-color": colour }));
  defs.append(filter, light);
  // Every shadow sits in one group under every cable, so no cable's shadow falls on top of
  // a cable hung before it.
  const shadows = make("g", { "data-part": "shadows" });
  Bool.match(paint.blur, {
    onTrue: () => shadows.setAttribute("filter", `url(#${blur})`),
    onFalse: () => undefined,
  });
  svg.append(defs, shadows);

  let cables: ReadonlyArray<CableLine> = [];
  let held: HeldCable | undefined;
  let pointer: End | undefined;
  let sockets = new Map<string, Socket>();
  // The rack's height, as last measured: the held plug rests inside it.
  let room = { height: 0 };
  const drawn = new Map<string, Drawn>();
  let order = "";
  let visibility: CableVisibility = "Shown";

  const socketOf =
    (rack: DOMRect) =>
    (element: HTMLElement): [string, Socket] => {
      const at = element.getBoundingClientRect();
      return [
        element.dataset.port ?? "",
        {
          centre: { x: at.left + at.width / 2 - rack.left, y: at.top + at.height / 2 - rack.top },
          size: Math.min(at.width, at.height),
          kind: kindNamed(element.dataset.kind),
        },
      ];
    };

  const drawing = (line: Line) => {
    const group = make("g", { "data-cable": line.key });
    const body = make("path", { "data-part": "body", fill: "none", "stroke-linecap": "round" });
    // One soft highlight along the top of the cable: matte, not glossy.
    const sheen = make("path", {
      "data-part": "sheen",
      fill: "none",
      "stroke-linecap": "round",
      stroke: paint.sheen,
    });
    const shadow = make("path", { fill: "none", "stroke-linecap": "round", stroke: paint.under });
    group.append(body, sheen);
    const made: Drawn = {
      group,
      body,
      sheen,
      shadow,
      from: line.from,
      to: line.to,
      rope: undefined,
      plug: undefined,
    };
    drawn.set(line.key, made);
    return made;
  };

  // The plug in the user's fingers, seen from behind: its moulded back and the cable's exit.
  const plugFor = (made: Drawn): Plug => {
    const face = make("circle", { "data-part": "plug", stroke: paint.plugEdge });
    const light = make("circle", { fill: paint.plugLight(lit) });
    const ribs = make("circle", { fill: "none", stroke: paint.plugRibs });
    const collar = make("circle", {});
    const bore = make("circle", { fill: paint.bore });
    const shadow = make("circle", { fill: paint.plugUnder });
    made.group.append(face, light, ribs, collar, bore);
    shadows.append(shadow);
    return { face, light, ribs, collar, bore, shadow };
  };
  const unplug = (made: Drawn) => {
    given(made.plug, (plug) =>
      [plug.face, plug.light, plug.ribs, plug.collar, plug.bore, plug.shadow].forEach((it) =>
        it.remove(),
      ),
    );
    made.plug = undefined;
  };
  const showPlug = (made: Drawn, line: Line, width: number) => {
    const plug = (made.plug ??= plugFor(made));
    const at = { cx: String(tenth(line.finish.x)), cy: String(tenth(line.finish.y)) };
    const radius = line.size * plugRadius;
    for (const [name, value] of Object.entries(at)) {
      plug.face.setAttribute(name, value);
      plug.light.setAttribute(name, value);
      plug.ribs.setAttribute(name, value);
      plug.collar.setAttribute(name, value);
      plug.bore.setAttribute(name, value);
      plug.shadow.setAttribute(name, value);
    }
    plug.face.setAttribute("r", String(tenth(radius)));
    plug.light.setAttribute("r", String(tenth(radius)));
    plug.face.setAttribute("fill", paint.plugFace(line.colour));
    plug.face.setAttribute("stroke-width", String(tenth(width * 0.3)));
    // The ribs: one dashed stroke round the boot, from the collar out to the rim.
    const collar = radius * ofPlug(plugPaint.collar);
    const middle = (radius + collar) / 2;
    const round = 2 * Math.PI * middle;
    plug.ribs.setAttribute("r", String(tenth(middle)));
    plug.ribs.setAttribute("stroke-width", String(tenth(radius - collar)));
    plug.ribs.setAttribute(
      "stroke-dasharray",
      `${(round * plugPaint.rib) / 360} ${(round * plugPaint.ribGap) / 360}`,
    );
    plug.collar.setAttribute("r", String(tenth(collar)));
    plug.collar.setAttribute("fill", paint.plugCollar(line.colour));
    plug.bore.setAttribute("r", String(tenth(radius * ofPlug(paint.boreStop))));
    plug.shadow.setAttribute("r", String(tenth(radius)));
    plug.shadow.setAttribute(
      "transform",
      `translate(0 ${tenth(width * lifted * Number(paint.falls))})`,
    );
  };

  const hang = (line: Line, deltaMs: number) => {
    const made = drawn.get(line.key) ?? drawing(line);
    const a = line.startLead;
    const b = line.finishLead;
    // A long cable lies along the rack's foot rather than hang out over the page below.
    const floor = floorOf(room, line.size);
    const { shape, moved } = Bool.match(reduced, {
      onTrue: () => ({ shape: ropeSag(a, b, undefined, floor), moved: 0 }),
      onFalse: () => {
        const rope = (made.rope ??= makeRope(a, b, undefined, floor));
        return { moved: ropeStep(rope, a, b, deltaMs, floor), shape: rope.now };
      },
    });
    // From the port's centre, down the boot, along the rope and up into the far plug.
    const d = `M${point(line.start)} L${ropePath(shape).slice(1)} L${point(line.finish)}`;
    const width = cableWidth(line.size);
    const fall = Bool.match(line.inHand, { onTrue: () => lifted, onFalse: () => resting });
    made.body.setAttribute("d", d);
    made.body.setAttribute("stroke", paint.cable(line.colour, line.inHand));
    made.body.setAttribute("stroke-width", String(width));
    made.sheen.setAttribute("d", d);
    made.sheen.setAttribute("stroke-width", String(tenth(width * 0.3)));
    made.sheen.setAttribute("transform", `translate(0 ${tenth(-width * 0.18)})`);
    made.shadow.setAttribute("d", d);
    made.shadow.setAttribute("stroke-width", String(tenth(width * paint.underWidth)));
    made.shadow.setAttribute(
      "transform",
      `translate(0 ${tenth(width * fall * Number(paint.falls))})`,
    );
    Bool.match(line.inHand, {
      onTrue: () => showPlug(made, line, width),
      onFalse: () => unplug(made),
    });
    const as = Bool.match(line.inHand, {
      onTrue: () => "Shown" as const,
      onFalse: () => visibility,
    });
    look(made.group, as);
    look(made.shadow, as);
    return moved;
  };

  /** The cables to draw, oldest first: the last hangs on top. */
  const set = (next: ReadonlyArray<CableLine>) => {
    cables = next;
  };
  /** The cable in hand, if any: it hangs above every other. */
  const hold = (next: HeldCable | undefined) => {
    held = next;
  };
  /** Where the pointer is over the rack, in the overlay's pixels, or nothing when it is not. */
  const pointAt = (next: End | undefined) => {
    pointer = next;
  };

  const portsIn = (rack: Element) => {
    const box = rack.getBoundingClientRect();
    room = { height: box.height };
    return new Map([...rack.querySelectorAll<HTMLElement>("[data-port]")].map(socketOf(box)));
  };
  /** Finds every port inside the rack again, and where each one is. */
  const measure = () => {
    sockets = Option.match(Option.fromNullishOr(svg.parentElement), {
      onNone: () => new Map(),
      onSome: portsIn,
    });
  };

  const cableLine = (cable: CableLine, from: Socket, to: Socket): Line => ({
    key: keyOf(cable),
    from: cable.from,
    to: cable.to,
    colour: cable.colour ?? signalColours[from.kind],
    start: from.centre,
    startLead: leadOf(from.centre, from.size),
    finish: to.centre,
    finishLead: leadOf(to.centre, to.size),
    size: from.size,
    inHand: false,
  });
  // A cable is drawn only while both its ports are on the page.
  const place = (cable: CableLine) =>
    Option.match(
      Option.zipWith(
        Option.fromUndefinedOr(sockets.get(cable.from)),
        Option.fromUndefinedOr(sockets.get(cable.to)),
        (from, to) => cableLine(cable, from, to),
      ),
      { onNone: () => [], onSome: (line) => [line] },
    );

  const handLine = (cable: HeldCable, from: Socket): Line => {
    const lead = leadOf(from.centre, from.size);
    const fingers = pointer ?? restingPlug(lead, from.size, room);
    return {
      key: heldKey,
      from: cable.port,
      to: hand,
      colour: cable.colour ?? signalColours[from.kind],
      start: from.centre,
      startLead: lead,
      // A plug in the fingers still has its boot: the cable hangs from it, as it does from
      // a plug in a jack, so lifting a cable out moves nothing but the plug.
      finish: fingers,
      finishLead: leadOf(fingers, from.size),
      size: from.size,
      inHand: true,
    };
  };
  const inHand = () =>
    Option.match(
      Option.flatMap(Option.fromUndefinedOr(held), (cable) =>
        Option.map(Option.fromUndefinedOr(sockets.get(cable.port)), (from) =>
          handLine(cable, from),
        ),
      ),
      { onNone: () => [], onSome: (line) => [line] },
    );

  // A cable lifted out of an input becomes the cable in hand, and the cable in hand put into
  // a port becomes that cable: the same rope, not a new one, so nothing jumps.
  const handsOver = (line: Line, made: Drawn) => {
    const [loose, fixed] = Bool.match(line.inHand, {
      onTrue: () => [line, made] as const,
      onFalse: () => [made, line] as const,
    });
    const inHandNow = line.inHand !== (made.to === hand);
    return inHandNow && (loose.from === fixed.from || loose.from === fixed.to);
  };
  const adopt = (line: Line, stale: ReadonlyArray<[string, Drawn]>) =>
    given(
      stale.find(([, made]) => handsOver(line, made)),
      ([key, made]) => {
        drawn.delete(key);
        drawn.set(line.key, made);
        made.group.setAttribute("data-cable", line.key);
        given(
          Bool.match(line.from === made.from, {
            onTrue: () => undefined,
            onFalse: () => made.rope,
          }),
          turnRope,
        );
        made.from = line.from;
        made.to = line.to;
      },
    );

  // Newest on top: the groups go back in the patch's order, only when that order changed.
  const reorder = (keys: ReadonlyArray<string>) => {
    const ordered = keys.map((key) => drawn.get(key)!);
    svg.append(...ordered.map((made) => made.group));
    shadows.prepend(...ordered.map((made) => made.shadow));
  };

  /** Moves and draws every cable by `deltaMs`; says how far the furthest point moved. */
  const frame = (deltaMs: number) => {
    const lines = [...cables.flatMap(place), ...inHand()];
    const keys = lines.map((line) => line.key);
    const kept = new Set(keys);
    const stale = () => [...drawn].filter(([key]) => !kept.has(key));
    for (const line of lines.filter((line) => !drawn.has(line.key))) adopt(line, stale());
    for (const [key, made] of stale()) {
      made.group.remove();
      made.shadow.remove();
      unplug(made);
      drawn.delete(key);
    }
    let furthest = 0;
    for (const line of lines) furthest = Math.max(furthest, hang(line, deltaMs));
    const now = keys.join("\n");
    Bool.match(now === order, { onTrue: () => undefined, onFalse: () => reorder(keys) });
    order = now;
    return furthest;
  };

  /** Takes everything this layer drew out of the SVG. */
  const clear = () => {
    for (const made of drawn.values()) made.group.remove();
    drawn.clear();
    defs.remove();
    shadows.remove();
  };

  /** Shows, dims or hides the patched cables from the next frame on. */
  const show = (next: CableVisibility) => {
    visibility = next;
  };

  return { set, hold, point: pointAt, measure, frame, clear, show };
}

type Layer = ReturnType<typeof cableLayer>;

/** What dragging a cable means for the patch, in the words `Port` uses for a press. */
export const CablesEvent = UiSchema.TaggedEnum({
  // A cable picked up from this port, or let go over it.
  Pressed: { port: Schema.String },
  // A cable let go anywhere but a port, or a pointer the browser took away.
  Cancelled: {},
});
export type CablesEvent = typeof CablesEvent.Type;

/** What the pointer did over the rack, and the port under it, if any. */
export type Hand = Data.TaggedEnum<{
  Down: { readonly port: string | undefined; readonly x: number; readonly y: number };
  Move: { readonly x: number; readonly y: number };
  Up: { readonly port: string | undefined };
  Lost: {};
}>;
export const Hand = Data.taggedEnum<Hand>();

/** Where a drag is: not started, a press that may yet be a click, or a cable on the move. */
export type Drag = Data.TaggedEnum<{
  Idle: {};
  Pending: { readonly port: string; readonly x: number; readonly y: number };
  Dragging: { readonly port: string };
}>;
export const Drag = Data.taggedEnum<Drag>();

interface Stepped {
  readonly drag: Drag;
  readonly event: CablesEvent | undefined;
  // The drag ended just now, so the click the browser sends after it is not a press.
  readonly ended: boolean;
}

// A press that travels less than this is a click, and the port's own. A plug is pulled,
// not nudged, out of its jack.
const pull = 6;

const stay = (drag: Drag): Stepped => ({ drag, event: undefined, ended: false });
const finish = (event: CablesEvent): Stepped => ({ drag: Drag.Idle(), event, ended: true });

const fromIdle = (hand: Hand, holding: boolean) =>
  Match.value({ hand, holding }).pipe(
    Match.when({ hand: { _tag: "Down", port: Match.string }, holding: false }, ({ hand }) =>
      stay(Drag.Pending({ port: hand.port, x: hand.x, y: hand.y })),
    ),
    Match.orElse(() => stay(Drag.Idle())),
  );

const pulled = (pending: Extract<Drag, { _tag: "Pending" }>, x: number, y: number) =>
  Bool.match(Math.hypot(x - pending.x, y - pending.y) >= pull, {
    onTrue: (): Stepped => ({
      drag: Drag.Dragging({ port: pending.port }),
      event: CablesEvent.Pressed({ port: pending.port }),
      ended: false,
    }),
    onFalse: () => stay(pending),
  });

const fromPending = (pending: Extract<Drag, { _tag: "Pending" }>, hand: Hand) =>
  Hand.$match(hand, {
    Down: () => stay(pending),
    Move: ({ x, y }) => pulled(pending, x, y),
    Up: () => stay(Drag.Idle()),
    Lost: () => stay(Drag.Idle()),
  });

const letGo = (port: string | undefined) =>
  Option.match(Option.fromUndefinedOr(port), {
    onNone: () => CablesEvent.Cancelled(),
    onSome: (over) => CablesEvent.Pressed({ port: over }),
  });

const fromDragging = (dragging: Drag, hand: Hand) =>
  Hand.$match(hand, {
    Down: () => stay(dragging),
    Move: () => stay(dragging),
    Up: ({ port }) => finish(letGo(port)),
    Lost: () => finish(CablesEvent.Cancelled()),
  });

/**
 * One step of dragging a cable. A press on a port that pulls six pixels picks the cable up
 * there; letting go over a port presses that port, and anywhere else puts the cable down.
 * A press that does not travel is a click, left to the port. With a cable already in hand,
 * from a click, the next click puts it down, so no drag starts.
 */
export function dragStep(drag: Drag, hand: Hand, holding: boolean): Stepped {
  return Drag.$match(drag, {
    Idle: () => fromIdle(hand, holding),
    Pending: (pending) => fromPending(pending, hand),
    Dragging: (dragging) => fromDragging(dragging, hand),
  });
}

const CableSchema = Schema.Struct({
  from: Schema.String,
  to: Schema.String,
  colour: Schema.optional(Schema.String),
});
const HeldSchema = Schema.Struct({ port: Schema.String, colour: Schema.optional(Schema.String) });

const Args = {
  cables: Schema.Array(CableSchema),
  // Anything that may move the ports without resizing the rack, such as a module moved
  // along its row: a new value measures the ports again.
  layout: Schema.Number,
  held: Schema.optional(HeldSchema),
  // Still whatever the system says, as a page with its own motion setting may ask.
  reduced: Schema.Boolean,
  visibility: CableVisibility,
};

interface HangArgs {
  readonly cables: ReadonlyArray<CableLine>;
  readonly layout: number;
  readonly held?: HeldCable | undefined;
  readonly reduced: boolean;
  readonly visibility: CableVisibility;
}

const portOf = (target: EventTarget | null, rack: Element) =>
  Option.getOrUndefined(
    Option.flatMap(
      Option.liftPredicate(target, (it): it is Element => it instanceof Element),
      (element) =>
        Option.filter(Option.fromNullishOr(element.closest<HTMLElement>("[data-port]")), (port) =>
          rack.contains(port),
        ),
    ).pipe(Option.flatMap((port) => Option.fromUndefinedOr(port.dataset.port))),
  );

/**
 * Sent from a rack, bubbling, whenever a module in hand moves without the rack changing
 * size: the cables measure their ports again when they hear it.
 */
export const rackMoved = "rack-moved";

// Swallows the one click the browser sends after a drag, so the port under the release is
// not pressed a second time.
export const swallowClick = (doc: Document) => {
  const swallow = (event: Event) => {
    event.stopPropagation();
    event.preventDefault();
  };
  doc.addEventListener("click", swallow, { capture: true, once: true });
  setTimeout(() => doc.removeEventListener("click", swallow, { capture: true }), 0);
};

// The frame loop over one rack's layer, and the pointer over it. The loop runs only while a
// cable is still moving, and wakes when the patch changes, the rack resizes, the pointer
// moves a cable in hand, or the reduced-motion preference flips.
const hanging = (svg: SVGSVGElement, first: HangArgs, emit: (event: CablesEvent) => void) => {
  const doc = svg.ownerDocument;
  const view = doc.defaultView;
  const rack = svg.parentElement;
  const motion = view?.matchMedia?.("(prefers-reduced-motion: reduce)");
  const contrast = view?.matchMedia?.("(forced-colors: active)");
  let args = first;
  let pointer: End | undefined;
  let drag: Drag = Drag.Idle();
  let handle: number | undefined;
  const build = (): Layer => {
    const made = cableLayer(svg, {
      reduced: args.reduced || motion?.matches === true,
      forced: contrast?.matches === true,
    });
    made.set(args.cables);
    made.show(args.visibility);
    made.hold(args.held);
    made.point(pointer);
    return made;
  };
  let layer = build();
  const step = (time: number, deltaMs: number) => {
    layer.measure();
    handle = Bool.match(layer.frame(deltaMs) > still, {
      onTrue: () => requestAnimationFrame((next) => step(next, next - time)),
      onFalse: () => undefined,
    });
  };
  const wake = () => {
    handle ??= requestAnimationFrame((time) => step(time, 1000 / 60));
  };
  const rebuild = () => {
    layer.clear();
    layer = build();
    wake();
  };

  const within = (event: PointerEvent): End =>
    Option.match(Option.fromNullishOr(rack), {
      onNone: () => ({ x: event.clientX, y: event.clientY }),
      onSome: (it) => {
        const box = it.getBoundingClientRect();
        return { x: event.clientX - box.left, y: event.clientY - box.top };
      },
    });
  const follow = (at: End | undefined) => {
    pointer = at;
    layer.point(at);
    given(args.held, wake);
  };
  const feed = (hand: Hand, event: PointerEvent) => {
    const before = drag;
    const next = dragStep(drag, hand, args.held !== undefined);
    drag = next.drag;
    // Once a cable is on the move, the rack keeps the pointer wherever it goes.
    Bool.match(before._tag === "Pending" && drag._tag === "Dragging", {
      onTrue: () => attempt(() => rack?.setPointerCapture(event.pointerId)),
      onFalse: () => undefined,
    });
    Bool.match(next.ended, { onTrue: () => swallowClick(doc), onFalse: () => undefined });
    given(next.event, emit);
  };
  // Under a captured pointer every event comes to the rack, so the port under a release is
  // found by where it was, not by its target.
  const portUnder = (event: PointerEvent) =>
    Option.match(Option.fromNullishOr(rack), {
      onNone: () => undefined,
      onSome: (it) => portOf(doc.elementFromPoint?.(event.clientX, event.clientY) ?? null, it),
    });

  const down = (event: PointerEvent) =>
    given(primary(event.button, event), (pressed) => {
      follow(within(pressed));
      feed(
        Hand.Down({
          port: Option.getOrUndefined(
            Option.flatMap(Option.fromNullishOr(rack), (it) =>
              Option.fromUndefinedOr(portOf(pressed.target, it)),
            ),
          ),
          x: pressed.clientX,
          y: pressed.clientY,
        }),
        pressed,
      );
    });
  const move = (event: PointerEvent) => {
    follow(within(event));
    feed(Hand.Move({ x: event.clientX, y: event.clientY }), event);
  };
  const up = (event: PointerEvent) => feed(Hand.Up({ port: portUnder(event) }), event);
  const lost = (event: PointerEvent) => feed(Hand.Lost(), event);
  // A pointer that leaves the rack leaves the plug to hang, unless it is dragging it.
  const leave = () =>
    Bool.match(drag._tag === "Dragging", {
      onTrue: () => undefined,
      onFalse: () => follow(undefined),
    });
  const listeners = [
    ["pointerdown", down],
    ["pointermove", move],
    ["pointerup", up],
    ["pointercancel", lost],
    ["pointerleave", leave],
  ] as const;
  for (const [name, listener] of listeners) rack?.addEventListener(name, listener);

  // A module carried across the rack moves its ports without resizing anything.
  rack?.addEventListener(rackMoved, wake);
  const observer = given(view?.ResizeObserver, (Observer) => new Observer(wake));
  given(rack ?? undefined, (it) => observer?.observe(it));
  motion?.addEventListener("change", rebuild);
  contrast?.addEventListener("change", rebuild);
  wake();
  return {
    update: (next: HangArgs) => {
      const turned = next.reduced !== args.reduced;
      args = next;
      // Asked to hold still, or let go again, the cables are drawn afresh in that motion.
      Bool.match(turned, {
        onTrue: rebuild,
        onFalse: () => {
          layer.set(next.cables);
          layer.hold(next.held);
          layer.show(next.visibility);
          wake();
        },
      });
    },
    stop: () => {
      given(handle, cancelAnimationFrame);
      for (const [name, listener] of listeners) rack?.removeEventListener(name, listener);
      observer?.disconnect();
      rack?.removeEventListener(rackMoved, wake);
      motion?.removeEventListener("change", rebuild);
      contrast?.removeEventListener("change", rebuild);
      attempt(layer.clear);
    },
  };
};

type Running = ReturnType<typeof hanging>;

const following = (running: Running, changes: Stream.Stream<HangArgs>) =>
  Stream.runForEach(changes, (next) => Effect.sync(() => running.update(next)));

// The loop starts with the element and stops with it, however the element goes.
const hangOver = (svg: SVGSVGElement, args: HangArgs, changes: Stream.Stream<HangArgs>) =>
  Stream.callback<CablesEvent>((queue) => {
    const start = Effect.sync(() => hanging(svg, args, (event) => Queue.offerUnsafe(queue, event)));
    const stop = (running: Running) => Effect.sync(running.stop);
    return Effect.acquireRelease(start, stop).pipe(
      Effect.flatMap((running) => Effect.forkScoped(following(running, changes))),
    );
  });

/** The frame loop and pointer over the rack the overlay's SVG sits in. */
export const Hang = Mount.makeStream("CablesHang", { args: Args }, hangOver);

const overlay = Style.make({
  position: "absolute",
  inset: "0",
  // Above a module lifted out of its rack: the cables plugged into it come with it.
  zIndex: "3",
  width: "100%",
  height: "100%",
  overflow: "visible",
  pointerEvents: "none",
});

/**
 * The patch cables over a rack. Put it directly inside the rack's root, which must be
 * positioned, after the modules, so the cables hang over the panels. A cable dragged from a
 * port and let go is reported as presses, as `Port` reports them, for the same patch rules.
 * It is a picture only: a screen reader reads the patch from the ports and the patch list.
 */
export const Cables = Html.component({
  name: "Cables",
  props: Schema.Struct({
    cables: Schema.Array(CableSchema),
    layout: Schema.optional(Schema.Number),
    held: Schema.optional(HeldSchema),
    /** Draws the cables still, as under reduced motion, whatever the system says. */
    reducedMotion: Schema.optional(Schema.Boolean),
    /** Shows the patched cables, dims them to let the panels through, or hides them. */
    visibility: Schema.optional(CableVisibility),
  }),
  model: Schema.Struct({}),
  message: CablesEvent,
  events: CablesEvent,
}).make({
  init: () => ({}),
  update: ($, event) => $.emit(event),
  view: (h) =>
    h.svg
      .attr("aria-hidden", "true")
      .attr("data-part", "cables")
      .pipe(css(overlay))
      .onMount(
        Hang({
          cables: h.props.cables,
          layout: h.props.layout ?? 0,
          held: h.props.held,
          reduced: h.props.reducedMotion === true,
          visibility: h.props.visibility ?? "Shown",
        }),
      ),
});
