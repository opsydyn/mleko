import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Style } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool, Schema } from "effect";

import { listSkin as skin, visuallyHidden } from "./list-skin.ts";
import { forced } from "./skin.ts";

// Every module the rack can hold, as a list: which are in it, how wide each is, and a
// button to take one out or put it back. It is how a keyboard or a screen reader changes
// what is in the rack. The rack is the caller's: a button only asks, with `addModule` and
// `removeModule` to make the change or say why it cannot be made.

/** A module asked in or out, by its id. */
export const ModuleListEvent = UiSchema.TaggedEnum({
  Added: { id: Schema.String },
  Removed: { id: Schema.String },
});

const Message = UiSchema.TaggedEnum({
  Pressed: { id: Schema.String, in: Schema.Boolean },
});

const ModuleSchema = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  width: Schema.Number,
  /** Always in the rack: listed, with no button. */
  fixed: Schema.optionalKey(Schema.Boolean),
});
type ListedModule = typeof ModuleSchema.Type;

const Props = Schema.Struct({
  /** Every module the rack can hold, in the order to list them. */
  modules: Schema.Array(ModuleSchema),
  /** The ids of those in the rack now. */
  inRack: Schema.Array(Schema.String),
  label: Schema.optional(Schema.String),
});

const looks = {
  // In the rack: a small panel face. Out: the ring a default has, where it would go.
  panel: Style.make({
    width: "9px",
    height: "13px",
    borderRadius: "1.5px",
    background: "linear-gradient(#c9cbc6, #8d8f8a)",
    boxShadow: "inset 0 0 0 1px rgb(0 0 0 / 0.35), 0 1px 1px rgb(0 0 0 / 0.5)",
  }).pipe(Style.when(forced, { forcedColorAdjust: "none", background: "CanvasText" })),
  name: Style.make({ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }),
};

const markOf = (inRack: boolean) =>
  Bool.match(inRack, { onTrue: () => looks.panel, onFalse: () => skin.ring });

const unitsOf = (width: number) =>
  `${width} ${Bool.match(width === 1, { onTrue: () => "unit", onFalse: () => "units" })}`;

const stateOf = (module: ListedModule, inRack: boolean) =>
  Bool.match(module.fixed === true, {
    onTrue: () => "always in the rack",
    onFalse: () =>
      Bool.match(inRack, { onTrue: () => "in the rack", onFalse: () => "out of the rack" }),
  });

/**
 * The rack's modules as a list, each with an Add or Remove button, but those fixed in it.
 * The caller changes the rack, or says why not, when told `Added` or `Removed`.
 */
export const ModuleList = Html.component({
  name: "ModuleList",
  props: Props,
  message: Message,
  events: ModuleListEvent,
  model: Schema.Struct({}),
}).make({
  init: () => ({}),
  update: ($, message) =>
    Message.match(message, {
      Pressed: ({ id, in: inRack }) =>
        $.emit(
          Bool.match(inRack, {
            onTrue: () => ModuleListEvent.Removed({ id }),
            onFalse: () => ModuleListEvent.Added({ id }),
          }),
        ),
    }),
  view: (h) => {
    const props = h.props;
    const rows = props.modules.map((module) => {
      const inRack = module.fixed === true || props.inRack.includes(module.id);
      const action = Bool.match(inRack, { onTrue: () => "Remove", onFalse: () => "Add" });
      return h.li
        .key(module.id)
        .attr("data-module", module.id)
        .attr("data-in-rack", String(inRack))
        .pipe(css(skin.row, !inRack && skin.quiet))
        .children(
          h.span.attr("aria-hidden", "true").pipe(css(markOf(inRack))),
          h.span.pipe(css(looks.name)).children(
            module.label,
            h.span.pipe(css(visuallyHidden)).children(", "),
            h.span
              .attr("data-part", "state")
              .pipe(css(skin.quiet))
              .children(` · ${stateOf(module, inRack)} · ${unitsOf(module.width)}`),
          ),
          ...Bool.match(module.fixed === true, {
            onTrue: () => [],
            onFalse: () => [
              h.button
                .key("action")
                .attr("type", "button")
                .attr("aria-label", `${action} ${module.label}`)
                .pipe(css(skin.button))
                .on("click", () => Message.Pressed({ id: module.id, in: inRack }))
                .children(action),
            ],
          }),
        );
    });
    return h.section
      .attr("aria-label", props.label ?? "Modules")
      .pipe(css(skin.root))
      .children(
        h.ul
          .key("modules")
          .pipe(css(skin.rows))
          .children(...rows),
      );
  },
});
