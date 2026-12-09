import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Style } from "@pleat/core";
import { Effect, Option, Schema } from "effect";

import { Lcd } from "./lcd.ts";
import { Meter } from "./meter.ts";
import { Inset, recess } from "./bezel.ts";
import { faces, Legend, Panel, Section } from "./surface.ts";

const styleOf = (
  node: { readonly attrs?: Readonly<Record<string, string | undefined>> | undefined } | undefined,
) => Style.fromClassName(node?.attrs?.["class"] ?? "").style;
const declared = (style: Style.Style, property: Parameters<typeof Style.get>[1]) =>
  Option.getOrUndefined(Style.get(style, property));

const Rack = Html.component({ name: "Rack", message: Schema.Never, model: Schema.Null }).make({
  init: () => null,
  update: {},
  view: (h) =>
    Panel(h, { label: "Deck A", finish: "Brushed", colourway: "Teal" }).children(
      Section(h, { title: "Mixer", depth: "Raised" }).children(Legend(h, "Gain")),
      Section(h, { title: "Output", depth: "Sunk" }).children(
        Inset(h, { glazed: true }).children(
          Lcd(h, { label: "Tempo", readouts: [{ caption: "BPM", value: "128.0" }] }),
        ),
        Inset(h, {}).children(
          Meter(h, { label: "Left", level: 0.5, segments: 8, orientation: "Vertical" }),
        ),
      ),
      Section(h, { depth: "Flush" }).children(Legend(h, "Aux")),
    ),
});

it.effect("names a panel and its sections, and says what finish and colourway it wears", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Rack, {});
    s.expect(HtmlLocator.role("group", { name: "Deck A" })).toHaveAttributes({
      "data-surface-finish": "Brushed",
      "data-surface-colourway": "Teal",
    });
    s.expect(HtmlLocator.role("group", { name: "Mixer" })).toExist();
    s.expect(HtmlLocator.role("group", { name: "Output" })).toExist();
    // A section's title is printed on the panel as well as spoken.
    s.expect(Locator.text("Mixer")).toExist();
    s.expect(Locator.text("Gain")).toExist();
  }),
);

it.effect("draws raised, flush and sunk sections differently, under one light", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Rack, {});
    const shadow = (name: string) =>
      declared(styleOf(s.query(HtmlLocator.role("group", { name }))), "boxShadow");
    const raised = shadow("Mixer");
    const sunk = shadow("Output");
    expect(raised).toBeDefined();
    expect(sunk).toBeDefined();
    expect(raised).not.toBe(sunk);
    // Sunk is shadowed from inside its top edge; raised casts its shadow outward.
    expect(sunk?.startsWith("inset")).toBe(true);
    expect(raised?.includes("inset 0 1px 0")).toBe(true);
  }),
);

it.effect("sets a display in the same recess an inset is, so they are one material", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Rack, {});
    const well = declared(recess, "boxShadow");
    expect(well).toBeDefined();
    // The LCD pane and the meter ladder no longer paint a recess of their own.
    expect(
      declared(styleOf(s.query(HtmlLocator.role("group", { name: "Tempo" }))), "boxShadow"),
    ).toBe(well);
    expect(
      declared(styleOf(s.query(HtmlLocator.role("meter", { name: "Left" }))), "boxShadow"),
    ).toBe(well);
    expect(s.all(Locator.attr("data-surface-inset"))).toHaveLength(2);
    expect(s.all(Locator.attr("data-surface-glazed"))).toHaveLength(1);
  }),
);

// Printed legends: one face, three sizes, and a floor no size goes under.
const Printed = Html.component({ name: "Printed", message: Schema.Never, model: Schema.Null }).make(
  {
    init: () => null,
    update: {},
    view: (h) =>
      h.div.children(
        Legend(h, "Plain"),
        Legend(h, "Small", { size: "Small" }),
        Legend(h, "Large", { size: "Large", tone: "Ink" }),
        Legend(h, "Lit", { tone: "Accent" }),
      ),
  },
);

it.effect("prints a legend in the engraving face at one of three sizes, none under 9px", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Printed, {});
    const style = (text: string) => styleOf(s.all(Locator.text(text))[0]);
    const size = (text: string) => declared(style(text), "fontSize");
    // A size is so many units, and a unit is a pixel unless the surface sets its own:
    // that is how a desk that scales with its window scales its legends with it.
    expect(size("Plain")).toBe(
      "max(var(--surface-legend-floor, 9px), calc(10 * var(--surface-legend-unit, 1px)))",
    );
    expect(size("Small")).toBe(
      "max(var(--surface-legend-floor, 9px), calc(9 * var(--surface-legend-unit, 1px)))",
    );
    expect(size("Large")).toBe(
      "max(var(--surface-legend-floor, 9px), calc(12 * var(--surface-legend-unit, 1px)))",
    );
    for (const text of ["Plain", "Small", "Large", "Lit"]) {
      expect(declared(style(text), "fontFamily")).toBe(faces.engraved);
      expect(declared(style(text), "textTransform")).toBe("uppercase");
    }
    // The quiet ink unless told otherwise; the panel's ink, or its accent, when asked.
    const colour = (text: string) => declared(style(text), "color");
    expect(colour("Plain")).toBe(colour("Small"));
    expect(colour("Large")).not.toBe(colour("Plain"));
    expect(colour("Lit")).not.toBe(colour("Plain"));
    expect(colour("Lit")).not.toBe(colour("Large"));
  }),
);

it("names two faces: one for what is printed on a panel, one for what a display shows", () => {
  expect(faces.engraved).toContain("sans-serif");
  expect(faces.display).toContain("monospace");
});
