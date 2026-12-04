import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import * as fc from "fast-check";

import { beatLength, Light, Lighting, lightingAttribute, schemeNames } from "./light.ts";

type Node =
  | {
      readonly attrs?: Readonly<Record<string, string | undefined>> | undefined;
      readonly children?: ReadonlyArray<unknown> | undefined;
    }
  | undefined;
const inline = (node: Node) => node?.attrs?.["style"] ?? "";

it("keeps a beat to the tempo, between 40 and 180 BPM", () => {
  expect(beatLength(120)).toBe(0.5);
  expect(beatLength(128)).toBeCloseTo(0.46875);
  expect(beatLength(300)).toBeCloseTo(1 / 3);
  expect(beatLength(10)).toBe(1.5);
  expect(beatLength(Number.NaN)).toBe(0.5);
});

it("never flashes more than three times a second, whatever the tempo", () => {
  // Techno flashes once a beat, the fastest any scheme moves: WCAG 2.3.1 allows three a second.
  fc.assert(
    fc.property(fc.double({ noNaN: false }), (bpm) => {
      expect(1 / beatLength(bpm)).toBeLessThanOrEqual(3);
    }),
  );
});

it("offers the four presets and a colour of your own", () => {
  expect(schemeNames).toEqual(["Disco", "Trance", "Techno", "Rhythm", "Custom"]);
});

const Deck = Html.component({
  name: "Deck",
  props: Schema.Struct({ level: Schema.Number }),
  message: Schema.Never,
  model: Schema.Null,
}).make({
  init: () => null,
  update: {},
  view: (h) =>
    Lighting(h, { scheme: "Disco", tempo: 128 }).children(
      Light(h, { shape: "Frame", radius: "10px", level: h.props.level }).children(
        h.button.attr("type", "button").children("Cue 1"),
      ),
      Light(h, { shape: "Ring", scheme: "Rhythm" }).children(h.span.attr("data-platter", "")),
      Light(h, { shape: "Strip", orientation: "Vertical", thickness: "4px", colour: "#00ff88" }),
      Light(h, { shape: "Wash", scheme: "Custom", colour: "#ff00aa" }),
    ),
});

const scene = (level = 0.6) => HtmlScene.make(Deck, { level });

it.effect("wraps the control it lights, which keeps its name and role", () =>
  Effect.gen(function* () {
    const s = yield* scene();
    s.expect(HtmlLocator.role("button", { name: "Cue 1" })).toExist();
    expect(s.all(Locator.attr("data-platter"))).toHaveLength(1);
    expect(s.all(Locator.attr("data-light")).map((node) => node.attrs?.["data-light"])).toEqual([
      "Frame",
      "Ring",
      "Strip",
      "Wash",
    ]);
  }),
);

it.effect("is decoration: every layer of light is hidden from assistive technology", () =>
  Effect.gen(function* () {
    const s = yield* scene();
    for (const holder of s.all(Locator.attr("data-light"))) {
      expect(holder?.children?.[0]).toMatchObject({ attrs: { "aria-hidden": "true" } });
    }
  }),
);

it.effect("takes its scheme and tempo from the nearest Lighting, unless it names its own", () =>
  Effect.gen(function* () {
    const s = yield* scene();
    const [room] = s.all(Locator.attr(lightingAttribute));
    expect(room?.attrs?.[lightingAttribute]).toBe("Disco");
    // 128 BPM is a beat of 0.46875 s.
    expect(inline(room)).toContain("--light-beat:0.46875");
    const [frame, ring, strip, wash] = s.all(Locator.attr("data-light"));
    expect(frame?.attrs?.[lightingAttribute]).toBeUndefined();
    expect(ring?.attrs?.[lightingAttribute]).toBe("Rhythm");
    expect(wash?.attrs?.[lightingAttribute]).toBe("Custom");
    expect(inline(wash)).toContain("--light-colour:#ff00aa");
    expect(inline(strip)).toContain("--light-thickness:4px");
  }),
);

it.effect("dims with its level, held between dark and full", () =>
  Effect.gen(function* () {
    const half = yield* scene(0.6);
    expect(inline(half.all(Locator.attr("data-light"))[0])).toContain("--light-level:0.6");
    const over = yield* scene(4);
    expect(inline(over.all(Locator.attr("data-light"))[0])).toContain("--light-level:1");
    const under = yield* scene(-1);
    expect(inline(under.all(Locator.attr("data-light"))[0])).toContain("--light-level:0");
    // Unset, it is left to the stylesheet's full brightness.
    expect(inline(half.all(Locator.attr("data-light"))[1])).not.toContain("--light-level");
  }),
);
