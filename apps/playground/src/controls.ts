import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Schema } from "effect";

import { button, primary } from "./controls.css";

const Action = UiSchema.TaggedEnum({ Toggle: {}, Recolour: {}, Close: {} });
export const Controls = Html.component({
  name: "Controls",
  message: Action,
  events: Action,
  model: Schema.Null,
}).make({
  init: () => null,
  update: ($, action) => $.emit(action),
  view: (h) =>
    h.div(
      h.button.class(primary).on("click", Action.Toggle()).children("Toggle mesh"),
      h.button.class(button).on("click", Action.Recolour()).children("Change palette"),
      h.button.class(button).on("click", Action.Close()).children("Close session"),
    ),
});
