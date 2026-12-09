// @vitest-environment happy-dom
import { afterEach, expect, it } from "@effect/vitest";

import { cableLayer } from "./cables.ts";
import { plugPaint, plugRadius } from "./plug.ts";

// The plug is drawn twice: seated, in CSS, by `Port`; in hand, in SVG, by `Cables`. These
// tests hold both to the one paint, so the plug a user picks up is the plug they put in.

const SVG = "http://www.w3.org/2000/svg";
const rect = (x: number, y: number, width: number, height: number) =>
  ({ left: x, top: y, width, height, right: x + width, bottom: y + height, x, y }) as DOMRect;
afterEach(() => document.body.replaceChildren());

const colour = "#c8442e";

// A plug in hand over a 30px port, measured from its circles.
const inHand = (forcedColours = false) => {
  const root = document.createElement("div");
  root.getBoundingClientRect = () => rect(0, 0, 400, 300);
  const svg = document.createElementNS(SVG, "svg");
  root.append(svg);
  const port = document.createElement("button");
  port.dataset.port = "osc";
  port.getBoundingClientRect = () => rect(100, 100, 30, 30);
  root.append(port);
  document.body.append(root);
  const layer = cableLayer(svg, { reduced: true, forced: forcedColours });
  layer.hold({ port: "osc", colour });
  layer.point({ x: 200, y: 200 });
  layer.measure();
  layer.frame(16);
  const group = svg.querySelector('[data-cable="held"]')!;
  const [face, light, ribs, collar, bore] = [...group.querySelectorAll("circle")].map(
    (circle) => (name: string) => circle.getAttribute(name) ?? "",
  );
  const gradient = svg.querySelector("radialGradient")!;
  return { face: face!, light: light!, ribs: ribs!, collar: collar!, bore: bore!, gradient };
};

it("draws the plug in hand from the same paint, in SVG", () => {
  const { face, ribs, collar, bore, gradient } = inHand();
  const radius = Number(face("r"));
  const near = (value: string, expected: number) =>
    expect(Math.abs(Number(value) - expected)).toBeLessThanOrEqual(0.06);
  // The same plug, the same share of the port: 68% across.
  near(face("r"), 30 * 0.34);
  near(bore("r"), radius * plugRadius(plugPaint.bore));
  near(collar("r"), radius * plugRadius(plugPaint.collar));
  expect(collar("fill")).toBe(`color-mix(in srgb, ${colour} ${plugPaint.collarShade}%, #000)`);
  // Ribs as wide and as far apart as the seated plug's.
  const [dark, gap] = ribs("stroke-dasharray").split(" ").map(Number);
  expect(gap! / dark!).toBeCloseTo(plugPaint.ribGap / plugPaint.rib, 5);
  expect(ribs("stroke")).toBe(`rgb(0 0 0 / ${plugPaint.ribShade})`);
  // Lit from the same place, as brightly, out to the same far corner.
  expect(gradient.getAttribute("cx")).toBe(`${plugPaint.lightX}%`);
  expect(gradient.getAttribute("cy")).toBe(`${plugPaint.lightY}%`);
  const stops = [...gradient.querySelectorAll("stop")].map((stop) =>
    stop.getAttribute("stop-color"),
  );
  expect(stops[0]).toBe(`rgb(255 255 255 / ${plugPaint.lift / 100})`);
  expect(stops.at(-1)).toBe(`rgb(0 0 0 / ${plugPaint.fall / 100})`);
});

it("draws the plug in hand as the seated one is drawn with colours forced", () => {
  const { face, bore } = inHand(true);
  expect(Number(bore("r")) / Number(face("r"))).toBeCloseTo(plugRadius(plugPaint.forcedBore), 1);
});
