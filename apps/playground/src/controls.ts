import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Schema } from "effect";
import { Style, When } from "@pleat/core";
import { css } from "@pleat/ui";

const button = Style.make({
  marginRight: "6px",
  background: "#25292a",
  color: "#e8e5dd",
  border: "1px solid #62615d",
  padding: ".65em .6em",
  borderRadius: "3px",
  font: "inherit",
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: ".35em",
}).pipe(Style.when(When.focusVisible, { outline: "2px solid white", outlineOffset: "3px" }));
const primary = button.pipe(
  Style.merge(Style.make({ background: "#e8ad76", border: "1px solid #e8ad76", color: "#161713" })),
);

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
      h.button.pipe(css(primary)).on("click", Action.Toggle()).children("Toggle mesh"),
      h.button.pipe(css(button)).on("click", Action.Recolour()).children("Change palette"),
      h.button.pipe(css(button)).on("click", Action.Close()).children("Close session"),
    ),
});
