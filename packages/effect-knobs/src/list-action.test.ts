import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";
import { it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { ListAction } from "./list-action.ts";

const Message = UiSchema.TaggedEnum({ Reset: {} });
const Owner = Html.component({
  name: "Owner",
  message: Message,
  model: Schema.Struct({ resets: Schema.Number }),
}).make({
  init: () => ({ resets: 0 }),
  update: { Reset: ($) => $.evolve({ resets: $.model.resets + 1 }) },
  view: (h, model) =>
    h.div.children(
      ListAction(h, { props: { label: "Reset rack" }, onEmit: () => Message.Reset() }),
      h.p.attr("role", "status").children(`Reset ${model.resets} times`),
    ),
});

it.layer(TestHost.layer())("a list action", (it) => {
  it.effect("tells its owner each time it is pressed, by its label", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Owner, {});
      yield* play.click(HtmlLocator.role("button", { name: "Reset rack" }));
      yield* play.click(HtmlLocator.role("button", { name: "Reset rack" }));
      yield* play.expect(HtmlLocator.role("status")).toHaveText("Reset 2 times");
    }),
  );
});
