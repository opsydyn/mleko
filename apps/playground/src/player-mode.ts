import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

const Select = UiSchema.TaggedEnum({
  View: { mode: Schema.Literals(["Player", "DJ"]) },
  Demo: {},
});
const DemoState = Schema.Literals(["idle", "loading", "running"]);
export type DemoState = typeof DemoState.Type;
export const PlayerMode = Html.component({
  name: "Player mode",
  props: Schema.Struct({ mode: Schema.Literals(["Player", "DJ"]), demo: DemoState }),
  model: Schema.Null,
  message: Select,
  events: Select,
}).make({
  init: () => null,
  update: ($, event) => $.emit(event),
  view: (h) =>
    h.div.children(
      (["Player", "DJ"] as const).map((mode) =>
        h.button
          .key(mode)
          .attr("aria-pressed", h.props.mode === mode ? "true" : "false")
          .on("click", Select.View({ mode }))
          .children(mode),
      ),
      h.button
        .key("demo")
        .id("demo")
        .attr("data-demo", h.props.demo)
        .attr("title", "Hear and see a two-deck mix with no files of your own")
        .on("click", Select.Demo())
        .children(
          h.props.demo === "idle"
            ? "Demo"
            : h.props.demo === "loading"
              ? "Loading demo…"
              : "Stop demo",
        ),
    ),
});
