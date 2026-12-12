import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Style } from "@pleat/core";
import { Effect, Option, Schema } from "effect";

import {
  Badge,
  beatLit,
  Cabinet,
  coverings,
  excursion,
  Feet,
  feetKinds,
  Grille,
  grilles,
  Handle,
  handles,
  hardwares,
  kitNames,
  kits,
  letterings,
  Pilot,
  trims,
  Valve,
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
          Badge(h, { text: "Mleko", kit: "Stack" }),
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
    expect(handles, name).toContain(kit.handle);
    expect(feetKinds, name).toContain(kit.feet);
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
    s.expect(Locator.text("Mleko")).toExist();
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

const Dressed = Html.component({
  name: "Dressed",
  props: Schema.Struct({ glow: Schema.Number, beat: Schema.Boolean }),
  message: Schema.Never,
  model: Schema.Null,
}).make({
  init: () => null,
  update: {},
  view: (h) =>
    h.div.children(
      Cabinet(h, { label: "Amp", kit: "Stack" }).children(
        Handle(h, { kit: "Stack" }),
        Feet(h, { kit: "Stack" }),
        Valve(h, { glow: h.props.glow }),
        Valve(h, { glow: h.props.glow, count: 3 }),
        Pilot(h, { on: h.props.beat }),
        Pilot(h, { on: h.props.beat, color: "#39e06a" }),
      ),
      // A kit with neither still takes the pieces, and shows nothing for them.
      Cabinet(h, { label: "Box", kit: "RhythmBox" }).children(
        Handle(h, { kit: "RhythmBox" }),
        Handle(h, { kind: "Bar" }),
        Feet(h, { kit: "HiFi" }),
      ),
    ),
});

it.effect("hangs a handle and feet outside the cabinet, as decoration", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Dressed, { glow: 0, beat: false });
    const [strap, none, bar] = s.all(Locator.attr("data-mod-handle"));
    expect(strap?.attrs?.["data-mod-handle"]).toBe(kits.Stack.handle);
    expect(none?.attrs?.["data-mod-handle"]).toBe("None");
    expect(bar?.attrs?.["data-mod-handle"]).toBe("Bar");
    const [rubber, glide] = s.all(Locator.attr("data-mod-feet"));
    expect(rubber?.attrs?.["data-mod-feet"]).toBe(kits.Stack.feet);
    expect(glide?.attrs?.["data-mod-feet"]).toBe(kits.HiFi.feet);
    for (const piece of [strap, none, bar, rubber, glide]) {
      expect(piece?.attrs?.["aria-hidden"]).toBe("true");
      expect(declared(styleOf(piece), "pointerEvents")).toBe("none");
      expect(declared(styleOf(piece), "position")).toBe("absolute");
    }
    // The handle stands on the top edge and the feet under the bottom one.
    expect(declared(styleOf(strap), "bottom")).toBe("100%");
    expect(declared(styleOf(rubber), "top")).toBe("100%");
    // A kit without a handle draws none.
    expect(declared(styleOf(none), "display")).toBe("none");
    expect(declared(styleOf(strap), "display")).not.toBe("none");
  }),
);

it.effect("lights the valves by the level, with as many valves as asked for", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Dressed, { glow: 0.5, beat: false });
    const [pair, three] = s.all(Locator.attr("data-mod-valve"));
    expect(pair?.attrs?.["aria-hidden"]).toBe("true");
    expect(declared(styleOf(pair), "pointerEvents")).toBe("none");
    expect(inline(pair)).toContain("--mod-glow:0.5");
    expect(pair?.attrs?.["data-mod-valve"]).toBe("2");
    expect(three?.attrs?.["data-mod-valve"]).toBe("3");
    expect(s.all(Locator.attr("data-mod-tube"))).toHaveLength(5);
    // A level past full is full, as it is for the grille.
    const full = yield* HtmlScene.make(Dressed, { glow: 7, beat: false });
    expect(inline(full.all(Locator.attr("data-mod-valve"))[0])).toContain("--mod-glow:1");
  }),
);

it.effect("lights the pilot lamp when told to, in the colour asked for", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Dressed, { glow: 0, beat: false });
    const lamps = () => s.all(Locator.attr("data-mod-pilot"));
    expect(lamps()).toHaveLength(2);
    for (const lamp of lamps()) {
      expect(lamp.attrs?.["aria-hidden"]).toBe("true");
      expect(lamp.attrs?.["data-lit"]).toBeUndefined();
    }
    // Unasked, the jewel takes the pilot colour a style sheet sets, and sets none itself.
    expect(inline(lamps()[0])).not.toContain("--mod-pilot:");
    expect(inline(lamps()[1])).toContain("--mod-pilot:#39e06a");
    const lit = yield* HtmlScene.make(Dressed, { glow: 0, beat: true });
    for (const lamp of lit.all(Locator.attr("data-mod-pilot"))) {
      expect(lamp.attrs?.["data-lit"]).toBe("");
    }
  }),
);

it("lights on the beat and goes out before the next", () => {
  // 120 beats a minute is a beat every half second.
  expect(beatLit(0, 120)).toBe(true);
  expect(beatLit(0.1, 120)).toBe(true);
  expect(beatLit(0.2, 120)).toBe(false);
  expect(beatLit(0.49, 120)).toBe(false);
  expect(beatLit(0.5, 120)).toBe(true);
  expect(beatLit(10.05, 120)).toBe(true);
  // How long it stays lit is a share of the beat.
  expect(beatLit(0.2, 120, 0.5)).toBe(true);
  expect(beatLit(0.3, 120, 0.5)).toBe(false);
  // Before the start of the track the beats still fall where they would.
  expect(beatLit(-0.45, 120)).toBe(true);
  expect(beatLit(-0.2, 120)).toBe(false);
});

it("stays dark without a tempo or a time to go by", () => {
  expect(beatLit(1, 0)).toBe(false);
  expect(beatLit(1, -120)).toBe(false);
  expect(beatLit(1, Number.NaN)).toBe(false);
  expect(beatLit(Number.NaN, 120)).toBe(false);
  expect(beatLit(Number.POSITIVE_INFINITY, 120)).toBe(false);
});

it.prop(
  "is lit for the asked share of any beat",
  {
    beat: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 500 })),
    bpm: Schema.Finite.check(Schema.isBetween({ minimum: 40, maximum: 240 })),
  },
  ({ beat, bpm }) => {
    const length = 60 / bpm;
    expect(beatLit((beat + 0.1) * length, bpm)).toBe(true);
    expect(beatLit((beat + 0.6) * length, bpm)).toBe(false);
  },
);
