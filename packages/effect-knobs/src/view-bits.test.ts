import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Style, When } from "@pleat/core";
import { Effect, Option, Schema } from "effect";

import { Cheek, cheekSides } from "./cheek.ts";
import { DropWell, dropStates } from "./drop-well.ts";
import { NoSignal } from "./no-signal.ts";
import { Normal, normalDirections } from "./normal.ts";
import { Plate } from "./plate.ts";
import { forced } from "./skin.ts";

// The bits the Rack view adds: a screen's nameplate and its no-signal card, the printed
// normalling line, the drop well, and the case's end cheeks.

type Node = { readonly attrs?: Readonly<Record<string, string | undefined>> | undefined };
const styleOf = (node: Node | undefined) => Style.fromClassName(node?.attrs?.["class"] ?? "").style;
const get = (style: Style.Style, property: Parameters<typeof Style.get>[1], when = When.always) =>
  Option.getOrUndefined(Style.get(style, property, when));

const View = Html.component({ name: "View", message: Schema.Never, model: Schema.Null }).make({
  init: () => null,
  update: ($) => $.set(null),
  view: (h) =>
    h.div.children(
      Plate(h, { text: "Main" }).key("plate"),
      NoSignal(h, { name: "Monitor 2" }).key("empty"),
      ...normalDirections.map((direction) => Normal(h, { direction }).key(direction)),
      ...dropStates.map((state) => DropWell(h, { state, label: "Load preset" }).key(state)),
      ...cheekSides.map((side) => Cheek(h, { side }).key(side)),
    ),
});

it.effect("is decoration, every one, but the no-signal card", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(View, {});
    const quiet = [
      s.query(Locator.attr("data-plate")),
      ...normalDirections.map((direction) => s.query(Locator.attr("data-normal", direction))),
      ...dropStates.map((state) => s.query(Locator.attr("data-drop-well", state))),
      ...cheekSides.map((side) => s.query(Locator.attr("data-cheek", side))),
    ];
    for (const part of quiet) {
      expect(part?.attrs?.["aria-hidden"]).toBe("true");
      expect(get(styleOf(part), "pointerEvents")).toBe("none");
    }
  }),
);

it.effect("says which screen has no picture, and shows it in words", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(View, {});
    s.expect(HtmlLocator.role("img", { name: "Monitor 2: no picture" })).toExist();
    s.expect(Locator.text("Monitor 2")).toExist();
    s.expect(Locator.text("No picture")).toExist();
    const card = styleOf(s.query(Locator.attr("data-no-signal")));
    expect(get(card, "background", forced)).toBe("Canvas");
    expect(get(card, "color", forced)).toBe("CanvasText");
  }),
);

it.effect("engraves a plate with its name, and draws it in system colours when forced", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(View, {});
    // The element holding the words is the plate itself.
    expect(s.query(Locator.text("Main"))?.attrs?.["data-plate"]).toBe("");
    const plate = styleOf(s.query(Locator.attr("data-plate")));
    expect(get(plate, "border", forced)).toBe("1px solid CanvasText");
    expect(get(plate, "color", forced)).toBe("CanvasText");
  }),
);

it.effect(
  "points a normalling line each way, its shaft and head in the text colour when forced",
  () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(View, {});
      const heads = normalDirections.map(
        (direction) =>
          get(styleOf(s.query(Locator.attr("data-normal", direction))), "clipPath", When.after) ??
          "",
      );
      // Four directions, four different arrowheads.
      expect(new Set(heads).size).toBe(4);
      const line = styleOf(s.query(Locator.attr("data-normal", "Right")));
      expect(get(line, "background", When.all(forced, When.before))).toBe("CanvasText");
      expect(get(line, "background", When.all(forced, When.after))).toBe("CanvasText");
    }),
);

it.effect("shows the drop well only while a file is dragged, lit and labelled over it", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(View, {});
    const style = (state: string) => styleOf(s.query(Locator.attr("data-drop-well", state)));
    expect(get(style("Hidden"), "display")).toBe("none");
    expect(get(style("Ready"), "display")).toBe("grid");
    // Its words show only over it, on a plate of their own; the dashes march only where
    // motion is welcome.
    const caption = (state: string) =>
      styleOf(
        s.query(
          Locator.inside(
            Locator.attr("data-drop-well", state),
            Locator.attr("data-part", "caption"),
          ),
        ),
      );
    expect(get(caption("Ready"), "visibility")).toBe("hidden");
    expect(get(caption("Over"), "visibility")).toBeUndefined();
    expect(get(caption("Over"), "background")).toContain("rgb(4 8 12");
    expect(get(style("Over"), "animation")).toBeUndefined();
    expect(get(style("Over"), "animation", When.motionSafe)).toContain("0.8s");
    expect(get(style("Over"), "background", forced)).toContain("Highlight");
    // Its words are on the ground, so in the text colour, not the highlight's.
    expect(get(caption("Over"), "color", forced)).toBe("CanvasText");
  }),
);

it.effect("closes each end of a case with a cheek, its lit edge outward", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(View, {});
    const [left, right] = cheekSides.map((side) =>
      styleOf(s.query(Locator.attr("data-cheek", side))),
    );
    expect(get(left!, "borderRadius")).toBe("5px 0 0 5px");
    expect(get(right!, "borderRadius")).toBe("0 5px 5px 0");
    expect(get(left!, "border", forced)).toBe("1px solid CanvasText");
  }),
);
