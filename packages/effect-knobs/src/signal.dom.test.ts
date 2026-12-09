// @vitest-environment happy-dom
import { afterEach, expect, it } from "@effect/vitest";

import { cableLayer } from "./cables.ts";
import { signalColours } from "./signal.ts";

// The cables over a rack take their colour from what their output carries, read from its
// port's `data-kind`, unless the caller gives one.

const SVG = "http://www.w3.org/2000/svg";
afterEach(() => document.body.replaceChildren());

const rack = () => {
  const root = document.createElement("div");
  root.getBoundingClientRect = () => new DOMRect(0, 0, 800, 400);
  const svg = document.createElementNS(SVG, "svg");
  root.append(svg);
  document.body.append(root);
  const port = (id: string, x: number, kind?: string) => {
    const element = document.createElement("button");
    element.dataset.port = id;
    if (kind !== undefined) element.dataset.kind = kind;
    element.getBoundingClientRect = () => new DOMRect(x, 100, 30, 30);
    root.append(element);
  };
  return { svg, port };
};
const stroke = (svg: SVGSVGElement, key: string) =>
  svg.querySelector(`[data-cable="${key}"] [data-part="body"]`)?.getAttribute("stroke");

it("colours a cable by its output's kind, unless it has a colour of its own", () => {
  const { svg, port } = rack();
  port("milk", 100, "Picture");
  port("screen", 300, "Picture");
  port("env", 400, "Control");
  port("osc", 500);
  port("filter", 600);
  const layer = cableLayer(svg, { reduced: true });
  layer.set([
    { from: "milk", to: "screen" },
    { from: "env", to: "filter" },
    { from: "osc", to: "filter" },
    { from: "osc", to: "screen", colour: "#c8442e" },
  ]);
  layer.measure();
  layer.frame(16);
  expect(stroke(svg, "milk>screen")).toBe(signalColours.Picture);
  expect(stroke(svg, "env>filter")).toBe(signalColours.Control);
  // A port that says nothing carries audio.
  expect(stroke(svg, "osc>filter")).toBe(signalColours.Audio);
  expect(stroke(svg, "osc>screen")).toBe("#c8442e");
});

it("colours the cable in hand by the kind of the port it is held from", () => {
  const { svg, port } = rack();
  port("milk", 100, "Picture");
  const layer = cableLayer(svg, { reduced: true });
  layer.hold({ port: "milk" });
  layer.point({ x: 300, y: 300 });
  layer.measure();
  layer.frame(16);
  expect(stroke(svg, "held")).toBe(signalColours.Picture);
});
