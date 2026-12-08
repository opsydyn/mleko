import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Style, When } from "@pleat/core";
import { Effect, Option, Schema } from "effect";
import fc from "fast-check";

import { Cabinet } from "./mods.ts";
import { Screw, screwKinds, screwTurns } from "./screw.ts";
import { forced } from "./skin.ts";

type Node = { readonly attrs?: Readonly<Record<string, string | undefined>> | undefined };
const styleOf = (node: Node | undefined) => Style.fromClassName(node?.attrs?.["class"] ?? "").style;
const get = (style: Style.Style, property: Parameters<typeof Style.get>[1], when = When.always) =>
  Option.getOrUndefined(Style.get(style, property, when));

const Fixings = Html.component({ name: "Fixings", message: Schema.Never, model: Schema.Null }).make(
  {
    init: () => null,
    update: ($) => $.set(null),
    view: (h) =>
      h.div.children(
        ...screwKinds.map((kind, i) => Screw(h, { kind, turn: i * 20 }).key(kind)),
        Cabinet(h, { label: "Amp", hardware: "Screws" }),
        Cabinet(h, { label: "Rack case", hardware: "Hex" }),
        Cabinet(h, { label: "Road", hardware: "Corners" }),
      ),
  },
);

it("turns a set of screws the same way every time, each its own way, within a quarter turn", () => {
  fc.assert(
    fc.property(fc.string(), fc.integer({ min: 0, max: 4 }), (seed, count) => {
      const turns = screwTurns(seed, count);
      expect(turns).toEqual(screwTurns(seed, count));
      expect(turns).toHaveLength(count);
      expect(new Set(turns).size).toBe(count);
      for (const turn of turns) {
        expect(Number.isInteger(turn) && turn >= 0 && turn < 90).toBe(true);
      }
    }),
  );
  // A set is never more than four, and a count below none is none.
  expect(screwTurns("Filter", 9)).toHaveLength(4);
  expect(screwTurns("Filter", -1)).toEqual([]);
  // Different seeds, different screws: a module is not screwed in like its neighbour.
  expect(screwTurns("Filter", 4)).not.toEqual(screwTurns("Oscillator", 4));
});

it.effect("is decoration: hidden, untouchable, and marked with its head", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Fixings, {});
    for (const kind of screwKinds) {
      const screw = s.all(Locator.attr("data-screw", kind))[0];
      expect(screw?.attrs?.["aria-hidden"]).toBe("true");
      expect(get(styleOf(screw), "pointerEvents")).toBe("none");
      // Only the recess turns, so the light on the head stays where it is.
      expect(screw?.attrs?.["style"] ?? "").toContain("--screw-turn");
    }
  }),
);

it.effect("draws each head in the text colour when colours are forced", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Fixings, {});
    for (const kind of screwKinds) {
      const style = styleOf(s.all(Locator.attr("data-screw", kind))[0]);
      expect(get(style, "border", forced)).toBe("1px solid CanvasText");
      expect(get(style, "forcedColorAdjust", forced)).toBe("none");
      expect(get(style, "background", When.all(forced, When.after)) ?? "").toContain("CanvasText");
    }
  }),
);

it.effect(
  "screws a cabinet at its corners, each turned its own way, when its hardware is screws",
  () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Fixings, {});
      const inside = (name: string, kind: string) =>
        s.all(
          Locator.inside(HtmlLocator.role("group", { name }), Locator.attr("data-screw", kind)),
        );
      const slots = inside("Amp", "Slot");
      expect(slots).toHaveLength(4);
      expect(inside("Rack case", "Hex")).toHaveLength(4);
      // Corners are protectors, not screws.
      expect(
        s.all(
          Locator.inside(
            HtmlLocator.role("group", { name: "Road" }),
            Locator.attr("data-screw", "Slot"),
          ),
        ),
      ).toHaveLength(0);
      const turns = slots.map((screw) => screw.attrs?.["style"]);
      expect(new Set(turns).size).toBe(4);
    }),
);
