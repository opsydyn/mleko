// @vitest-environment happy-dom
import { afterEach, expect, it } from "@effect/vitest";

import { cableLayer, cableWidth, leadOf } from "./cables.ts";
import { ropeSag } from "./rope.ts";

const SVG = "http://www.w3.org/2000/svg";
const rect = (x: number, y: number, width: number, height: number) =>
  ({ left: x, top: y, width, height, right: x + width, bottom: y + height, x, y }) as DOMRect;

afterEach(() => document.body.replaceChildren());

// A rack at (100, 50) on the page, and its overlay.
const rack = () => {
  const root = document.createElement("div");
  root.getBoundingClientRect = () => rect(100, 50, 800, 400);
  const svg = document.createElementNS(SVG, "svg");
  root.append(svg);
  document.body.append(root);
  return { root, svg };
};
// A port somewhere inside `parent`, `size` pixels square, its corner at (x, y) on the page.
const port = (parent: Element, id: string, x: number, y: number, size = 30) => {
  const element = document.createElement("button");
  element.dataset.port = id;
  let at = rect(x, y, size, size);
  element.getBoundingClientRect = () => at;
  parent.append(element);
  return { move: (nx: number, ny: number) => (at = rect(nx, ny, size, size)) };
};
const numbers = (path: string) => path.match(/-?\d+(\.\d+)?/g)!.map(Number);
const bodies = (svg: SVGSVGElement) =>
  [...svg.querySelectorAll<SVGPathElement>('[data-part="body"]')].map(
    (body) => body.parentElement!.dataset.cable,
  );
const body = (svg: SVGSVGElement, key: string) =>
  svg.querySelector<SVGPathElement>(`[data-cable="${key}"] [data-part="body"]`)!;

it("finds ports however deeply they sit inside other components, and joins their centres", () => {
  const { root, svg } = rack();
  // As a Port sits in a SynthPanel in a Rack.
  const panel = root.appendChild(document.createElement("section"));
  const row = panel.appendChild(document.createElement("div"));
  port(row.appendChild(document.createElement("span")), "osc", 160, 90);
  port(root, "filter", 560, 300);
  const layer = cableLayer(svg, { reduced: false });
  layer.set([{ from: "osc", to: "filter" }]);
  layer.measure();
  layer.frame(16);
  const d = numbers(body(svg, "osc>filter").getAttribute("d")!);
  // Centres, measured from the rack's corner: (160 + 15 - 100, 90 + 15 - 50) and so on.
  expect(d.slice(0, 2)).toEqual([75, 55]);
  expect(d.slice(-2)).toEqual([475, 265]);
});

it("drops straight down from each plug before it bends, as a moulded boot holds it", () => {
  const { root, svg } = rack();
  port(root, "osc", 160, 90);
  port(root, "filter", 560, 300);
  const layer = cableLayer(svg, { reduced: false });
  layer.set([{ from: "osc", to: "filter" }]);
  layer.measure();
  layer.frame(16);
  const d = body(svg, "osc>filter").getAttribute("d")!;
  const lead = leadOf({ x: 75, y: 55 }, 30);
  expect(d.startsWith(`M75 55 L${lead.x} ${lead.y}`)).toBe(true);
  expect(lead).toEqual({ x: 75, y: 55 + 30 * 0.45 });
  expect(d.endsWith(`L475 265`)).toBe(true);
});

it("is as thick as a patch cable beside its jack, whatever the rack's size", () => {
  const { root, svg } = rack();
  port(root, "osc", 160, 90, 40);
  port(root, "filter", 560, 300, 40);
  const layer = cableLayer(svg, { reduced: false });
  layer.set([{ from: "osc", to: "filter", colour: "#c8442e" }]);
  layer.measure();
  layer.frame(16);
  expect(body(svg, "osc>filter").getAttribute("stroke-width")).toBe(String(cableWidth(40)));
  expect(body(svg, "osc>filter").getAttribute("stroke")).toBe("#c8442e");
  expect(cableWidth(40)).toBeCloseTo(40 * 0.14);
  // Never thinner than a hairline, however small the rack is drawn.
  expect(cableWidth(4)).toBe(2);
});

it("hangs the newest cable on top, and takes out a cable the patch drops", () => {
  const { root, svg } = rack();
  for (const [id, x] of [
    ["a", 120],
    ["b", 220],
    ["c", 320],
    ["d", 420],
  ] as const)
    port(root, id, x, 90);
  const layer = cableLayer(svg, { reduced: false });
  layer.set([{ from: "a", to: "b" }]);
  layer.measure();
  layer.frame(16);
  layer.set([
    { from: "a", to: "b" },
    { from: "c", to: "d" },
  ]);
  layer.frame(16);
  expect(bodies(svg)).toEqual(["a>b", "c>d"]);
  layer.set([{ from: "c", to: "d" }]);
  layer.frame(16);
  expect(bodies(svg)).toEqual(["c>d"]);
});

it("puts every shadow beneath every cable", () => {
  const { root, svg } = rack();
  for (const [id, x] of [
    ["a", 120],
    ["b", 220],
    ["c", 320],
    ["d", 420],
  ] as const)
    port(root, id, x, 90);
  const layer = cableLayer(svg, { reduced: false });
  layer.set([
    { from: "a", to: "b" },
    { from: "c", to: "d" },
  ]);
  layer.measure();
  layer.frame(16);
  const order = [...svg.children].map((child) => child.getAttribute("data-part") ?? "cable");
  expect(order.indexOf("shadows")).toBeLessThan(order.indexOf("cable"));
  expect(svg.querySelectorAll('[data-part="shadows"] path')).toHaveLength(2);
});

it("leaves out a cable whose port is not on the page, and draws it once the port is", () => {
  const { root, svg } = rack();
  port(root, "osc", 160, 90);
  const layer = cableLayer(svg, { reduced: false });
  layer.set([{ from: "osc", to: "filter" }]);
  layer.measure();
  expect(() => layer.frame(16)).not.toThrow();
  expect(bodies(svg)).toEqual([]);
  port(root, "filter", 560, 300);
  layer.measure();
  layer.frame(16);
  expect(bodies(svg)).toEqual(["osc>filter"]);
});

it("says it is moving after a port moves, and comes to rest", () => {
  const { root, svg } = rack();
  port(root, "osc", 160, 90);
  const filter = port(root, "filter", 560, 300);
  const layer = cableLayer(svg, { reduced: false });
  layer.set([{ from: "osc", to: "filter" }]);
  layer.measure();
  // A new cable is cut already hanging still.
  expect(layer.frame(16)).toBeLessThan(0.5);
  filter.move(400, 120);
  layer.measure();
  expect(layer.frame(16)).toBeGreaterThan(1);
  let moving = 1;
  for (let frames = 0; frames < 120 && moving > 0.02; frames++) moving = layer.frame(1000 / 60);
  expect(moving).toBeLessThanOrEqual(0.02);
});

it("under reduced motion, hangs each cable still in its sag and never asks to move", () => {
  const { root, svg } = rack();
  port(root, "osc", 160, 90);
  const filter = port(root, "filter", 560, 300);
  const layer = cableLayer(svg, { reduced: true });
  layer.set([{ from: "osc", to: "filter" }]);
  layer.measure();
  expect(layer.frame(16)).toBe(0);
  filter.move(400, 120);
  layer.measure();
  expect(layer.frame(16)).toBe(0);
  // The still shape between the two leads, from (75, 55) and (315, 85).
  const sag = ropeSag(leadOf({ x: 75, y: 55 }, 30), leadOf({ x: 315, y: 85 }, 30));
  const d = numbers(body(svg, "osc>filter").getAttribute("d")!);
  const middle = sag.length / 2 - 1;
  expect(d).toContain(Math.round(sag[middle]! * 10) / 10);
});

// The cable in hand: one end in its port, the other in the user's fingers.
const held = (svg: SVGSVGElement) => svg.querySelector<SVGGElement>('[data-cable="held"]');
// Where the cable hangs lowest: the same point read from either end.
const lowest = (group: SVGGElement) => {
  const d = numbers(group.querySelector('[data-part="body"]')!.getAttribute("d")!);
  const points = Array.from({ length: d.length / 2 }, (_, i) => [d[i * 2]!, d[i * 2 + 1]!]);
  return points.reduce((low, point) => (point[1]! > low[1]! ? point : low));
};
const apart = (a: Array<number>, b: Array<number>) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);
// How far the cable moved, point by point, over its first three quarters: the end that was
// lifted moves, the rest of the cable should not jump.
const jump = (before: string, after: string) => {
  const [a, b] = [numbers(before), numbers(after)];
  const pairs = Math.floor((a.length / 2) * 0.75);
  return Math.max(
    ...Array.from({ length: pairs }, (_, i) =>
      apart([a[i * 2]!, a[i * 2 + 1]!], [b[i * 2]!, b[i * 2 + 1]!]),
    ),
  );
};

it("carries a loose cable from the held port to the pointer, with its plug in hand", () => {
  const { root, svg } = rack();
  port(root, "osc", 160, 90);
  const layer = cableLayer(svg, { reduced: false });
  layer.hold({ port: "osc", colour: "#c8442e" });
  layer.point({ x: 300, y: 200 });
  layer.measure();
  layer.frame(16);
  const d = numbers(held(svg)!.querySelector('[data-part="body"]')!.getAttribute("d")!);
  expect(d.slice(0, 2)).toEqual([75, 55]);
  expect(d.slice(-2)).toEqual([300, 200]);
  const plug = held(svg)!.querySelector('[data-part="plug"]')!;
  expect([plug.getAttribute("cx"), plug.getAttribute("cy")]).toEqual(["300", "200"]);
  expect(plug.getAttribute("fill")).toBe("#c8442e");
  // Its shadow falls with the others, beneath every cable.
  expect(svg.querySelectorAll('[data-part="shadows"] > *')).toHaveLength(2);
  layer.hold(undefined);
  layer.frame(16);
  expect(held(svg)).toBeNull();
  expect(svg.querySelectorAll('[data-part="shadows"] > *')).toHaveLength(0);
});

it("in forced colours, draws cables in the system's text colour, cased in its page colour", () => {
  const { root, svg } = rack();
  port(root, "a", 120, 90);
  port(root, "b", 420, 90);
  port(root, "osc", 160, 300);
  const layer = cableLayer(svg, { reduced: false, forced: true });
  // A near-black cable, as a caller may well choose, would vanish on a black page.
  layer.set([{ from: "a", to: "b", colour: "#1d1e21" }]);
  layer.hold({ port: "osc", colour: "#c8442e" });
  layer.point({ x: 300, y: 200 });
  layer.measure();
  layer.frame(16);
  const cable = body(svg, "a>b");
  expect(cable.getAttribute("stroke")).toBe("CanvasText");
  // The cable in hand is marked as the system marks a selection.
  expect(held(svg)!.querySelector('[data-part="body"]')!.getAttribute("stroke")).toBe("Highlight");
  // No sheen, no blur: under each cable a plain casing in the page colour, a little wider,
  // so a cable reads over any panel it crosses.
  const sheen = svg.querySelector('[data-cable="a>b"] [data-part="sheen"]')!;
  expect(sheen.getAttribute("stroke")).toBe("none");
  const shadows = svg.querySelector('[data-part="shadows"]')!;
  expect(shadows.hasAttribute("filter")).toBe(false);
  const casing = shadows.querySelector("path")!;
  expect(casing.getAttribute("stroke")).toBe("Canvas");
  expect(casing.getAttribute("d")).toBe(cable.getAttribute("d"));
  expect(casing.getAttribute("transform")).toBe("translate(0 0)");
  expect(Number(casing.getAttribute("stroke-width"))).toBeGreaterThan(
    Number(cable.getAttribute("stroke-width")),
  );
  // The plug in hand: an outlined disc, its bore in the text colour, no moulded light.
  const plug = held(svg)!.querySelector('[data-part="plug"]')!;
  expect([plug.getAttribute("fill"), plug.getAttribute("stroke")]).toEqual([
    "Canvas",
    "CanvasText",
  ]);
  const [, light, ribs, collar, ...rest] = [...held(svg)!.querySelectorAll("circle")];
  expect(light!.getAttribute("fill")).toBe("none");
  // No ribs or collar: the disc is plain but for its bore.
  expect(ribs!.getAttribute("stroke")).toBe("none");
  expect(collar!.getAttribute("fill")).toBe("none");
  expect(rest.at(-1)!.getAttribute("fill")).toBe("CanvasText");
});

it("draws in the caller's colours, with a soft shadow, when colours are not forced", () => {
  const { root, svg } = rack();
  port(root, "a", 120, 90);
  port(root, "b", 420, 90);
  const layer = cableLayer(svg, { reduced: false });
  layer.set([{ from: "a", to: "b", colour: "#1d1e21" }]);
  layer.measure();
  layer.frame(16);
  expect(body(svg, "a>b").getAttribute("stroke")).toBe("#1d1e21");
  const shadows = svg.querySelector('[data-part="shadows"]')!;
  expect(shadows.getAttribute("filter")).toMatch(/^url\(#cable-shadow-\d+\)$/);
  expect(shadows.querySelector("path")!.getAttribute("stroke")).toBe("rgb(0 0 0 / 0.38)");
});

it("dims or hides the patched cables and their shadows, never the cable in hand", () => {
  const { root, svg } = rack();
  port(root, "a", 120, 90);
  port(root, "b", 420, 90);
  port(root, "osc", 160, 300);
  const layer = cableLayer(svg, { reduced: false });
  layer.set([{ from: "a", to: "b" }]);
  layer.hold({ port: "osc" });
  layer.point({ x: 300, y: 200 });
  layer.measure();
  const patched = () => svg.querySelector<SVGGElement>('[data-cable="a>b"]')!;
  // Shadows follow the cables' order: the patched cable's first, then the held one's.
  const shadowOf = (at: number) =>
    svg.querySelectorAll<SVGElement>('[data-part="shadows"] > *')[at]!;
  const looks = (element: Element) => [
    element.getAttribute("opacity"),
    element.getAttribute("visibility"),
  ];
  layer.show("Dimmed");
  layer.frame(16);
  expect(looks(patched())).toEqual(["0.3", null]);
  expect(looks(shadowOf(0))).toEqual(["0.3", null]);
  expect(looks(held(svg)!)).toEqual([null, null]);
  layer.show("Hidden");
  layer.frame(16);
  expect(looks(patched())).toEqual([null, "hidden"]);
  expect(looks(shadowOf(0))).toEqual([null, "hidden"]);
  expect(looks(held(svg)!)).toEqual([null, null]);
  for (const shadow of svg.querySelectorAll('[data-part="shadows"] > *'))
    expect(shadow === shadowOf(0) || shadow.getAttribute("visibility") === null).toBe(true);
  layer.show("Shown");
  layer.frame(16);
  expect(looks(patched())).toEqual([null, null]);
  expect(looks(shadowOf(0))).toEqual([null, null]);
});

it("lets the plug hang below its port when no pointer is over the rack, as from the keyboard", () => {
  const { root, svg } = rack();
  port(root, "osc", 160, 90);
  const layer = cableLayer(svg, { reduced: false });
  layer.hold({ port: "osc" });
  layer.point(undefined);
  layer.measure();
  let moving = 1;
  for (let frames = 0; frames < 120 && moving > 0.02; frames++) moving = layer.frame(1000 / 60);
  expect(moving).toBeLessThanOrEqual(0.02);
  const d = numbers(held(svg)!.querySelector('[data-part="body"]')!.getAttribute("d")!);
  // Below the port, and a little to the side so the plug does not hide the panel under it.
  expect(d.at(-1)!).toBeGreaterThan(55 + 30);
  expect(d.at(-2)!).not.toBe(75);
});

it("rests a plug held from the keyboard above a port at the rack's foot, not below the rack", () => {
  const { root, svg } = rack();
  // The rack is 400 tall: a port near its foot, as a Milk's picture out sits, has no room
  // below for the plug.
  port(root, "out", 700, 375);
  const layer = cableLayer(svg, { reduced: false });
  layer.hold({ port: "out" });
  layer.point(undefined);
  layer.measure();
  let moving = 1;
  for (let frames = 0; frames < 120 && moving > 0.02; frames++) moving = layer.frame(1000 / 60);
  const d = numbers(held(svg)!.querySelector('[data-part="body"]')!.getAttribute("d")!);
  // Port centre (615, 340) in the rack. The cable ends above the port, and nothing of it
  // reaches the rack's foot at 400.
  expect(d.at(-1)!).toBeLessThan(340);
  const ys = d.filter((_, i) => i % 2 === 1);
  expect(Math.max(...ys)).toBeLessThan(400);
});

it("lifts the very cable out of an input: it stays one cable, its shape unbroken", () => {
  const { root, svg } = rack();
  port(root, "osc", 160, 90);
  port(root, "filter", 560, 300);
  const layer = cableLayer(svg, { reduced: false });
  layer.set([{ from: "osc", to: "filter", colour: "#c8442e" }]);
  layer.measure();
  layer.frame(16);
  const cable = svg.querySelector<SVGGElement>('[data-cable="osc>filter"]')!;
  const before = cable.querySelector('[data-part="body"]')!.getAttribute("d")!;
  // The patch rules unpatch it and hold it by its output; the pointer is on the input.
  layer.set([]);
  layer.hold({ port: "osc", colour: "#c8442e" });
  layer.point({ x: 475, y: 265 });
  layer.frame(16);
  expect(held(svg)).toBe(cable);
  // Its plug is lifted a little way out of the jack; the loop does not shorten at once.
  expect(jump(before, cable.querySelector('[data-part="body"]')!.getAttribute("d")!)).toBeLessThan(
    3,
  );
});

it("puts the cable in hand into its port as it hangs, whichever end was held", () => {
  const { root, svg } = rack();
  port(root, "osc", 160, 90);
  port(root, "filter", 560, 300);
  const layer = cableLayer(svg, { reduced: false });
  // Held by the input this time, and swung hard just before it is let go over the output.
  layer.hold({ port: "filter" });
  layer.point({ x: 700, y: 60 });
  layer.measure();
  layer.frame(16);
  layer.point({ x: 75, y: 55 });
  layer.frame(16);
  const hand = held(svg)!;
  const before = lowest(hand);
  layer.hold(undefined);
  layer.set([{ from: "osc", to: "filter" }]);
  layer.frame(1);
  const cable = svg.querySelector<SVGGElement>('[data-cable="osc>filter"]')!;
  expect(cable).toBe(hand);
  // Drawn from the output now, so the rope was turned end for end, not cut afresh: a fresh
  // one would hang still, not mid-swing as this one was let go.
  const d = numbers(cable.querySelector('[data-part="body"]')!.getAttribute("d")!);
  expect(d.slice(0, 2)).toEqual([75, 55]);
  expect(d.slice(-2)).toEqual([475, 265]);
  expect(apart(lowest(cable), before)).toBeLessThan(3);
  // The rope's first point after the output's lead is beside it, not across the rack by the
  // filter, where it would be had the rope not been turned.
  expect(apart([d[2]!, d[3]!], [d[4]!, d[5]!])).toBeLessThan(60);
  expect(cable.querySelector('[data-part="plug"]')).toBeNull();
});

it("under reduced motion, hangs the cable in hand still in its sag", () => {
  const { root, svg } = rack();
  port(root, "osc", 160, 90);
  const layer = cableLayer(svg, { reduced: true });
  layer.hold({ port: "osc" });
  layer.point({ x: 300, y: 200 });
  layer.measure();
  expect(layer.frame(16)).toBe(0);
  const sag = ropeSag(leadOf({ x: 75, y: 55 }, 30), leadOf({ x: 300, y: 200 }, 30));
  const d = numbers(held(svg)!.querySelector('[data-part="body"]')!.getAttribute("d")!);
  expect(d).toContain(Math.round(sag[sag.length / 2 - 1]! * 10) / 10);
});
