import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { expect, it } from "@effect/vitest";
import { Style, When } from "@pleat/core";
import { Effect, Option, Schema } from "effect";

import { graphSkin } from "./graph.ts";
import { Meter } from "./meter.ts";
import { Port } from "./port.ts";
import { Selector } from "./selector.ts";
import * as skin from "./skin.ts";
import { SynthPanel } from "./synth-panel.ts";
import { Seek, Waveform } from "./waveform.ts";

// Under forced colours (Windows High Contrast and its like) the rack's parts give up their
// materials for the user's colours, as the cables do: CanvasText lines on Canvas, and
// Highlight for focus and for what is in hand. What the browser draws is checked in
// Chrome by the showcase's rack spec; these say the rules are there.

type Node = {
  readonly attrs?: Readonly<Record<string, string | undefined>> | undefined;
  readonly children?: ReadonlyArray<unknown> | undefined;
};
const isNode = (child: unknown): child is Node => typeof child === "object" && child !== null;
const kids = (node: Node | undefined) => (node?.children ?? []).filter(isNode);
const styleOf = (node: Node | undefined) => Style.fromClassName(node?.attrs?.["class"] ?? "").style;
const under = (
  style: Style.Style,
  property: Parameters<typeof Style.get>[1],
  when: When.Condition,
) => Option.getOrUndefined(Style.get(style, property, when));
const forced = (style: Style.Style, property: Parameters<typeof Style.get>[1]) =>
  under(style, property, skin.forced);

const Rack = Html.component({ name: "Rack", message: Schema.Never, model: Schema.Null }).make({
  init: () => null,
  update: ($) => $.set(null),
  view: (h) => h.div.children(SynthPanel(h, { title: "Filter", width: 8, colourway: "Cream" })),
});

it.effect("draws a panel as a plain face with an edge, its grain and sheen gone", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Rack, {});
    const panel = s.query(HtmlLocator.role("group", { name: "Filter" }));
    const face = styleOf(panel);
    expect(forced(face, "backgroundImage")).toBe("none");
    expect(forced(face, "backgroundColor")).toBe("Canvas");
    expect(forced(face, "color")).toBe("CanvasText");
    expect(forced(face, "border")).toBe("1px solid CanvasText");
    expect(forced(face, "boxShadow")).toBe("none");
    // The screws keep a ring: a border, as the browser drops shadows in forced colours.
    const first = panel?.children?.[0];
    expect(first?.attrs?.["data-screw"]).toBe("Cross");
    const screw = styleOf(first);
    expect(forced(screw, "border")).toBe("1px solid CanvasText");
  }),
);

it("draws a knob as an outlined disc with its pointer and lit arc in the text colour", () => {
  expect(forced(skin.skirt, "background")).toBe("Canvas");
  expect(forced(skin.skirt, "border")).toContain("solid CanvasText");
  expect(forced(skin.face, "background")).toBe("Canvas");
  expect(forced(skin.indicator, "background")).toBe("CanvasText");
  // The ring keeps its gradient, so it must not be adjusted, and is drawn in system colours.
  expect(forced(skin.ring, "forcedColorAdjust")).toBe("none");
  expect(forced(skin.ring, "background")).toContain("CanvasText");
  expect(forced(skin.ring, "background")).not.toMatch(/#|var\(--knob-(accent|track)/);
  // The parts that are only material go.
  for (const part of [skin.glow, skin.knurl, skin.lighting]) {
    expect(forced(part, "display")).toBe("none");
  }
  expect(under(skin.root, "outline", skin.forcedFocus)).toBe("2px solid Highlight");
});

it.effect("draws a port as a socket: a ring round a filled mouth, Highlight when held", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Port, {
      id: "filter",
      label: "Filter in",
      direction: "In",
      joined: ["Oscillator out"],
      held: { id: "filter", direction: "In" },
    });
    const button = s.query(HtmlLocator.role("button", { name: /^Filter in/ }));
    const root = styleOf(button);
    expect(under(root, "outline", skin.forcedFocus)).toBe("2px solid Highlight");
    // The socket's parts, then the plug seated in it and the lamp above it.
    const [socket, ...over] = button?.children ?? [];
    const [washer, nut, bushing, bore, plug, lamp] = [...(socket?.children ?? []), ...over].map(
      (child) => styleOf(child),
    );
    expect(forced(washer!, "border")).toContain("solid CanvasText");
    expect(forced(washer!, "background")).toBe("Canvas");
    expect(forced(nut!, "display")).toBe("none");
    expect(forced(bushing!, "border")).toContain("solid CanvasText");
    expect(forced(bore!, "background")).toBe("CanvasText");
    expect(under(bore!, "background", When.all(skin.forced, When.data("held")))).toBe("Highlight");
    expect(under(washer!, "borderColor", When.all(skin.forced, When.data("accepts")))).toBe(
      "Highlight",
    );
    expect(forced(plug!, "forcedColorAdjust")).toBe("none");
    expect(forced(plug!, "backgroundImage")).toMatch(
      /^radial-gradient\(circle, CanvasText .* Canvas/,
    );
    expect(forced(lamp!, "border")).toBe("1px solid CanvasText");
    expect(under(lamp!, "background", When.all(skin.forced, When.data("lit")))).toBe("CanvasText");
  }),
);

it.effect(
  "draws a selector as the knob is drawn, its chosen position marked not by colour alone",
  () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Selector, {
        label: "Filter mode",
        options: ["Low", "High", "Band"],
        value: "High",
      });
      const knob = s.query(HtmlLocator.role("slider", { name: "Filter mode" }));
      expect(under(styleOf(knob), "outline", skin.forcedFocus)).toBe("2px solid Highlight");
      const children = kids(knob);
      // A spoke for each position, each a tick and its printed word.
      const [tick, low] = kids(children[0]);
      const [, high] = kids(children[1]);
      expect(forced(styleOf(tick), "background")).toBe("CanvasText");
      expect(forced(styleOf(low), "color")).toBe("CanvasText");
      expect(forced(styleOf(high), "color")).toBe("Highlight");
      expect(forced(styleOf(high), "textDecoration")).toBe("underline");
      expect(forced(styleOf(low), "textDecoration")).toBeUndefined();
      const [skirt, knurl, lighting, face, pointer] = children.slice(3);
      expect(forced(styleOf(skirt), "border")).toContain("solid CanvasText");
      expect(forced(styleOf(skirt), "background")).toBe("Canvas");
      expect(forced(styleOf(knurl), "display")).toBe("none");
      expect(forced(styleOf(lighting), "display")).toBe("none");
      expect(forced(styleOf(face), "background")).toBe("Canvas");
      const [indicator] = kids(pointer);
      expect(forced(styleOf(indicator), "background")).toBe("CanvasText");
    }),
);

it("draws a module's screen on the page's own glass, its lines in the text colour", () => {
  expect(forced(graphSkin.screen, "background")).toBe("Canvas");
  expect(forced(graphSkin.screen, "border")).toBe("1px solid CanvasText");
  // SVG paint is not forced by the browser, so each part names its system colour.
  for (const part of [graphSkin.grid, graphSkin.mark, graphSkin.trace, graphSkin.echo]) {
    expect(forced(part, "stroke")).toBe("CanvasText");
  }
  expect(forced(graphSkin.legend, "fill")).toBe("CanvasText");
  expect(forced(graphSkin.area, "fill")).toBe("CanvasText");
  // The glow goes; what the sound did is told from what the knobs set by its dashes.
  expect(forced(graphSkin.trace, "filter")).toBe("none");
  expect(forced(graphSkin.echo, "strokeDasharray")).toBe("3 2");
  // Where the envelope is now is what is in hand.
  expect(forced(graphSkin.dot, "fill")).toBe("Highlight");
});

it.effect(
  "draws a waveform in the text colour, what has played in Highlight, its playhead seen",
  () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Waveform, {
        label: "Track position",
        valueText: "0:30 of 2:00",
        low: [-0.5, -0.2, -0.8],
        high: [0.5, 0.2, 0.8],
        progress: 0.25,
      });
      // It asks the page for presses as it mounts; that is not what is looked at here.
      s.expectMount(Seek());
      const bar = s.query(HtmlLocator.role("slider", { name: "Track position" }));
      const root = styleOf(bar);
      expect(forced(root, "background")).toBe("Canvas");
      expect(forced(root, "border")).toBe("1px solid CanvasText");
      expect(under(root, "outline", skin.forcedFocus)).toBe("2px solid Highlight");
      const parts = kids(bar);
      const [ahead, played] = parts.map(styleOf);
      const playhead = styleOf(parts.at(-1));
      // SVG paint is not forced by the browser, so the shape names its system colours.
      expect(forced(ahead!, "fill")).toBe("CanvasText");
      expect(forced(ahead!, "opacity")).toBe("1");
      expect(forced(played!, "fill")).toBe("Highlight");
      expect(forced(played!, "filter")).toBe("none");
      expect(forced(playhead, "background")).toBe("CanvasText");
      expect(forced(playhead, "outline")).toBe("1px solid Canvas");
    }),
);

const Levels = Html.component({ name: "Levels", message: Schema.Never, model: Schema.Null }).make({
  init: () => null,
  update: ($) => $.set(null),
  view: (h) =>
    h.div.children(
      Meter(h, { label: "Left", level: 0.5, peak: 0.9, segments: 12, orientation: "Vertical" }),
    ),
});

it.effect("draws a meter's lamps as outlines, filled when lit, the held peak in Highlight", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Levels, {});
    const meter = s.query(HtmlLocator.role("meter", { name: "Left" }));
    const ladder = styleOf(meter);
    expect(forced(ladder, "background")).toBe("Canvas");
    expect(forced(ladder, "border")).toBe("1px solid CanvasText");
    // Every zone draws alike: the browser would ground its colours in Canvas.
    const lamps = kids(meter);
    expect(lamps.some((lamp) => lamp.attrs?.["data-lit"] === "")).toBe(true);
    expect(lamps.some((lamp) => lamp.attrs?.["data-peak"] === "")).toBe(true);
    for (const lamp of lamps.map(styleOf)) {
      expect(forced(lamp, "background")).toBe("Canvas");
      expect(under(lamp, "background", When.all(skin.forced, When.data("lit")))).toBe("CanvasText");
      expect(under(lamp, "background", When.all(skin.forced, When.data("peak")))).toBe("Highlight");
    }
    // Of twelve lamps the top two are red and the three below them amber: both take a
    // thicker edge, and, lit, a ring of the ground inside it. Red is framed as well.
    const edges = lamps.map((lamp) => forced(styleOf(lamp), "border"));
    expect(edges).toEqual([
      ...Array.from({ length: 7 }, () => "1px solid CanvasText"),
      ...Array.from({ length: 5 }, () => "2px solid CanvasText"),
    ]);
    const litRing = When.all(skin.forced, When.data("lit"));
    const rings = lamps.map((lamp) => under(styleOf(lamp), "outline", litRing));
    expect(rings).toEqual([
      ...Array.from({ length: 7 }, () => undefined),
      ...Array.from({ length: 5 }, () => "1px solid Canvas"),
    ]);
    const frame = When.all(skin.forced, When.after);
    const frames = lamps.map((lamp) => under(styleOf(lamp), "border", frame));
    expect(frames).toEqual([
      ...Array.from({ length: 10 }, () => undefined),
      "1px solid CanvasText",
      "1px solid CanvasText",
    ]);
  }),
);
