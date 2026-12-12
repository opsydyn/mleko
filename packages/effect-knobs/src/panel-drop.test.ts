import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { dropStates } from "./drop-well.ts";
import { SynthPanel } from "./synth-panel.ts";

// A module that takes a dropped file: the panel says when one comes over it, goes, and is
// let go, and shows the drop well in the state its owner keeps.

const Message = UiSchema.TaggedEnum({
  Entered: {},
  Left: {},
  Dropped: { names: Schema.Array(Schema.String) },
});
type Message = typeof Message.Type;

const Owner = Html.component({
  name: "Owner",
  message: Message,
  props: Schema.Struct({ ready: Schema.Boolean }),
  model: Schema.Struct({ over: Schema.Boolean, got: Schema.Array(Schema.String) }),
}).make({
  init: () => ({ over: false, got: [] }),
  update: ($, message) =>
    Message.match(message, {
      Entered: () => $.set({ ...$.model, over: true }),
      Left: () => $.set({ ...$.model, over: false }),
      Dropped: ({ names }) => $.set({ over: false, got: names }),
    }),
  view: (h, model) =>
    h.div.children(
      SynthPanel(h, {
        title: "Milk A",
        width: 12,
        drop: {
          label: "Load preset",
          state: dropStates[Number(h.props.ready) + Number(model.over)]!,
          entered: Message.Entered(),
          left: Message.Left(),
          dropped: (files) => Message.Dropped({ names: files.map((file) => file.name) }),
        },
      }).key("milk"),
      SynthPanel(h, { title: "Filter", width: 8 }).key("filter"),
      h.output.attr("data-got", "").children(model.got.join(", ")),
    ),
});

const milk = Locator.attr("aria-label", "Milk A");
const well = (state: string) => Locator.attr("data-drop-well", state);

it.effect(
  "shows its drop well as its owner says: hidden, ready, and lit while a file is over it",
  () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Owner, { ready: false });
      s.expect(well("Hidden")).toExist();
      s.props({ ready: true }).expect(well("Ready")).toExist();
      s.fire(milk, "dragenter").expect(well("Over")).toExist();
      s.expect(Locator.inside(milk, Locator.text("Load preset"))).toExist();
      s.fire(milk, "dragleave").expect(well("Ready")).toExist();
    }),
);

it.effect("takes the files dropped on it, and puts its well back", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Owner, { ready: true });
    const files = [new File(["[preset]"], "nebula.milk"), new File([""], "second.milk")];
    s.fire(milk, "dragenter").drop(milk, { files });
    s.expect(Locator.attr("data-got")).toHaveText("nebula.milk, second.milk");
    s.expect(well("Ready")).toExist();
  }),
);

it.effect("takes nothing, and shows no well, when it is not asked to", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Owner, { ready: true });
    const filter = Locator.attr("aria-label", "Filter");
    s.expect(Locator.inside(filter, Locator.attr("data-drop-well"))).toHaveCount(0);
    expect(() => s.drop(filter, { files: [new File([""], "x.milk")] })).toThrow();
  }),
);
