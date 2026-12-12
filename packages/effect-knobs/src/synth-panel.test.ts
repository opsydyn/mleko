import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Style } from "@pleat/core";
import { Effect, Option, Schema } from "effect";

import { Legend } from "./surface.ts";
import { panelUnits, screwsFor, SynthPanel, titleSize } from "./synth-panel.ts";

const styleOf = (
  node: { readonly attrs?: Readonly<Record<string, string | undefined>> | undefined } | undefined,
) => Style.fromClassName(node?.attrs?.["class"] ?? "").style;
const declared = (style: Style.Style, property: Parameters<typeof Style.get>[1]) =>
  Option.getOrUndefined(Style.get(style, property));

const Rack = Html.component({ name: "Rack", message: Schema.Never, model: Schema.Null }).make({
  init: () => null,
  update: ($) => $.set(null),
  view: (h) =>
    h.div.children(
      SynthPanel(h, {
        title: "Filter",
        subtitle: "24 dB ladder",
        width: 8,
        colourway: "Cream",
        grip: h.button.attr("aria-label", "Move Filter").children("Move"),
      }).children(Legend(h, "Cutoff")),
      SynthPanel(h, { title: "Sequencer", width: 20 }),
      SynthPanel(h, { title: "Mult", width: 2, screws: false }),
    ),
});

const group = (name: string) => HtmlLocator.role("group", { name });
const screws = (name: string) => Locator.inside(group(name), Locator.attr("data-screw", "Cross"));

it.effect("is a named faceplate, in the finish and colourway it is given", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Rack, {});
    s.expect(HtmlLocator.role("group", { name: "Filter" })).toHaveAttributes({
      "data-surface-colourway": "Cream",
      "data-surface-finish": "Brushed",
      "data-units": "8",
    });
    // The caller's controls go on it, after its title strip.
    s.expect(Locator.text("Cutoff")).toExist();
    s.expect(Locator.text("24 dB ladder")).toExist();
    // The face is named for its title, so the printed title is not spoken a second time.
    expect(
      s.query(Locator.inside(group("Filter"), Locator.text("Filter")))?.attrs?.["aria-hidden"],
    ).toBe("true");
  }),
);

it.effect("is as wide as its units, and as tall as the 3U format, whatever size it is", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Rack, {});
    // 8 units of 5.08 mm across 128.5 mm tall.
    const style = (name: string) => styleOf(s.query(group(name)));
    expect(declared(style("Filter"), "aspectRatio")).toBe("40.64 / 128.5");
    expect(declared(style("Sequencer"), "aspectRatio")).toBe("101.6 / 128.5");
    expect(declared(style("Filter"), "width")).toContain("8 *");
  }),
);

it.effect("carries the grip in its title strip, the only place a module is picked up", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Rack, {});
    const strip = Locator.inside(group("Filter"), Locator.attr("data-rack-grip", ""));
    s.expect(strip).toHaveCount(1);
    s.expect(
      Locator.inside(strip, HtmlLocator.role("button", { name: "Move Filter" })),
    ).toHaveCount(1);
    // The control below the strip is not in it.
    s.expect(Locator.inside(strip, Locator.text("Cutoff"))).toHaveCount(0);
    // Every panel has a strip to pick it up by, with a grip or without.
    s.expect(Locator.attr("data-rack-grip", "")).toHaveCount(3);
  }),
);

it.effect("is screwed to the rails: two screws on a narrow panel, four on a wide one", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Rack, {});
    s.expect(screws("Filter")).toHaveCount(2);
    s.expect(screws("Sequencer")).toHaveCount(4);
    s.expect(screws("Mult")).toHaveCount(0);
    // A screw is a picture of hardware, not something to read out.
    for (const screw of s.all(screws("Sequencer")))
      expect(screw.attrs?.["aria-hidden"]).toBe("true");
  }),
);

it("turns each screw to its own angle, the same every time it is drawn", () => {
  const filter = screwsFor("Filter", 8);
  expect(screwsFor("Filter", 8)).toEqual(filter);
  const turns = screwsFor("Sequencer", 20).map((screw) => screw.turn);
  // Driven home by hand, no two slots line up.
  expect(new Set(turns).size).toBe(4);
  for (const turn of turns) {
    expect(turn).toBeGreaterThanOrEqual(0);
    expect(turn).toBeLessThan(90);
  }
  // Another module's screws sit differently.
  expect(screwsFor("Oscillator", 8).map((s) => s.turn)).not.toEqual(filter.map((s) => s.turn));
});

it("sits the screws in the rails, at the top and bottom, the left side first", () => {
  const [top, bottom] = screwsFor("Filter", 8);
  expect(top!.edge).toBe("Top");
  expect(bottom!.edge).toBe("Bottom");
  expect(top!.side).toBe("Left");
  expect(screwsFor("Sequencer", 20).map((s) => s.side)).toEqual(["Left", "Left", "Right", "Right"]);
  // Ten units is the narrowest panel with room for four.
  expect(screwsFor("Mixer", 9)).toHaveLength(2);
  expect(screwsFor("Mixer", 10)).toHaveLength(4);
});

it.prop(
  "is a whole number of units, at least one, whatever it is asked to be",
  { width: Schema.Number },
  ({ width }) => {
    const units = panelUnits(width);
    expect(Number.isInteger(units)).toBe(true);
    expect(units).toBeGreaterThanOrEqual(1);
    expect(units).toBeLessThanOrEqual(168);
  },
);

it("rounds a width to the nearest unit", () => {
  expect(panelUnits(7.6)).toBe(8);
  expect(panelUnits(0)).toBe(1);
  expect(panelUnits(Number.NaN)).toBe(1);
  expect(panelUnits(1000)).toBe(168);
});

it("prints a title smaller on a panel too narrow for it, rather than cutting it off", () => {
  // A title with room prints at its full 4.2 mm.
  expect(titleSize("Filter", 12)).toBe(4.2);
  expect(titleSize("VCA", 8)).toBe(4.2);
  // On two units, "Mult" is shrunk until it fits across the panel.
  const narrow = titleSize("Mult", 2);
  expect(narrow).toBeLessThan(4.2);
  // A capital of the engraved face is at most 0.92 of its size across; the panel keeps
  // 2 mm clear at each side.
  expect(narrow * 4 * 0.92).toBeLessThanOrEqual(2 * 5.08 - 4 + 1e-9);
  // A longer title on the same panel prints smaller still.
  expect(titleSize("Sample and hold", 2)).toBeLessThan(narrow);
});

it.prop(
  "never prints a title wider than its panel's room, nor larger than 4.2 mm",
  {
    title: Schema.String.check(Schema.isMinLength(1)),
    width: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 168 })),
  },
  ({ title, width }) => {
    const size = titleSize(title, width);
    expect(size).toBeGreaterThan(0);
    expect(size).toBeLessThanOrEqual(4.2);
    expect(size * Array.from(title).length * 0.92).toBeLessThanOrEqual(width * 5.08 - 4 + 1e-9);
  },
);
