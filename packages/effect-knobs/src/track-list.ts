import { Html } from "effect/ui/html";
import { UiSchema } from "effect/ui";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Array as Arr, Boolean as Bool, Schema } from "effect";

import { present } from "./decide.ts";
import { faces, tokens } from "./skin.ts";
import { recess } from "./surface.ts";

// A list of tracks on a display, one to a line, as a player's browser shows a library.
// Each line is a key: press it, or reach it with Tab and press Enter or Space, to ask for
// that track. Which tracks it lists, and what to say when it lists none, are the caller's.

/** What a track list reports: the track asked for, by the id the caller gave it. */
export const TrackListEvent = UiSchema.TaggedEnum({
  Chosen: { id: Schema.String },
});
export type TrackListEvent = (typeof TrackListEvent)["Type"];

const Row = Schema.Struct({
  /** The caller's own name for the track, reported when it is chosen. */
  id: Schema.String,
  title: Schema.String,
  /** A second, dimmer line, e.g. the artist and album. */
  detail: Schema.optionalKey(Schema.String),
});

const Props = Schema.Struct({
  /** What the list is, for assistive technology, e.g. "Search results". */
  label: Schema.String,
  rows: Schema.Array(Row),
  /** Shown in place of the list while it has nothing in it, e.g. "No matches". */
  empty: Schema.String,
  /** The track the caller holds or is fetching, marked as the current one. */
  current: Schema.optionalKey(Schema.String),
  /** Out of use: dimmed, and it takes nothing. */
  disabled: Schema.optionalKey(Schema.Boolean),
});

const ink = Var.string("track-list-ink", { fallback: `${tokens.accent}` });
const off = When.data("disabled");
const now = When.aria("current", "true");

const pane = recess.pipe(
  Style.merge(
    Style.make({
      display: "block",
      minWidth: "0",
      maxHeight: "180px",
      overflowY: "auto",
      padding: "4px",
      margin: "0",
      listStyle: "none",
      color: ink,
    }),
  ),
  Style.when(off, { opacity: "0.45" }),
);
const line = Style.make({
  display: "grid",
  gap: "2px",
  width: "100%",
  padding: "5px 8px",
  border: "none",
  borderRadius: "5px",
  background: "transparent",
  color: "inherit",
  textAlign: "left",
  cursor: "pointer",
  fontFamily: faces.display,
  outline: "none",
}).pipe(
  Style.when(When.hover, { background: "rgb(255 255 255 / 0.05)" }),
  Style.when(When.focusVisible, { outline: `2px solid ${tokens.accent}`, outlineOffset: "-2px" }),
  // The current track is lit, as a display lights what it is on.
  Style.when(now, { background: `color-mix(in srgb, ${ink} 16%, transparent)` }),
  Style.when(When.disabled, { cursor: "default" }),
);
// One line each, cut short where too long; the whole of it is in the key's title.
const clipped = {
  display: "block",
  minWidth: "0",
  overflow: "hidden",
  whiteSpace: "nowrap",
  textOverflow: "ellipsis",
} as const;
const title = Style.make({
  ...clipped,
  fontSize: "12px",
  lineHeight: "1.3",
  letterSpacing: "0.03em",
  textShadow: `0 0 6px color-mix(in srgb, ${ink} 55%, transparent)`,
});
const detail = Style.make({ ...clipped, fontSize: "10px", lineHeight: "1.3", opacity: "0.6" });
const note = Style.make({
  display: "block",
  padding: "6px 8px",
  fontFamily: faces.display,
  fontSize: "11px",
  opacity: "0.75",
});

/** `aria-current` on the current line, and nothing on any other. */
const marked = (on: boolean) =>
  Bool.match(on, { onTrue: () => "true" as const, onFalse: () => undefined });

/** What a line says in full: its title, and its detail after it. */
const whole = (row: typeof Row.Type) => [row.title, row.detail].filter(Boolean).join(" · ");

export const TrackList = Html.component({
  name: "TrackList",
  props: Props,
  message: TrackListEvent,
  events: TrackListEvent,
  model: Schema.Null,
}).make({
  init: () => null,
  // Which track is held is the caller's, so a choice goes straight out.
  update: ($, event) => $.emit(event),
  view: (h) => {
    const { label, rows, empty, current, disabled } = h.props;
    const out = disabled === true;
    return h.ul
      .attrs({ "aria-label": label })
      .attr("data-disabled", present(out))
      .pipe(css(pane))
      .children(
        Arr.match(rows, {
          onEmpty: () => [h.li.key("empty").pipe(css(note)).children(empty)],
          onNonEmpty: (some) =>
            some.map((row) =>
              h.li.key(row.id).children(
                h.button
                  .attrs({ type: "button", title: whole(row), "aria-label": whole(row) })
                  .attr("aria-current", marked(current === row.id))
                  .attr("disabled", present(out))
                  .on("click", TrackListEvent.Chosen({ id: row.id }))
                  .pipe(css(line))
                  .children(
                    h.span.pipe(css(title)).children(row.title),
                    row.detail !== undefined && h.span.pipe(css(detail)).children(row.detail),
                  ),
              ),
            ),
        }),
      );
  },
});
