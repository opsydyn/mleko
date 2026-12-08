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
