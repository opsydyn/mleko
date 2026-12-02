import { Html } from "@effect/ui/html";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Style } from "@pleat/core";
import { Effect, Option, Schema } from "effect";

import {
  Badge,
  Cabinet,
  coverings,
  excursion,
  Grille,
  grilles,
  hardwares,
  kitNames,
  kits,
  letterings,
  trims,
} from "./mods.ts";
import { Panel } from "./surface.ts";

type Node =
  | { readonly attrs?: Readonly<Record<string, string | undefined>> | undefined }
  | undefined;
const styleOf = (node: Node) => Style.fromClassName(node?.attrs?.["class"] ?? "").style;
const declared = (style: Style.Style, property: Parameters<typeof Style.get>[1]) =>
  Option.getOrUndefined(Style.get(style, property));
const inline = (node: Node) => node?.attrs?.["style"] ?? "";

const Amp = Html.component({
  name: "Amp",
  props: Schema.Struct({ drive: Schema.Number }),
  message: Schema.Never,
  model: Schema.Null,
}).make({
  init: () => null,
  update: {},
  view: (h) =>
    h.div.children(
      Cabinet(h, { label: "Player", kit: "Stack" }).children(
        Grille(h, { kit: "Stack", drive: h.props.drive }).children(
          Badge(h, { text: "Widmo", kit: "Stack" }),
        ),
        Panel(h, { label: "Transport" }),
      ),
      // One piece swapped: the rest of the kit holds.
      Cabinet(h, { label: "Road", kit: "FlightCase", trim: "Piping" }).children(
        Grille(h, { kit: "FlightCase" }),
        Grille(h, { pattern: "Mesh" }),
        Badge(h, { text: "Fragile", lettering: "Stencil" }),
      ),
      Cabinet(h, { label: "Bare" }),
    ),
});

it("gives every kit one piece for every slot, from the pieces that exist", () => {
  expect(new Set(kitNames).size).toBe(kitNames.length);
  expect(Object.keys(kits).sort()).toEqual([...kitNames].sort());
  for (const name of kitNames) {
    const kit = kits[name];
    expect(coverings, name).toContain(kit.covering);
    expect(grilles, name).toContain(kit.grille);
    expect(trims, name).toContain(kit.trim);
    expect(letterings, name).toContain(kit.lettering);
    expect(hardwares, name).toContain(kit.hardware);
  }
  // No two kits are the same set of pieces.
  const sets = kitNames.map((name) => {
    const { covering, grille, trim, lettering, hardware } = kits[name];
    return [covering, grille, trim, lettering, hardware].join(" ");
  });
  expect(new Set(sets).size).toBe(kitNames.length);
});

it.effect("names a cabinet and says which pieces it wears", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Amp, { drive: 0 });
    s.expect(HtmlLocator.role("group", { name: "Player" })).toHaveAttributes({
      "data-mod-covering": kits.Stack.covering,
      "data-mod-trim": kits.Stack.trim,
      "data-mod-hardware": kits.Stack.hardware,
    });
    // A piece named outright wins over the kit's, and only for its own slot.
    s.expect(HtmlLocator.role("group", { name: "Road" })).toHaveAttributes({
      "data-mod-covering": kits.FlightCase.covering,
      "data-mod-trim": "Piping",
      "data-mod-hardware": kits.FlightCase.hardware,
    });
    // With no kit named, a cabinet is the first kit.
    s.expect(HtmlLocator.role("group", { name: "Bare" })).toHaveAttributes({
      "data-mod-covering": kits[kitNames[0]].covering,
    });
    // The panel inside is still found: a cabinet does not hide what it holds.
    s.expect(HtmlLocator.role("group", { name: "Transport" })).toExist();
  }),
);

it.effect("keeps grilles and badges out of the way of assistive technology and the pointer", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Amp, { drive: 0 });
    const pieces = [
      ...s.all(Locator.attr("data-mod-grille")),
      ...s.all(Locator.attr("data-mod-badge")),
    ];
    expect(pieces).toHaveLength(5);
    for (const piece of pieces) {
      expect(piece.attrs?.["aria-hidden"]).toBe("true");
      expect(declared(styleOf(piece), "pointerEvents")).toBe("none");
    }
    // A badge's words are decoration: nothing is announced for them.
    expect(s.all(HtmlLocator.role("img"))).toHaveLength(0);
    s.expect(Locator.text("Widmo")).toExist();
  }),
);

it.effect("draws each grille and each lettering differently", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Amp, { drive: 0 });
    const [stack, road, mesh] = s.all(Locator.attr("data-mod-grille"));
    expect(stack?.attrs?.["data-mod-grille"]).toBe(kits.Stack.grille);
    expect(road?.attrs?.["data-mod-grille"]).toBe(kits.FlightCase.grille);
    expect(mesh?.attrs?.["data-mod-grille"]).toBe("Mesh");
    const images = [stack, road, mesh].map((node) => declared(styleOf(node), "backgroundImage"));
    expect(new Set(images).size).toBe(3);
    for (const image of images) {
      // A style value may not hold an angle bracket, so generated markup is encoded.
      expect(image).toBeDefined();
      expect(image).not.toMatch(/[<>]/);
    }
    const [plate, stencil] = s.all(Locator.attr("data-mod-badge"));
    expect(plate?.attrs?.["data-mod-badge"]).toBe(kits.Stack.lettering);
    expect(stencil?.attrs?.["data-mod-badge"]).toBe("Stencil");
    expect(declared(styleOf(plate), "fontFamily")).not.toBe(
      declared(styleOf(stencil), "fontFamily"),
    );
  }),
);

const Swatches = Html.component({
  name: "Swatches",
  message: Schema.Never,
  model: Schema.Null,
}).make({
  init: () => null,
  update: {},
  view: (h) =>
    h.div.children(
      coverings.map((covering) => Cabinet(h, { label: covering, covering }).key(covering)),
      grilles.map((pattern) => Grille(h, { pattern }).key(pattern)),
    ),
});

it.effect("draws every covering and every grille as its own picture", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Swatches, {});
    const cabinets = coverings.map((covering) =>
      declared(styleOf(s.query(HtmlLocator.role("group", { name: covering }))), "backgroundImage"),
    );
    expect(new Set(cabinets).size).toBe(coverings.length);
    const cloths = s
      .all(Locator.attr("data-mod-grille"))
      .map((node) => declared(styleOf(node), "backgroundImage"));
    expect(new Set(cloths).size).toBe(grilles.length);
    for (const image of [...cabinets, ...cloths]) expect(image).not.toMatch(/[<>]/);
  }),
);

it("moves the cloth with the music, and never further than it can go", () => {
  expect(excursion(0)).toBe(0);
  expect(excursion(0.5)).toBe(0.5);
  expect(excursion(1)).toBe(1);
  expect(excursion(3)).toBe(1);
  expect(excursion(-2)).toBe(0);
  // A level that is not a number is silence.
  expect(excursion(Number.NaN)).toBe(0);
  expect(excursion(Number.POSITIVE_INFINITY)).toBe(0);
});

it.prop(
  "holds the cloth's travel between rest and full for any number",
  { drive: Schema.Number },
  ({ drive }) => {
    const travel = excursion(drive);
    expect(travel).toBeGreaterThanOrEqual(0);
    expect(travel).toBeLessThanOrEqual(1);
  },
);

it.effect("tells a driven grille how far to move, and leaves an undriven one at rest", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Amp, { drive: 0.25 });
    const [driven, still] = s.all(Locator.attr("data-mod-grille"));
    expect(inline(driven)).toContain("--mod-drive:0.25");
    expect(inline(still)).not.toContain("--mod-drive");
    expect(driven?.attrs?.["data-mod-driven"]).toBe("");
    expect(still?.attrs?.["data-mod-driven"]).toBeUndefined();
  }),
);
