import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { PatchList } from "./patch-list.ts";

const ports = [
  { id: "osc", label: "Oscillator out" },
  { id: "lfo", label: "LFO out" },
  { id: "filter", label: "Filter in" },
  { id: "cutoff", label: "Cutoff in" },
  { id: "amp", label: "Amp in" },
];
const osc = { from: "osc", to: "filter", colour: "#c8442e" };
const lfo = { from: "lfo", to: "cutoff", colour: "#d9a62e" };
const amp = { from: "osc", to: "amp" };
const route = Locator.and(Locator.tag("span"), Locator.attr("data-part", "route"));
const routes = (s: { all: (l: Locator.Locator) => ReadonlyArray<Locator.Node> }) =>
  s.all(route).map(Locator.textOf);
const unpatch = (name: string) => HtmlLocator.role("button", { name: `Unpatch ${name}` });

it.effect("reads each cable as a person would say it, in the order it was patched", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(PatchList, { cables: [osc, lfo], ports });
    s.expect(HtmlLocator.role("region", { name: "Patch" }))
      .toHaveCount(1)
      .expect(HtmlLocator.role("listitem"))
      .toHaveCount(2)
      // Each row's button says which cable it takes out, as the patch rules say it.
      .expect(unpatch("Oscillator out from Filter in"))
      .toHaveCount(1)
      .expect(unpatch("LFO out from Cutoff in"))
      .toHaveCount(1);
    expect(routes(s)).toEqual(["Oscillator out to Filter in", "LFO out to Cutoff in"]);
  }),
);

it.effect("calls a port it has no label for by its id, rather than leave a gap", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(PatchList, {
      cables: [{ from: "noise", to: "filter" }],
      ports,
    });
    expect(routes(s)).toEqual(["noise to Filter in"]);
  }),
);

it.effect("says so when nothing is patched, with no empty list to wander into", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(PatchList, { cables: [], ports, label: "Rack patch" });
    s.expect(HtmlLocator.role("region", { name: "Rack patch" }))
      .toHaveText("No cables.")
      .expect(HtmlLocator.role("list"))
      .toHaveCount(0);
  }),
);

it.effect("lists the defaults in force apart, as defaults, with nothing to unpatch", () =>
  Effect.gen(function* () {
    const normals = [
      { from: "osc", to: "filter" },
      { from: "lfo", to: "cutoff" },
    ];
    const s = yield* HtmlScene.make(PatchList, { cables: [], ports, normals });
    const defaults = HtmlLocator.role("list", { name: "Defaults" });
    s.expect(Locator.text("No cables.")).toExist();
    s.expect(Locator.inside(defaults, Locator.attr("data-default"))).toHaveCount(2);
    s.expect(Locator.inside(defaults, HtmlLocator.role("button"))).toHaveCount(0);
    s.expect(Locator.inside(defaults, route)).toHaveCount(2);
    // A cable into Cutoff in replaces its default, which leaves the list.
    s.props({ cables: [lfo], ports, normals });
    s.expect(Locator.inside(defaults, Locator.attr("data-default"))).toHaveCount(1);
    s.expect(unpatch("LFO out from Cutoff in")).toExist();
    // With every default replaced, there is no list of them.
    s.props({ cables: [lfo, { from: "lfo", to: "filter" }], ports, normals });
    s.expect(defaults).toHaveCount(0);
  }),
);

it.effect("marks each row with its cable's colour, matte black when it has none", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(PatchList, { cables: [osc, amp], ports });
    const swatch = (colour: string) =>
      Locator.and(Locator.tag("span"), Locator.attr("data-colour", colour));
    s.expect(swatch("#c8442e")).toHaveCount(1).expect(swatch("#1d1e21")).toHaveCount(1);
  }),
);

// Inside an owner that applies what the list asks: where focus goes once a row is gone.
const Message = UiSchema.TaggedEnum({ Unpatched: { from: Schema.String, to: Schema.String } });
const Owner = Html.component({
  name: "Owner",
  message: Message,
  model: Schema.Struct({
    cables: Schema.Array(
      Schema.Struct({
        from: Schema.String,
        to: Schema.String,
        colour: Schema.optional(Schema.String),
      }),
    ),
  }),
}).make({
  init: () => ({ cables: [osc, lfo, amp] }),
  update: {
    Unpatched: ($, { from, to }) =>
      $.evolve({ cables: $.model.cables.filter((c) => c.from !== from || c.to !== to) }),
  },
  view: (h, model) =>
    h.div.children(
      PatchList(h, {
        props: { cables: model.cables, ports },
        onEmit: ({ from, to }) => Message.Unpatched({ from, to }),
      }),
    ),
});

it.layer(TestHost.layer())("taking a cable out, inside the patch's owner", (it) => {
  it.effect("asks for that cable, and leaves it to the owner to take out", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Owner, {});
      yield* play.click(unpatch("Oscillator out from Amp in"));
      // Only the cable asked for is gone: the same output's other cable stays.
      yield* play.expect(unpatch("Oscillator out from Amp in")).toHaveCount(0);
      yield* play.expect(unpatch("Oscillator out from Filter in")).toHaveCount(1);
      yield* play.expect(unpatch("LFO out from Cutoff in")).toHaveCount(1);
    }),
  );

  it.effect("moves focus to the next row, then the one before, then the list, never the page", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Owner, {});
      // The middle row: focus moves on to the row that takes its place.
      yield* play.click(unpatch("LFO out from Cutoff in"));
      yield* play.expect(HtmlLocator.role("listitem")).toHaveCount(2);
      yield* play.expect(unpatch("Oscillator out from Amp in")).toBeFocused();
      // The last row: focus moves back to the row before it.
      yield* play.click(unpatch("Oscillator out from Amp in"));
      yield* play.expect(unpatch("Oscillator out from Filter in")).toBeFocused();
      // The only row: focus stays in the list, which now says it is empty.
      yield* play.click(unpatch("Oscillator out from Filter in"));
      yield* play.expect(HtmlLocator.role("region", { name: "Patch" })).toBeFocused();
      yield* play.expect(HtmlLocator.role("region", { name: "Patch" })).toHaveText("No cables.");
    }),
  );
});
