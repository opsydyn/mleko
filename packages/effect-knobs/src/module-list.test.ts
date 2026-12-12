import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { addModule, Arrangement, removeModule, type Rows } from "./arrange.ts";
import { ModuleList } from "./module-list.ts";

const modules = [
  { id: "osc", label: "Oscillator", width: 10, fixed: true },
  { id: "filter", label: "Filter", width: 8 },
  { id: "delay", label: "Delay", width: 14 },
  { id: "noise", label: "Noise", width: 3 },
];
const state = Locator.and(Locator.tag("span"), Locator.attr("data-part", "state"));
const button = (name: string) => HtmlLocator.role("button", { name });

it.effect("lists every module, says which are in the rack and how wide, and fixes some", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ModuleList, {
      modules: [...modules, { id: "tap", label: "Tap", width: 1 }],
      inRack: ["filter"],
    });
    s.expect(HtmlLocator.role("region", { name: "Modules" }))
      .toHaveCount(1)
      .expect(HtmlLocator.role("listitem"))
      .toHaveCount(5)
      .expect(button("Remove Filter"))
      .toHaveCount(1)
      .expect(button("Add Delay"))
      .toHaveCount(1)
      .expect(button("Add Noise"))
      .toHaveCount(1)
      // A fixed module is listed, but has nothing to press.
      .expect(HtmlLocator.role("button"))
      .toHaveCount(4);
    expect(s.all(state).map(Locator.textOf)).toEqual([
      " · always in the rack · 10 units",
      " · in the rack · 8 units",
      " · out of the rack · 14 units",
      " · out of the rack · 3 units",
      " · out of the rack · 1 unit",
    ]);
  }),
);

// An owner that keeps a two-row rack of 20 units a row, as a rack's caller does.
const room = 20;
const Message = UiSchema.TaggedEnum({
  Added: { id: Schema.String },
  Removed: { id: Schema.String },
});
const ModuleRows = Schema.Array(
  Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String, width: Schema.Number })),
);
const settled = (model: { readonly rows: Rows }, made: Arrangement) =>
  Arrangement.$match(made, {
    Moved: ({ rows }) => ({ rows, said: "" }),
    Refused: ({ reason }) => ({ rows: model.rows, said: reason }),
  });
const Owner = Html.component({
  name: "Owner",
  message: Message,
  model: Schema.Struct({ rows: ModuleRows, said: Schema.String }),
}).make({
  init: () => ({
    rows: [[modules[0]!, modules[1]!], []],
    said: "",
  }),
  update: {
    Added: ($, { id }) =>
      $.set(
        settled(
          $.model,
          addModule(
            $.model.rows,
            room,
            modules.find((m) => m.id === id)!,
          ),
        ),
      ),
    Removed: ($, { id }) => $.set(settled($.model, removeModule($.model.rows, id))),
  },
  view: (h, model) =>
    h.div.children(
      ModuleList(h, {
        props: { modules, inRack: model.rows.flat().map((module) => module.id) },
        onEmit: (event) => event,
      }),
      h.p.attr("role", "status").children(model.said),
    ),
});

it.layer(TestHost.layer())("changing what is in the rack, inside its owner", (it) => {
  it.effect("asks for a module out and back, and keeps focus on that row's button", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Owner, {});
      yield* play.click(button("Remove Filter"));
      yield* play.expect(button("Add Filter")).toBeFocused();
      yield* play.click(button("Add Filter"));
      yield* play.expect(button("Remove Filter")).toBeFocused();
    }),
  );

  it.effect("leaves the rack as it was when the owner refuses, and the owner says why", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Owner, {});
      // Row 1 has 2 units free: the Delay goes in row 2, leaving it 6.
      yield* play.click(button("Add Delay"));
      yield* play.expect(button("Remove Delay")).toHaveCount(1);
      // With the Filter out, the Noise takes 3 of row 1's 10, leaving 7: the Filter needs 8.
      yield* play.click(button("Remove Filter"));
      yield* play.click(button("Add Noise"));
      yield* play.click(button("Add Filter"));
      yield* play
        .expect(HtmlLocator.role("status"))
        .toHaveText("No row has 8 units free for Filter. Remove a module first.");
      yield* play.expect(button("Add Filter")).toHaveCount(1);
    }),
  );
});
