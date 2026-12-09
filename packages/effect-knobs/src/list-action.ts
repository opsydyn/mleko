import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Style } from "@pleat/core";
import { css } from "@pleat/ui";
import { Schema } from "effect";

import { listSkin } from "./list-skin.ts";
import { faces } from "./skin.ts";

// One action beside a rack's lists, in their look: "Reset rack". It only asks; the caller
// does what it says, and says what it did.

export const ListActionEvent = UiSchema.TaggedEnum({ Pressed: {} });
const Message = UiSchema.TaggedEnum({ Pressed: {} });

// In the lists' engraved face, and only as wide as its words, wherever it is put.
const own = Style.make({
  fontFamily: faces.engraved,
  fontSize: "13px",
  color: "#e8e6e1",
  justifySelf: "start",
});

/** A text button in the rack lists' look, which tells its caller it was pressed. */
export const ListAction = Html.component({
  name: "ListAction",
  props: Schema.Struct({
    label: Schema.String,
    /** What pressing it does, if the label alone does not say: read after the label. */
    hint: Schema.optionalKey(Schema.String),
  }),
  message: Message,
  events: ListActionEvent,
  model: Schema.Struct({}),
}).make({
  init: () => ({}),
  update: ($) => $.emit(ListActionEvent.Pressed()),
  view: (h) =>
    h.button
      .attr("type", "button")
      .attr("title", h.props.hint ?? h.props.label)
      .pipe(css(listSkin.button, own))
      .on("click", () => Message.Pressed())
      .children(h.props.label),
});
