import { Html } from "effect/ui/html";
import { UiSchema } from "effect/ui";
import { Style, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Schema } from "effect";

import { present } from "./decide.ts";
import { entryCaption, entryRoot, entryWindow } from "./entry.ts";

// A window that shows one of a list: a caption printed on the panel above a recessed
// display, as an entry has, with the choice lit in it. Pressing it opens the list. It is
// for a choice among more names than a selector could print round a knob, such as every
// genre in a library.

/** What a picker reports: the value of the choice made. */
export const PickerEvent = UiSchema.TaggedEnum({ Picked: { value: Schema.String } });
export type PickerEvent = (typeof PickerEvent)["Type"];

const Props = Schema.Struct({
  /** What the choice is of, for assistive technology, e.g. "Genre". */
  label: Schema.String,
  /** Printed above the window, e.g. "GENRE". */
  legend: Schema.String,
  /** Each choice: what is reported when it is made, and what it is shown as. */
  options: Schema.Array(Schema.Struct({ value: Schema.String, text: Schema.String })),
  /** The choice made. The caller keeps it and passes it back, as with any control. */
  value: Schema.String,
  /** Out of use: dimmed, and it takes nothing. */
  disabled: Schema.optionalKey(Schema.Boolean),
});

const window = entryWindow.pipe(
  Style.merge(
    Style.make({
      appearance: "none",
      cursor: "pointer",
      textOverflow: "ellipsis",
      // Room for the mark that says a list opens here.
      paddingRight: "24px",
      backgroundImage:
        "linear-gradient(45deg, transparent 50%, currentColor 50%), linear-gradient(135deg, currentColor 50%, transparent 50%)",
      backgroundPosition: "calc(100% - 13px) 50%, calc(100% - 9px) 50%",
      backgroundSize: "4px 4px, 4px 4px",
      backgroundRepeat: "no-repeat",
    }),
  ),
  Style.when(When.disabled, { cursor: "default" }),
);
// The opened list is the browser's own, on a dark ground like the window's.
const choice = Style.make({ background: "#15171a", color: "#e8e6df" });

export const Picker = Html.component({
  name: "Picker",
  props: Props,
  message: PickerEvent,
  events: PickerEvent,
  model: Schema.Null,
}).make({
  init: () => null,
  // The choice is the caller's, so each event goes straight out.
  update: ($, event) => $.emit(event),
  view: (h) => {
    const { label, legend, options, value, disabled } = h.props;
    const out = disabled === true;
    return h.label
      .attr("data-disabled", present(out))
      .pipe(css(entryRoot))
      .children(
        h.span.attr("aria-hidden", "true").pipe(css(entryCaption)).children(legend),
        h.select
          .attrs({ "aria-label": label })
          .attr("disabled", present(out))
          .value(value)
          .on("change", ({ value: picked }) => PickerEvent.Picked({ value: picked }))
          .pipe(css(window))
          .children(
            options.map((option) =>
              h.option
                .key(option.value)
                .attrs({ value: option.value })
                .selected(option.value === value)
                .pipe(css(choice))
                .children(option.text),
            ),
          ),
      );
  },
});
