import { Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ListNavigation } from "effect/ui/kit";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Array as Arr, Boolean as Bool, Match, Option, Order, Queue, Schema, Stream } from "effect";

import { given, present, spelled } from "./decide.ts";
import { recess } from "./bezel.ts";
import { listening } from "./press.ts";
import { faces, tokens } from "./skin.ts";
import { Sleeve, SleeveStatus } from "./sleeve.ts";

// A library's tracks on a display as a table, as a player's browse screen shows them: a
// line to a track, a column to each thing known of it, and a heading over each column
// that is a key to order the table by. A line is picked with a press or the arrow keys,
// and asked for with a second press or Enter. Which tracks it lists, in what order, and
// which is picked are the caller's.

/** The columns, in the order they stand. */
export const trackColumns = [
  "Title",
  "Artist",
  "Album",
  "Genre",
  "Year",
  "Format",
  "Time",
] as const;
export type TrackColumn = (typeof trackColumns)[number];
const Column = Schema.Literals(trackColumns);

/** What a track table reports. A track is named by the id the caller gave it. */
export const TrackTableEvent = UiSchema.TaggedEnum({
  /** A heading was pressed, to order the table by its column. */
  Sorted: { column: Column },
  /** A line was picked: pressed once, or reached with the arrow keys. */
  Selected: { id: Schema.String },
  /** A track was asked for: its line pressed twice, or Enter pressed on it. */
  Chosen: { id: Schema.String },
});
export type TrackTableEvent = (typeof TrackTableEvent)["Type"];

const Row = Schema.Struct({
  /** The caller's own name for the track, reported when it is picked or asked for. */
  id: Schema.String,
  title: Schema.String,
  artist: Schema.optionalKey(Schema.String),
  album: Schema.optionalKey(Schema.String),
  genre: Schema.optionalKey(Schema.String),
  year: Schema.optionalKey(Schema.Number),
  /** The kind of file, such as `flac`. */
  format: Schema.optionalKey(Schema.String),
  /** How long the track runs, in seconds. */
  seconds: Schema.optionalKey(Schema.Number),
  /** The track's artwork: anything an `<img>` can load, an object URL included. */
  picture: Schema.optionalKey(Schema.String),
});
export type TrackRow = typeof Row.Type;

/** The order a table is in: by one column, upward or downward. */
const Sort = Schema.Struct({ column: Column, descending: Schema.Boolean });
export type TrackSort = typeof Sort.Type;

const Props = Schema.Struct({
  /** What the table is, for assistive technology, e.g. "Tracks". */
  label: Schema.String,
  rows: Schema.Array(Row),
  /** Shown in place of the lines while there are none, e.g. "No matches". */
  empty: Schema.String,
  /** The order the rows were given in, marked on its heading. The table orders nothing itself. */
  sort: Schema.optionalKey(Sort),
  /** The line that is picked. */
  selected: Schema.optionalKey(Schema.String),
  /** The track the caller holds or is fetching, lit as the current one. */
  current: Schema.optionalKey(Schema.String),
  /**
   * Whether a line shows its artwork. A track without a picture shows the face drawn
   * for its genre, as a sleeve does, so every line has one and the titles stand in one
   * column. The host must provide `HtmlImages.Images`, which a sleeve loads through.
   */
  pictured: Schema.optionalKey(Schema.Boolean),
  /** Out of use: dimmed, and it takes nothing. */
  disabled: Schema.optionalKey(Schema.Boolean),
});

const two = (value: number) => String(value).padStart(2, "0");
/** A length as a deck prints it: minutes and seconds, and hours before them past the first. */
export const trackTime = (seconds: number): string => {
  const whole = Math.max(0, Math.round(seconds));
  const [hours, minutes, rest] = [
    Math.floor(whole / 3600),
    Math.floor(whole / 60) % 60,
    whole % 60,
  ];
  return Bool.match(hours > 0, {
    onTrue: () => `${hours}:${two(minutes)}:${two(rest)}`,
    onFalse: () => `${minutes}:${two(rest)}`,
  });
};

/** What a column shows of a track, or nothing where the track does not say. */
const shown = (row: TrackRow, column: TrackColumn): string | undefined =>
  ({
    Title: row.title,
    Artist: row.artist,
    Album: row.album,
    Genre: row.genre,
    Year: given(row.year, String),
    Format: row.format?.toUpperCase(),
    Time: given(row.seconds, trackTime),
  })[column];

const words = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
const worded: Order.Order<string> = (left, right) =>
  Math.sign(words.compare(left, right)) as -1 | 0 | 1;
/** How two tracks that both say something in a column stand in it. */
const inColumn = (column: TrackColumn): Order.Order<TrackRow> =>
  Match.value(column).pipe(
    Match.when("Year", () => Order.mapInput(Order.Number, (row: TrackRow) => row.year ?? 0)),
    Match.when("Time", () => Order.mapInput(Order.Number, (row: TrackRow) => row.seconds ?? 0)),
    Match.orElse(() => Order.mapInput(worded, (row: TrackRow) => shown(row, column) ?? "")),
  );

/**
 * `rows` in the order `sort` asks for, for a caller that holds all the rows it shows.
 * Tracks that say nothing in the column stay last whichever way it runs, and tracks level
 * in it keep the order they came in.
 */
export const sortedTracks = (
  rows: ReadonlyArray<TrackRow>,
  sort: TrackSort | undefined,
): ReadonlyArray<TrackRow> =>
  Option.match(Option.fromUndefinedOr(sort), {
    onNone: () => rows,
    onSome: ({ column, descending }) => {
      const said = (row: TrackRow) => shown(row, column) !== undefined;
      const upward = inColumn(column);
      const order = Bool.match(descending, {
        onTrue: () => Order.flip(upward),
        onFalse: () => upward,
      });
      return [...Arr.sort(rows.filter(said), order), ...rows.filter((row) => !said(row))];
    },
  });

/**
 * The order a press on `column`'s heading asks for: upward by a new column, and the other
 * way by the one the table is already in.
 */
export const sortedBy = (sort: TrackSort | undefined, column: TrackColumn): TrackSort => ({
  column,
  descending: sort?.column === column && !sort.descending,
});

// Moving focus is work on the page itself, so it is done where the lines are. The table
// is told which line now has focus, and reports it as picked.
/** The id of the line that takes focus as the arrow keys, Home and End move it in `node`. */
const lineFocus = (node: HTMLElement) =>
  Stream.callback<string>((queue) =>
    listening(() => {
      const keydown = (event: KeyboardEvent) => {
        const lines = [...node.querySelectorAll<HTMLElement>("tr[data-id]")];
        const at = lines.indexOf(document.activeElement as HTMLElement);
        const plain = !(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey);
        const to = Option.liftPredicate(at, (index) => index >= 0 && plain).pipe(
          Option.flatMapNullishOr((index) =>
            ListNavigation.target(event.key, {
              at: index,
              last: lines.length - 1,
              orientation: "vertical",
              loop: "none",
            }),
          ),
          Option.flatMapNullishOr((index) => lines[index]),
        );
        return Option.map(to, (line) => {
          // The arrows belong to the table here, not to the page's scrolling.
          event.preventDefault();
          line.focus();
          return Queue.offerUnsafe(queue, line.dataset["id"] ?? "");
        });
      };
      node.addEventListener("keydown", keydown);
      return () => node.removeEventListener("keydown", keydown);
    }),
  );
export const LineFocus = Mount.makeStream("TrackTableLineFocus", {}, lineFocus);

const ink = Var.string("track-table-ink", { fallback: `${tokens.accent}` });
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
  outline: "none",
});
/** How wide each column stands. The words take what the numbers leave. */
const widths: Record<TrackColumn, string> = {
  Title: "32%",
  Artist: "21%",
  Album: "21%",
  Genre: "13%",
  Year: "58px",
  Format: "64px",
  Time: "76px",
};
// The headings stay in view as the lines go by under them.
const head = Style.make({
  position: "sticky",
  top: "0",
  zIndex: "1",
  padding: "0",
  background: "#0a100f",
  boxShadow: "inset 0 -1px 0 rgb(255 255 255 / 0.08)",
  textAlign: "left",
  fontWeight: "400",
});
const sorted = When.data("sorted");
const heading = Style.make({
  display: "flex",
  alignItems: "center",
  gap: "5px",
  width: "100%",
  padding: "7px 10px",
  border: "none",
  background: "transparent",
  color: "inherit",
  fontFamily: faces.engraved,
  fontSize: "10px",
  letterSpacing: "0.12em",
  textTransform: "uppercase",
  textAlign: "left",
  cursor: "pointer",
  opacity: "0.6",
  outline: "none",
}).pipe(
  Style.when(When.hover, { opacity: "1" }),
  Style.when(sorted, { opacity: "1" }),
  Style.when(When.focusVisible, { outline: `2px solid ${tokens.accent}`, outlineOffset: "-2px" }),
  Style.when(When.disabled, { cursor: "default" }),
);
const picked = When.aria("selected", "true");
const line = Style.make({ cursor: "pointer", outline: "none" }).pipe(
  Style.when(When.hover, { background: "rgb(255 255 255 / 0.05)" }),
  // The picked line is lit along its length, with a bar of light at its head.
  Style.when(picked, {
    background: `color-mix(in srgb, ${ink} 20%, transparent)`,
    boxShadow: `inset 3px 0 0 ${ink}`,
  }),
  Style.when(When.focusVisible, {
    outline: `2px solid ${tokens.accent}`,
    outlineOffset: "-2px",
  }),
);
// One line each, cut short where too long; the whole of it is in the cell's title.
const cell = Style.make({
  padding: "6px 10px",
  overflow: "hidden",
  whiteSpace: "nowrap",
  textOverflow: "ellipsis",
  fontSize: "12px",
  lineHeight: "1.35",
  letterSpacing: "0.02em",
  boxShadow: "inset 0 -1px 0 rgb(255 255 255 / 0.04)",
  opacity: "0.72",
});
// The title is what a line is known by, and the current track's is lit.
const titled = cell.pipe(
  Style.merge(
    Style.make({
      opacity: "1",
      textShadow: `0 0 6px color-mix(in srgb, ${ink} 45%, transparent)`,
    }),
  ),
);
const mark = Style.make({ display: "inline-block", width: "14px", flex: "none" });
// A line's artwork is a small sleeve let into the display, sized here and drawn by Sleeve.
const thumb = Style.make({
  display: "inline-block",
  width: "28px",
  height: "28px",
  marginRight: "9px",
  verticalAlign: "middle",
});
const numbered = cell.pipe(Style.merge(Style.make({ fontVariantNumeric: "tabular-nums" })));
const note = Style.make({
  padding: "18px 12px",
  fontSize: "12px",
  opacity: "0.75",
});

/** The style of a column's cells. */
const cellOf = (column: TrackColumn) =>
  Match.value(column).pipe(
    Match.when("Title", () => titled),
    Match.when("Year", () => numbered),
    Match.when("Time", () => numbered),
    Match.orElse(() => cell),
  );

/** How a heading says the table stands by its column, for assistive technology. */
const sortOf = (sort: TrackSort | undefined, column: TrackColumn) =>
  Option.match(
    Option.filter(Option.fromUndefinedOr(sort), (by) => by.column === column),
    {
      onNone: () => "none" as const,
      onSome: ({ descending }) =>
        Bool.match(descending, {
          onTrue: () => "descending" as const,
          onFalse: () => "ascending" as const,
        }),
    },
  );
const arrow = { none: "", ascending: "▲", descending: "▼" } as const;

/** `message`, or nothing while the table is out of use. */
const unless = <M>(out: boolean, message: M) =>
  Bool.match(out, { onTrue: () => undefined, onFalse: () => message });
/** `message` for Enter, and nothing for any other key. */
const entering = <M>(key: string, message: M) =>
  Match.value(key).pipe(
    Match.when("Enter", () => message),
    Match.orElse(() => undefined),
  );
/** The sign that stands by the current track's title. */
const sign = (on: boolean) => Bool.match(on, { onTrue: () => "▶", onFalse: () => "" });

/** `aria-current` on the current line, and nothing on any other. */
const marked = (on: boolean) =>
  Bool.match(on, { onTrue: () => "true" as const, onFalse: () => undefined });

/** What a track says under `key`, as a sleeve's tags take it: left out where it says nothing. */
const said = <K extends string>(key: K, value: string | undefined) =>
  Option.match(Option.fromUndefinedOr(value), {
    onNone: () => ({}),
    onSome: (known) => ({ [key]: known }) as Readonly<Record<K, string>>,
  });

/**
 * A line's artwork: its picture, or the face drawn for its genre while the picture is
 * still to load, where it cannot be drawn, and where the track has none. The line's own
 * cells say its title and genre, so the sleeve says nothing.
 */
const thumbOf = <M>(h: Html.H<M>, row: TrackRow) => {
  const genre = said("genre", row.genre);
  const picture = said("picture", row.picture);
  const tags = { name: row.title, ...genre, ...picture };
  return h.span
    .attrs({ "aria-hidden": "true", "data-part": "art" })
    .pipe(css(thumb))
    .children(
      Sleeve(h, {
        // A sleeve remembers what became of its picture, so each track has its own.
        key: `art:${row.id}`,
        props: {
          label: "Artwork",
          layout: "Cover",
          status: SleeveStatus.Tagged({ tags }),
        },
        onEmit: () => undefined,
      }),
    );
};

export const TrackTable = Html.component({
  name: "TrackTable",
  props: Props,
  message: TrackTableEvent,
  events: TrackTableEvent,
  model: Schema.Null,
}).make({
  init: () => null,
  // The order, the pick and the track held are all the caller's, so each goes straight out.
  update: ($, event) => $.emit(event),
  view: (h) => {
    const { label, rows, empty, sort, selected, current, pictured, disabled } = h.props;
    const out = disabled === true;
    // Tab stops on the picked line, or on the first where none of these is picked.
    const stop = Option.getOrElse(
      Option.map(
        Arr.findFirst(rows, (row) => row.id === selected),
        (row) => row.id,
      ),
      () => rows[0]?.id,
    );
    return h.div
      .attr("data-disabled", present(out))
      .pipe(css(pane))
      .children(
        h.table
          .attrs({ role: "grid", "aria-label": label, "aria-rowcount": String(rows.length + 1) })
          .pipe(css(table))
          .children(
            h.colgroup.children(
              trackColumns.map((column) =>
                h.col.key(column).attr("style", `width: ${widths[column]}`),
              ),
            ),
            h.thead.children(
              h.tr.children(
                trackColumns.map((column) => {
                  const stands = sortOf(sort, column);
                  return h.th
                    .key(column)
                    .attrs({ scope: "col", "aria-sort": stands })
                    .pipe(css(head))
                    .children(
                      h.button
                        .attrs({ type: "button", title: `Order by ${column.toLowerCase()}` })
                        .attr("data-sorted", present(stands !== "none"))
                        .attr("disabled", present(out))
                        .on("click", TrackTableEvent.Sorted({ column }))
                        .pipe(css(heading))
                        .children(
                          h.span.children(column),
                          h.span.attrs({ "aria-hidden": "true" }).children(arrow[stands]),
                        ),
                    );
                }),
              ),
            ),
            h.tbody
              .onMount(LineFocus().pipe(Mount.map((id) => TrackTableEvent.Selected({ id }))))
              .children(
                Arr.match(rows, {
                  onEmpty: () => [
                    h.tr.key("empty").children(
                      h.td
                        .attrs({ colspan: String(trackColumns.length) })
                        .pipe(css(note))
                        .children(empty),
                    ),
                  ],
                  onNonEmpty: (some) =>
                    some.map((row) =>
                      h.tr
                        .key(row.id)
                        .attrs({
                          "data-id": row.id,
                          "aria-selected": spelled(selected === row.id),
                          tabindex: Bool.match(stop === row.id && !out, {
                            onTrue: () => "0",
                            onFalse: () => "-1",
                          }),
                        })
                        .attr("aria-current", marked(current === row.id))
                        .on("click", () => unless(out, TrackTableEvent.Selected({ id: row.id })))
                        .on("dblclick", () => unless(out, TrackTableEvent.Chosen({ id: row.id })))
                        .on("keydown", ({ key }) =>
                          entering(key, unless(out, TrackTableEvent.Chosen({ id: row.id }))),
                        )
                        .pipe(css(line))
                        .children(
                          trackColumns.map((column) => {
                            const text = shown(row, column) ?? "";
                            return h.td
                              .key(column)
                              .attrs({ title: text })
                              .pipe(css(cellOf(column)))
                              .children(
                                column === "Title" &&
                                  h.span
                                    .attrs({ "aria-hidden": "true" })
                                    .pipe(css(mark))
                                    .children(sign(current === row.id)),
                                column === "Title" && pictured === true && thumbOf(h, row),
                                text,
                              );
                          }),
                        ),
                    ),
                }),
              ),
          ),
      );
  },
});
