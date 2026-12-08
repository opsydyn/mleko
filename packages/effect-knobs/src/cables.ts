import { Component, Mount } from "effect/ui";
import { Html } from "effect/ui/html";
import { Style } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool, Effect, Option, Schema, Stream } from "effect";

import { attempt, given } from "./decide.ts";
import { makeRope, ropePath, ropeSag, ropeStep, type End, type Rope } from "./rope.ts";

// The patch cables over a rack, drawn in one SVG laid over it. It finds every `Port` by its
// `data-port`, however deep inside the rack's modules it sits, and hangs a rope between each
// pair the patch joins. The patch itself is the caller's: this only draws it.
//
// The drawing layer is a plain object so it can be tested without a frame loop; `Cables`
// runs it on animation frames, and only while a cable is still moving.

/** One cable to draw: from an output's id to an input's, in a colour of its own. */
export interface CableLine {
  readonly from: string;
  readonly to: string;
  readonly colour?: string | undefined;
}

// A moulded boot holds the cable straight out of the plug for a short way before it is
// free to bend: about half the jack's width, seen face-on as a short drop.
const boot = 0.45;
// A patch cable is about a seventh as thick as the panel nut around its jack.
const gauge = 0.14;
const hairline = 2;
// Matte black PVC, the colour of most patch cables.
const plainCable = "#1d1e21";
// Below this many pixels a frame moved, the cables are still and the loop stops.
const still = 0.02;

/** Where a cable leaves its plug and starts to hang: straight below the port's centre. */
export const leadOf = (end: End, size: number): End => ({ x: end.x, y: end.y + size * boot });

/** How thick a cable is beside a port `size` pixels across, never thinner than a hairline. */
export const cableWidth = (size: number) => Math.max(hairline, size * gauge);

interface Socket {
  readonly centre: End;
  readonly size: number;
}

interface Drawn {
  readonly group: SVGGElement;
  readonly body: SVGPathElement;
  readonly sheen: SVGPathElement;
  readonly shadow: SVGPathElement;
  rope: Rope | undefined;
}

const SVG = "http://www.w3.org/2000/svg";
const keyOf = (cable: CableLine) => `${cable.from}>${cable.to}`;
const tenth = (value: number) => Math.round(value * 10) / 10 || 0;
const point = (end: End) => `${tenth(end.x)} ${tenth(end.y)}`;

// Each layer's shadow filter needs an id no other layer on the page uses.
let layers = 0;

/** The drawing over one rack: its SVG must sit directly inside the rack's root element. */
export function cableLayer(svg: SVGSVGElement, { reduced }: { readonly reduced: boolean }) {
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
  defs.append(filter);
  // Every shadow sits in one group under every cable, so no cable's shadow falls on top of
  // a cable hung before it.
  const shadows = make("g", { "data-part": "shadows", filter: `url(#${blur})` });
  svg.append(defs, shadows);

  let cables: ReadonlyArray<CableLine> = [];
  let sockets = new Map<string, Socket>();
  const drawn = new Map<string, Drawn>();
  let order = "";

  const socketOf =
    (rack: DOMRect) =>
    (element: HTMLElement): [string, Socket] => {
      const at = element.getBoundingClientRect();
      return [
        element.dataset.port ?? "",
        {
          centre: { x: at.left + at.width / 2 - rack.left, y: at.top + at.height / 2 - rack.top },
          size: Math.min(at.width, at.height),
        },
      ];
    };

  const drawing = (key: string) => {
    const group = make("g", { "data-cable": key });
    const body = make("path", { "data-part": "body", fill: "none", "stroke-linecap": "round" });
    // One soft highlight along the top of the cable: matte, not glossy.
    const sheen = make("path", {
      "data-part": "sheen",
      fill: "none",
      "stroke-linecap": "round",
      stroke: "rgb(255 255 255 / 0.16)",
    });
    const shadow = make("path", {
      fill: "none",
      "stroke-linecap": "round",
      stroke: "rgb(0 0 0 / 0.38)",
    });
    group.append(body, sheen);
    const made: Drawn = { group, body, sheen, shadow, rope: undefined };
    drawn.set(key, made);
    return made;
  };

  const hang = (cable: CableLine, from: Socket, to: Socket, deltaMs: number) => {
    const made = drawn.get(keyOf(cable)) ?? drawing(keyOf(cable));
    const a = leadOf(from.centre, from.size);
    const b = leadOf(to.centre, to.size);
    const { shape, moved } = Bool.match(reduced, {
      onTrue: () => ({ shape: ropeSag(a, b), moved: 0 }),
      onFalse: () => {
        const rope = (made.rope ??= makeRope(a, b));
        return { moved: ropeStep(rope, a, b, deltaMs), shape: rope.now };
      },
    });
    // From the port's centre, down the boot, along the rope and up into the far plug.
    const d = `M${point(from.centre)} L${ropePath(shape).slice(1)} L${point(to.centre)}`;
    const width = cableWidth(from.size);
    made.body.setAttribute("d", d);
    made.body.setAttribute("stroke", cable.colour ?? plainCable);
    made.body.setAttribute("stroke-width", String(width));
    made.sheen.setAttribute("d", d);
    made.sheen.setAttribute("stroke-width", String(tenth(width * 0.3)));
    made.sheen.setAttribute("transform", `translate(0 ${tenth(-width * 0.18)})`);
    made.shadow.setAttribute("d", d);
    made.shadow.setAttribute("stroke-width", String(width));
    made.shadow.setAttribute("transform", `translate(0 ${tenth(width * 0.9)})`);
    return moved;
  };

  /** The cables to draw, oldest first: the last hangs on top. */
  const set = (next: ReadonlyArray<CableLine>) => {
    cables = next;
  };

  const portsIn = (rack: Element) =>
    new Map(
      [...rack.querySelectorAll<HTMLElement>("[data-port]")].map(
        socketOf(rack.getBoundingClientRect()),
      ),
    );
  /** Finds every port inside the rack again, and where each one is. */
  const measure = () => {
    sockets = Option.match(Option.fromNullishOr(svg.parentElement), {
      onNone: () => new Map(),
      onSome: portsIn,
    });
  };

  // A cable is drawn only while both its ports are on the page.
  const place = (cable: CableLine) =>
    Option.match(
      Option.zipWith(
        Option.fromUndefinedOr(sockets.get(cable.from)),
        Option.fromUndefinedOr(sockets.get(cable.to)),
        (from, to) => ({ cable, from, to }),
      ),
      { onNone: () => [], onSome: (placed) => [placed] },
    );

  // Newest on top: the groups go back in the patch's order, only when that order changed.
  const reorder = (keys: ReadonlyArray<string>) => {
    const ordered = keys.map((key) => drawn.get(key)!);
    svg.append(...ordered.map((made) => made.group));
    shadows.append(...ordered.map((made) => made.shadow));
  };

  /** Moves and draws every cable by `deltaMs`; says how far the furthest point moved. */
  const frame = (deltaMs: number) => {
    const placed = cables.flatMap(place);
    const keys = placed.map(({ cable }) => keyOf(cable));
    const kept = new Set(keys);
    for (const [key, made] of [...drawn].filter(([key]) => !kept.has(key))) {
      made.group.remove();
      made.shadow.remove();
      drawn.delete(key);
    }
    let furthest = 0;
    for (const { cable, from, to } of placed)
      furthest = Math.max(furthest, hang(cable, from, to, deltaMs));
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

  return { set, measure, frame, clear };
}

type Layer = ReturnType<typeof cableLayer>;

const CableSchema = Schema.Struct({
  from: Schema.String,
  to: Schema.String,
  colour: Schema.optional(Schema.String),
});

const Args = {
  cables: Schema.Array(CableSchema),
  // Anything that may move the ports without resizing the rack, such as a module moved
  // along its row: a new value measures the ports again.
  layout: Schema.Number,
};

// The frame loop over one rack's layer. It runs only while a cable is still moving, and
// wakes when the patch changes, the rack resizes, or the reduced-motion preference flips.
const hanging = (svg: SVGSVGElement, first: { readonly cables: ReadonlyArray<CableLine> }) => {
  const view = svg.ownerDocument.defaultView;
  const motion = view?.matchMedia?.("(prefers-reduced-motion: reduce)");
  let cables = first.cables;
  let handle: number | undefined;
  const build = (): Layer => {
    const made = cableLayer(svg, { reduced: motion?.matches === true });
    made.set(cables);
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
  const observer = given(view?.ResizeObserver, (Observer) => new Observer(wake));
  given(svg.parentElement ?? undefined, (rack) => observer?.observe(rack));
  motion?.addEventListener("change", rebuild);
  wake();
  return {
    update: (next: { readonly cables: ReadonlyArray<CableLine> }) => {
      cables = next.cables;
      layer.set(cables);
      wake();
    },
    stop: () => {
      given(handle, cancelAnimationFrame);
      observer?.disconnect();
      motion?.removeEventListener("change", rebuild);
      attempt(layer.clear);
    },
  };
};

type Running = ReturnType<typeof hanging>;
type HangArgs = { readonly cables: ReadonlyArray<CableLine>; readonly layout: number };

const following = (running: Running, changes: Stream.Stream<HangArgs>) =>
  Stream.runForEach(changes, (next) => Effect.sync(() => running.update(next)));

// The loop starts with the element and stops with it, however the element goes.
const hangOver = (svg: SVGSVGElement, args: HangArgs, changes: Stream.Stream<HangArgs>) => {
  const start = Effect.sync(() => hanging(svg, args));
  const stop = (running: Running) => Effect.sync(running.stop);
  return Effect.acquireRelease(start, stop).pipe(
    Effect.flatMap((running) => following(running, changes)),
    Effect.scoped,
    Effect.map(() => Component.noop),
  );
};

/** The frame loop that hangs the cables over the rack the overlay's SVG sits in. */
export const Hang = Mount.make("CablesHang", { args: Args }, hangOver);

const overlay = Style.make({
  position: "absolute",
  inset: "0",
  width: "100%",
  height: "100%",
  overflow: "visible",
  pointerEvents: "none",
});

/**
 * The patch cables over a rack. Put it directly inside the rack's root, which must be
 * positioned, after the modules, so the cables hang over the panels. It is a picture only:
 * a screen reader reads the patch from the ports' names and the patch list.
 */
export const Cables = Html.component({
  name: "Cables",
  props: Schema.Struct({
    cables: Schema.Array(CableSchema),
    layout: Schema.optional(Schema.Number),
  }),
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.set($.model),
  view: (h) =>
    h.svg
      .attr("aria-hidden", "true")
      .attr("data-part", "cables")
      .pipe(css(overlay))
      .onMount(Hang({ cables: h.props.cables, layout: h.props.layout ?? 0 })),
});
