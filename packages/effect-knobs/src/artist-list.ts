import { Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Array as Arr, Boolean as Bool, Match, Option, Schema } from "effect";

import { present, spelled } from "./decide.ts";
import { recess } from "./bezel.ts";
import { faces, tokens } from "./skin.ts";
import { LineFocus } from "./track-table.ts";

/** A count as a cell shows it, or nothing where there is none. */
const counted = (count: number | undefined) =>
  Option.match(Option.fromUndefinedOr(count), { onNone: () => "", onSome: String });
// A library's artists on a display: a line to each, with how many albums and tracks are
// theirs. A line is picked with a press or the arrow keys, and opened with a second press
// or Enter, as a track table's is. Which artists it lists and which is picked are the
// caller's.

/** What an artist list reports. An artist is named by the id the caller gave it. */
export const ArtistListEvent = UiSchema.TaggedEnum({
  /** An artist was picked: pressed once, or reached with the arrow keys. */
  Selected: { id: Schema.String },
  /** An artist was opened: pressed twice, or Enter pressed on it. */
  Chosen: { id: Schema.String },
});
export type ArtistListEvent = (typeof ArtistListEvent)["Type"];

const Artist = Schema.Struct({
  /** The caller's own name for the artist, reported when it is picked or opened. */
  id: Schema.String,
  name: Schema.String,
  // How many albums and tracks are theirs, where the library says; a cell is empty where not.
  albums: Schema.optionalKey(Schema.Number),
  tracks: Schema.optionalKey(Schema.Number),
});
export type ArtistLine = typeof Artist.Type;

const Props = Schema.Struct({
  /** What the list is, for assistive technology, e.g. "Artists". */
  label: Schema.String,
  artists: Schema.Array(Artist),
  /** Shown in place of the lines while there are none, e.g. "No matches". */
  empty: Schema.String,
  /** The artist that is picked. */
  selected: Schema.optionalKey(Schema.String),
  /** Out of use: dimmed, and it takes nothing. */
  disabled: Schema.optionalKey(Schema.Boolean),
});

const columns = ["Artist", "Albums", "Tracks"] as const;
const widths: Record<(typeof columns)[number], string> = {
  Artist: "auto",
  Albums: "84px",
  Tracks: "84px",
};

const ink = Var.string("artist-list-ink", { fallback: `${tokens.accent}` });
const off = When.data("disabled");

const pane = recess.pipe(
  Style.merge(
    Style.make({
      display: "block",
      minWidth: "0",
      minHeight: "0",
      height: "100%",
      overflow: "auto",
      color: ink,
      fontFamily: faces.display,
    }),
  ),
  Style.when(off, { opacity: "0.45" }),
);
const table = Style.make({
  width: "100%",
  borderCollapse: "separate",
  borderSpacing: "0",
  tableLayout: "fixed",
});
const head = Style.make({
  position: "sticky",
  top: "0",
  padding: "7px 10px",
  background: "#0a100f",
  boxShadow: "inset 0 -1px 0 rgb(255 255 255 / 0.08)",
  textAlign: "left",
  fontWeight: "400",
  fontFamily: faces.engraved,
  fontSize: "10px",
  letterSpacing: "0.12em",
  textTransform: "uppercase",
  opacity: "0.6",
});
const picked = When.aria("selected", "true");
const line = Style.make({ cursor: "pointer", outline: "none" }).pipe(
  Style.when(When.hover, { background: "rgb(255 255 255 / 0.05)" }),
  Style.when(picked, {
    background: `color-mix(in srgb, ${ink} 20%, transparent)`,
    boxShadow: `inset 3px 0 0 ${ink}`,
  }),
  Style.when(When.focusVisible, { outline: `2px solid ${tokens.accent}`, outlineOffset: "-2px" }),
);
const cell = Style.make({
  padding: "7px 10px",
  overflow: "hidden",
  whiteSpace: "nowrap",
  textOverflow: "ellipsis",
  fontSize: "12px",
  lineHeight: "1.35",
  letterSpacing: "0.02em",
  boxShadow: "inset 0 -1px 0 rgb(255 255 255 / 0.04)",
  fontVariantNumeric: "tabular-nums",
  opacity: "0.72",
});
const named = cell.pipe(
  Style.merge(
    Style.make({
      opacity: "1",
      textShadow: `0 0 6px color-mix(in srgb, ${ink} 45%, transparent)`,
    }),
  ),
);
const note = Style.make({ padding: "18px 12px", fontSize: "12px", opacity: "0.75" });

/** `message`, or nothing while the list is out of use. */
const unless = <M>(out: boolean, message: M) =>
  Bool.match(out, { onTrue: () => undefined, onFalse: () => message });
/** `message` for Enter, and nothing for any other key. */
const entering = <M>(key: string, message: M) =>
  Match.value(key).pipe(
    Match.when("Enter", () => message),
    Match.orElse(() => undefined),
  );

export const ArtistList = Html.component({
  name: "ArtistList",
  props: Props,
  message: ArtistListEvent,
  events: ArtistListEvent,
  model: Schema.Null,
}).make({
  init: () => null,
  // The pick is the caller's, so each event goes straight out.
  update: ($, event) => $.emit(event),
  view: (h) => {
    const { label, artists, empty, selected, disabled } = h.props;
    const out = disabled === true;
    // Tab stops on the picked line, or on the first where none of these is picked.
    const stop = Option.getOrElse(
      Option.map(
        Arr.findFirst(artists, (artist) => artist.id === selected),
        (artist) => artist.id,
      ),
      () => artists[0]?.id,
    );
    return h.div
      .attr("data-disabled", present(out))
      .pipe(css(pane))
      .children(
        h.table
          .attrs({ role: "grid", "aria-label": label, "aria-rowcount": String(artists.length + 1) })
          .pipe(css(table))
          .children(
            h.colgroup.children(
              columns.map((column) => h.col.key(column).attr("style", `width: ${widths[column]}`)),
            ),
            h.thead.children(
              h.tr.children(
                columns.map((column) =>
                  h.th.key(column).attrs({ scope: "col" }).pipe(css(head)).children(column),
                ),
              ),
            ),
            h.tbody
              .onMount(LineFocus().pipe(Mount.map((id) => ArtistListEvent.Selected({ id }))))
              .children(
                Arr.match(artists, {
                  onEmpty: () => [
                    h.tr.key("empty").children(
                      h.td
                        .attrs({ colspan: String(columns.length) })
                        .pipe(css(note))
                        .children(empty),
                    ),
                  ],
                  onNonEmpty: (some) =>
                    some.map((artist) =>
                      h.tr
                        .key(artist.id)
                        .attrs({
                          "data-id": artist.id,
                          "aria-selected": spelled(selected === artist.id),
                          tabindex: Bool.match(stop === artist.id && !out, {
                            onTrue: () => "0",
                            onFalse: () => "-1",
                          }),
                        })
                        .on("click", () => unless(out, ArtistListEvent.Selected({ id: artist.id })))
                        .on("dblclick", () =>
                          unless(out, ArtistListEvent.Chosen({ id: artist.id })),
                        )
                        .on("keydown", ({ key }) =>
                          entering(key, unless(out, ArtistListEvent.Chosen({ id: artist.id }))),
                        )
                        .pipe(css(line))
                        .children(
                          h.td
                            .key("name")
                            .attrs({ title: artist.name })
                            .pipe(css(named))
                            .children(artist.name),
                          h.td.key("albums").pipe(css(cell)).children(counted(artist.albums)),
                          h.td.key("tracks").pipe(css(cell)).children(counted(artist.tracks)),
                        ),
                    ),
                }),
              ),
          ),
      );
  },
});
