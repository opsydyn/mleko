import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Style, When } from "@pleat/core";
import { Effect, Option, Schema } from "effect";
import fc from "fast-check";

import { Lamp, lampColours, lampCoolMs, lampKinds, lampWarmMs } from "./lamp.ts";
import { Led } from "./led.ts";
import { Meter } from "./meter.ts";
import { Pilot } from "./mods.ts";
import { forced } from "./skin.ts";

type Node = { readonly attrs?: Readonly<Record<string, string | undefined>> | undefined };
const styleOf = (node: Node | undefined) => Style.fromClassName(node?.attrs?.["class"] ?? "").style;
const get = (style: Style.Style, property: Parameters<typeof Style.get>[1], when = When.always) =>
  Option.getOrUndefined(Style.get(style, property, when));

const Board = Html.component({
  name: "Board",
  message: Schema.Never,
  props: Schema.Struct({ level: Schema.Number }),
  model: Schema.Null,
}).make({
  init: () => null,
  update: ($) => $.set(null),
  view: (h) =>
    h.div.children(
      ...lampKinds.map((kind) =>
        Lamp(h, { kind, colour: "Green", level: h.props.level }).key(kind),
      ),
      Lamp(h, { kind: "Round", colour: "Amber", level: h.props.level, label: "Signal" }).key(
        "named",
      ),
      Led(h, { on: true }).key("led"),
      Pilot(h, { on: true }).key("pilot"),
      Meter(h, { label: "Level", level: 0.5, segments: 8, orientation: "Vertical" }).key("meter"),
    ),
});

it.effect("is lit by any level above none, and dark at none or below", () =>
  Effect.gen(function* () {
    for (const [level, lit] of [
      [0, false],
      [-1, false],
      [Number.NaN, false],
      [0.0004, false],
      [0.2, true],
      [7, true],
    ] as const) {
      const s = yield* HtmlScene.make(Board, { level });
      for (const kind of lampKinds) {
        const lamp = s.all(Locator.attr("data-lamp", kind))[0];
        expect(lamp?.attrs?.["data-lit"] === "", `${kind} at ${level}`).toBe(lit);
      }
    }
  }),
);

it.effect("keeps the level it draws within 0 to 1, to three places, whatever it is given", () =>
  Effect.gen(function* () {
    for (const level of fc.sample(fc.double(), 60)) {
      const s = yield* HtmlScene.make(Board, { level });
      const style = s.all(Locator.attr("data-lamp", "Round"))[0]?.attrs?.["style"] ?? "";
      const drawn = Number(/--lamp-level:([^;]+)/.exec(style)?.[1]);
      expect(drawn, `${level}`).toBeGreaterThanOrEqual(0);
      expect(drawn, `${level}`).toBeLessThanOrEqual(1);
      expect(Number.isInteger(Math.round(drawn * 1e6) / 1e3), `${level}`).toBe(true);
    }
  }),
);

it.effect("is decoration unless it has a label, then says what it is and whether it is on", () =>
  Effect.gen(function* () {
    const dark = yield* HtmlScene.make(Board, { level: 0 });
    for (const kind of lampKinds) {
      const lamp = dark.all(Locator.attr("data-lamp", kind))[0];
      expect(lamp?.attrs?.["aria-hidden"]).toBe("true");
      expect(get(styleOf(lamp), "pointerEvents")).toBe("none");
    }
    expect(dark.query(HtmlLocator.role("img", { name: "Signal, off" }))).toBeDefined();
    const lit = yield* HtmlScene.make(Board, { level: 1 });
    expect(lit.query(HtmlLocator.role("img", { name: "Signal, on" }))).toBeDefined();
  }),
);

it.effect("is a ring in the text colour when colours are forced, filled in it when lit", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Board, { level: 1 });
    for (const kind of lampKinds) {
      const style = styleOf(s.all(Locator.attr("data-lamp", kind))[0]);
      expect(get(style, "background", forced)).toBe("Canvas");
      expect(get(style, "background", When.all(forced, When.data("lit")))).toBe("CanvasText");
      expect(get(style, "boxShadow", forced)).toBe("none");
      // A lit lamp's glow is a rule of its own, so it must be taken off with colours forced.
      expect(get(style, "boxShadow", When.all(forced, When.data("lit"))) ?? "none").toBe("none");
    }
  }),
);

it.effect("comes up quickly and goes out slowly, where motion is welcome", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Board, { level: 1 });
    const round = styleOf(s.all(Locator.attr("data-lamp", "Round"))[0]);
    const lit = When.all(When.motionSafe, When.data("lit"));
    // Going dark, the lens and its glow fade over the longer time; lighting, the shorter.
    expect(get(round, "transition", When.motionSafe)).toBe(
      `background-color ${lampCoolMs}ms ease-out, box-shadow ${lampCoolMs}ms ease-out`,
    );
    expect(get(round, "transition", lit)).toBe(
      `background-color ${lampWarmMs}ms linear, box-shadow ${lampWarmMs}ms linear`,
    );
    expect(lampWarmMs).toBeLessThan(lampCoolMs);
    // Short enough that a lamp flashed on each beat of a fast track is dark between them.
    expect(lampCoolMs).toBeLessThan(60_000 / 180 / 1.5);
    // With motion reduced it changes at once: nothing is declared outside that condition.
    expect(get(round, "transition")).toBeUndefined();
    // A meter's segments follow the meter's own fall, and take no time of their own.
    const segment = styleOf(s.all(Locator.attr("data-lamp", "Segment"))[0]);
    expect(get(segment, "transition")).toBeUndefined();
    expect(get(segment, "transition", When.motionSafe)).toBeUndefined();
  }),
);

it.effect("draws every lamp in the library: the indicator, the pilot and the meter", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Board, { level: 1 });
    expect(s.all(Locator.attr("data-lamp", "Round")).length).toBeGreaterThanOrEqual(3);
    expect(s.query(Locator.attr("data-mod-pilot"))?.attrs?.["data-lamp"]).toBe("Jewel");
    expect(s.all(Locator.attr("data-lamp", "Segment")).length).toBe(8 + 1);
  }),
);

it("comes in one green, one amber, one red and white, and nothing else", () => {
  expect(lampColours).toEqual(["Green", "Amber", "Red", "White"]);
});
