import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Style, When } from "@pleat/core";
import { Effect, Option, Schema } from "effect";

import { Bay } from "./bay.ts";
import { Blank } from "./blank.ts";
import { Grip } from "./grip.ts";
import { Rack } from "./rack.ts";
import { Rail, railEdges } from "./rail.ts";
import { forced } from "./skin.ts";

// The rack's small parts: its rails, the blanks in its gaps, and the grip on each module's
// move key. Each is decoration, and the rack is built from them.

type Node = { readonly attrs?: Readonly<Record<string, string | undefined>> | undefined };
const styleOf = (node: Node | undefined) => Style.fromClassName(node?.attrs?.["class"] ?? "").style;
const get = (style: Style.Style, property: Parameters<typeof Style.get>[1], when = When.always) =>
  Option.getOrUndefined(Style.get(style, property, when));

const Parts = Html.component({ name: "Parts", message: Schema.Never, model: Schema.Null }).make({
  init: () => null,
  update: ($) => $.set(null),
  view: (h) =>
    h.div.children(
      ...railEdges.map((edge) => Rail(h, { edge }).key(edge)),
      Blank(h, { width: 4 }).key("blank"),
      Grip(h).key("grip"),
    ),
});

const Bays = Html.component({ name: "Bays", message: Schema.Never, model: Schema.Null }).make({
  init: () => null,
  update: ($) => $.set(null),
  view: (h) =>
    h.div.children(Bay(h, { label: "Main screen", contents: [h.canvas.key("glass")] }).key("main")),
});

const Case = Html.component({ name: "Case", message: Schema.Never, model: Schema.Null }).make({
  init: () => null,
  update: ($) => $.set(null),
  view: (h) =>
    Rack(
      h,
      {
        rows: [[{ id: "osc", label: "Oscillator", width: 8 }]],
        room: 12,
        onMoved: () => {
          throw new Error("unused");
        },
      },
      (module, grip) => h.div.key(module.id).children(grip),
    ),
});

it.effect("draws rails, a blank and a grip as decoration: hidden and untouchable", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Parts, {});
    const parts = [
      ...railEdges.map((edge) => s.query(Locator.attr("data-rail", edge))),
      s.query(Locator.attr("data-grip")),
    ];
    for (const part of parts) {
      expect(part?.attrs?.["aria-hidden"]).toBe("true");
      expect(get(styleOf(part), "pointerEvents")).toBe("none");
    }
    expect(s.query(Locator.attr("data-blank"))?.attrs?.["aria-hidden"]).toBe("true");
    // A blank is a panel, screwed in, with nothing on it to read.
    expect(
      s.all(Locator.inside(Locator.attr("data-blank"), Locator.attr("data-screw"))),
    ).toHaveLength(2);
  }),
);

it.effect("keeps the grip's dots in the text colour when colours are forced", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Parts, {});
    const grip = styleOf(s.query(Locator.attr("data-grip")));
    expect(get(grip, "forcedColorAdjust", forced)).toBe("none");
    expect(get(grip, "background", forced)).toContain("CanvasText");
  }),
);

it.effect("lines each rail's outer edge in the text colour when colours are forced", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Parts, {});
    const style = (edge: string) => styleOf(s.all(Locator.attr("data-rail", edge))[0]);
    // The browser drops the metal's gradient, so a line is what is left of the rail.
    expect(get(style("Top"), "borderTop", forced)).toBe("1px solid CanvasText");
    expect(get(style("Bottom"), "borderBottom", forced)).toBe("1px solid CanvasText");
    // Inside the rail's own height, so the rack is the same size either way.
    expect(get(style("Top"), "boxSizing")).toBe("border-box");
    expect(get(style("Top"), "borderTop")).toBeUndefined();
  }),
);

it.effect("builds each row from a rail above, its panels, a blank, and a rail below", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Case, {});
    const row = Locator.attr("data-rack-row", "0");
    s.expect(Locator.inside(row, Locator.attr("data-rail", "Top"))).toHaveCount(1);
    s.expect(Locator.inside(row, Locator.attr("data-rail", "Bottom"))).toHaveCount(1);
    const blank = s.query(Locator.inside(row, Locator.attr("data-rack-blank")));
    expect(blank?.attrs?.["data-blank"]).toBe("");
    // The move key carries the grip, and is named by what it moves; the grip says nothing.
    const key = s.query(HtmlLocator.role("button", { name: "Move Oscillator" }));
    expect(key?.children?.[0]?.attrs?.["data-grip"]).toBe("");
    expect(key?.children?.[0]?.attrs?.["aria-hidden"]).toBe("true");
  }),
);

it.effect(
  "holds its contents on a plate screwed in between two rails, as a row holds a module",
  () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Bays, {});
      const bay = s.query(Locator.attr("data-bay"));
      // A rail above, the plate, a rail below, in that order, each the share of the bay's
      // height that a row gives it: 2.425 mm, 128.5 mm and 2.425 mm of 133.35 mm.
      expect(
        bay?.children?.map(
          (child) => child.attrs?.["data-rail"] ?? child.attrs?.["data-bay-plate"],
        ),
      ).toEqual(["Top", "", "Bottom"]);
      expect(get(styleOf(bay), "gridTemplateRows")).toBe("2.425fr 128.5fr 2.425fr");
      s.expect(HtmlLocator.role("group", { name: "Main screen" })).toHaveCount(1);
      const plate = Locator.attr("data-bay-plate");
      s.expect(Locator.inside(plate, Locator.tag("canvas"))).toHaveCount(1);
      s.expect(Locator.inside(plate, Locator.attr("data-screw"))).toHaveCount(4);
      // The plate holds no size of its own, so a screen fixed to the window inside it can
      // still fill the window.
      expect(get(styleOf(s.query(plate)), "containerType")).toBeUndefined();
      expect(get(styleOf(s.query(plate)), "boxShadow", forced)).toBe("none");
    }),
);
