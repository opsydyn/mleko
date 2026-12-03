import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

const Select = UiSchema.TaggedEnum({ View: { mode: Schema.Literals(["Player", "DJ"]) } });
export const PlayerMode = Html.component({
  name: "Player mode",
  props: Schema.Struct({ mode: Schema.Literals(["Player", "DJ"]) }),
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
    ),
});
