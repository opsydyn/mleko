import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Schema } from "effect";

import { presetDropHint } from "./controls.css";

const files = { files: Schema.Array(Schema.instanceOf(File)) };
const Messages = UiSchema.TaggedEnum({ Enter: {}, Leave: {}, Drop: files });
const Events = UiSchema.TaggedEnum({ Drop: files });

export const Shell = Html.component({
  name: "Playground",
  props: Schema.Struct({ triangle: Schema.Boolean, acceptsPresets: Schema.Boolean }),
  model: Schema.Boolean,
  message: Messages,
  events: Events,
}).make({
  init: () => false,
  update: {
    Enter: ($) => $.set(true),
    Leave: ($) => $.set(false),
    Drop: ($, { files }) => $.set(false).emit(Events.Drop({ files })),
  },
  view: (h, dragging) => {
    const main = h.props.acceptsPresets
      ? h.main
          .dropTarget({ accepts: ["Files"], dropEffect: "copy" })
          .on("dragenter", Messages.Enter())
          .on("dragleave", Messages.Leave())
          .on("drop", ({ files }) => Messages.Drop({ files }))
      : h.main;
    return main.children(
      h.header(
        h.h1("Widmo"),
        h.span(h.props.triangle ? "GPU host / triangle" : "First Light / stereo feedback"),
      ),
      h.canvas
        .attr(
          "aria-label",
          h.props.triangle
            ? "Vertex-coloured triangle"
            : "First Light stereo waveform and recursive trails",
        )
        .children(),
      h.footer(
        h.div.id("controls").children(),
        h.output.id("status").attr("role", "status").children("Starting"),
      ),
      h.props.acceptsPresets &&
        dragging &&
        h.div.class(presetDropHint).children("Drop to load preset"),
    );
  },
});
