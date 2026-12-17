import { Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Array as Arr, Boolean as Bool, Match, Option, Queue, Schema, Stream } from "effect";

import { given, present, spelled } from "./decide.ts";
import { recess } from "./bezel.ts";
import { listening } from "./press.ts";
import { faces, tokens } from "./skin.ts";
import { Sleeve, SleeveStatus } from "./sleeve.ts";
import { trackTime } from "./track-table.ts";

// A library's albums on a display as a crate of sleeves: each album its cover, or its
// genre's face where it has none, with its name and who it is by under it. One is picked
// with a press or the arrow keys, and opened with a second press or Enter. Which albums
// it shows, in what order, and which is picked are the caller's.

/** What an album grid reports. An album is named by the id the caller gave it. */
export const AlbumGridEvent = UiSchema.TaggedEnum({
  /** An album was picked: pressed once, or reached with the arrow keys. */
  Selected: { id: Schema.String },
  /** An album was opened: pressed twice, or Enter pressed on it. */
  Chosen: { id: Schema.String },
});
export type AlbumGridEvent = (typeof AlbumGridEvent)["Type"];

const Album = Schema.Struct({
  /** The caller's own name for the album, reported when it is picked or opened. */
  id: Schema.String,
  name: Schema.String,
  /** Who it is by. Left out, it is by various artists. */
  artist: Schema.optionalKey(Schema.String),
  year: Schema.optionalKey(Schema.Number),
  /** The genre its face is drawn for, where it has no picture. */
  genre: Schema.optionalKey(Schema.String),
  tracks: Schema.Number,
  /** How long its tracks run together, in seconds. */
  seconds: Schema.optionalKey(Schema.Number),
  /** The album's cover: anything an `<img>` can load, an object URL included. */
  picture: Schema.optionalKey(Schema.String),
});
export type AlbumTile = typeof Album.Type;

const Props = Schema.Struct({
  /** What the grid is, for assistive technology, e.g. "Albums". */
  label: Schema.String,
  albums: Schema.Array(Album),
  /** Shown in place of the sleeves while there are none, e.g. "No matches". */
  empty: Schema.String,
  /** The album that is picked. */
  selected: Schema.optionalKey(Schema.String),
  /** Out of use: dimmed, and it takes nothing. */
  disabled: Schema.optionalKey(Schema.Boolean),
});

/** What an album by nobody in particular is shown as by. */
export const variousArtists = "Various artists";

/** What is said of an album under its name: its year, its tracks and how long they run. */
export const albumFacts = (album: Pick<AlbumTile, "year" | "tracks" | "seconds">) =>
  [
    given(album.year, String),
    `${album.tracks} ${Bool.match(album.tracks === 1, { onTrue: () => "track", onFalse: () => "tracks" })}`,
    given(album.seconds, trackTime),
  ]
    .filter((part) => part !== undefined)
    .join(" · ");

/** Where each key moves the picked sleeve, given where it is, how many stand in a row, and the last. */
const steps: Readonly<Record<string, (at: number, across: number, last: number) => number>> = {
  ArrowLeft: (at) => at - 1,
  ArrowRight: (at) => at + 1,
  ArrowUp: (at, across) => at - across,
  ArrowDown: (at, across) => at + across,
  Home: () => 0,
  End: (_, __, last) => last,
};

// Moving focus is work on the page itself, so it is done where the sleeves are. The grid
// is told which sleeve now has focus, and reports it as picked.
/** The id of the sleeve that takes focus as the arrow keys, Home and End move it in `node`. */
const tileFocus = (node: HTMLElement) =>
  Stream.callback<string>((queue) =>
    listening(() => {
      const keydown = (event: KeyboardEvent) => {
        const tiles = [...node.querySelectorAll<HTMLElement>("[data-id]")];
        const at = tiles.indexOf(document.activeElement as HTMLElement);
        const plain = !(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey);
        // As many stand in a row as stand level with the first.
        const across = Math.max(
          1,
          tiles.filter((tile) => tile.offsetTop === tiles[0]?.offsetTop).length,
        );
        const to = Option.liftPredicate(at, (index) => index >= 0 && plain).pipe(
          Option.flatMap((index) =>
            Option.map(Option.fromUndefinedOr(steps[event.key]), (step) =>
              step(index, across, tiles.length - 1),
            ),
          ),
          Option.filter((index) => index >= 0 && index < tiles.length),
          Option.flatMapNullishOr((index) => tiles[index]),
        );
        return Option.map(to, (tile) => {
          // The arrows belong to the grid here, not to the page's scrolling.
          event.preventDefault();
          tile.focus();
          return Queue.offerUnsafe(queue, tile.dataset["id"] ?? "");
        });
      };
      node.addEventListener("keydown", keydown);
      return () => node.removeEventListener("keydown", keydown);
    }),
  );
export const TileFocus = Mount.makeStream("AlbumGridTileFocus", {}, tileFocus);

const ink = Var.string("album-grid-ink", { fallback: `${tokens.accent}` });
const off = When.data("disabled");

const pane = recess.pipe(
  Style.merge(
    Style.make({
      display: "block",
      minWidth: "0",
      minHeight: "0",
      height: "100%",
      overflow: "auto",
      padding: "10px",
      color: ink,
      fontFamily: faces.display,
    }),
  ),
  Style.when(off, { opacity: "0.45" }),
);
const crate = Style.make({
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))",
  gap: "10px",
  margin: "0",
  padding: "0",
  listStyle: "none",
});
const picked = When.aria("selected", "true");
const tile = Style.make({
  display: "flex",
  flexDirection: "column",
  gap: "4px",
  minWidth: "0",
  padding: "5px",
  borderRadius: "4px",
  cursor: "pointer",
  outline: "none",
  boxShadow: "inset 0 0 0 1px transparent",
}).pipe(
  Style.when(When.hover, { background: "rgb(255 255 255 / 0.05)" }),
  // The picked sleeve is lit round its edge, as the picked line of a table is lit.
  Style.when(picked, {
    background: `color-mix(in srgb, ${ink} 16%, transparent)`,
    boxShadow: `inset 0 0 0 1px ${ink}`,
  }),
  Style.when(When.focusVisible, { outline: `2px solid ${tokens.accent}`, outlineOffset: "1px" }),
);
const square = Style.make({ display: "block", width: "100%", aspectRatio: "1" });
const words = Style.make({
  overflow: "hidden",
  whiteSpace: "nowrap",
  textOverflow: "ellipsis",
  fontSize: "12px",
  lineHeight: "1.3",
  letterSpacing: "0.02em",
});
const named = words.pipe(
  Style.merge(Style.make({ textShadow: `0 0 6px color-mix(in srgb, ${ink} 45%, transparent)` })),
);
const by = words.pipe(Style.merge(Style.make({ fontSize: "11px", opacity: "0.65" })));
const note = Style.make({ padding: "18px 12px", fontSize: "12px", opacity: "0.75" });

/** `message`, or nothing while the grid is out of use. */
const unless = <M>(out: boolean, message: M) =>
  Bool.match(out, { onTrue: () => undefined, onFalse: () => message });
/** `message` for Enter, and nothing for any other key. */
const entering = <M>(key: string, message: M) =>
  Match.value(key).pipe(
    Match.when("Enter", () => message),
    Match.orElse(() => undefined),
  );

/** What an album says under `key`, as a sleeve's tags take it: left out where it says nothing. */
const said = <K extends string>(key: K, value: string | undefined) =>
  Option.match(Option.fromUndefinedOr(value), {
    onNone: () => ({}),
    onSome: (known) => ({ [key]: known }) as Readonly<Record<K, string>>,
  });

/** An album's sleeve: its cover, or the face drawn for its genre. Its words are under it. */
const sleeveOf = <M>(h: Html.H<M>, album: AlbumTile) =>
  h.span
    .attrs({ "aria-hidden": "true", "data-part": "art" })
    .pipe(css(square))
    .children(
      Sleeve(h, {
        // A sleeve remembers what became of its picture, so each album has its own.
        key: `art:${album.id}`,
        props: {
          label: "Cover",
          layout: "Cover",
          status: SleeveStatus.Tagged({
            tags: {
              name: album.name,
              ...said("genre", album.genre),
              ...said("picture", album.picture),
            },
          }),
        },
        onEmit: () => undefined,
      }),
    );

export const AlbumGrid = Html.component({
  name: "AlbumGrid",
  props: Props,
  message: AlbumGridEvent,
  events: AlbumGridEvent,
  model: Schema.Null,
}).make({
  init: () => null,
  // The pick is the caller's, so each event goes straight out.
  update: ($, event) => $.emit(event),
  view: (h) => {
    const { label, albums, empty, selected, disabled } = h.props;
    const out = disabled === true;
    // Tab stops on the picked sleeve, or on the first where none of these is picked.
    const stop = Option.getOrElse(
      Option.map(
        Arr.findFirst(albums, (album) => album.id === selected),
        (album) => album.id,
      ),
      () => albums[0]?.id,
    );
    return h.div
      .attr("data-disabled", present(out))
      .pipe(css(pane))
      .children(
        Arr.match(albums, {
          onEmpty: () => h.p.key("empty").pipe(css(note)).children(empty),
          onNonEmpty: (some) =>
            h.div
              .key("crate")
              .attrs({ role: "listbox", "aria-label": label, "aria-orientation": "horizontal" })
              .onMount(TileFocus().pipe(Mount.map((id) => AlbumGridEvent.Selected({ id }))))
              .pipe(css(crate))
              .children(
                some.map((album) => {
                  const artist = album.artist ?? variousArtists;
                  return h.div
                    .key(album.id)
                    .attrs({
                      role: "option",
                      "data-id": album.id,
                      "aria-label": `${album.name}, ${artist}`,
                      "aria-description": albumFacts(album),
                      "aria-selected": spelled(selected === album.id),
                      tabindex: Bool.match(stop === album.id && !out, {
                        onTrue: () => "0",
                        onFalse: () => "-1",
                      }),
                    })
                    .on("click", () => unless(out, AlbumGridEvent.Selected({ id: album.id })))
                    .on("dblclick", () => unless(out, AlbumGridEvent.Chosen({ id: album.id })))
                    .on("keydown", ({ key }) =>
                      entering(key, unless(out, AlbumGridEvent.Chosen({ id: album.id }))),
                    )
                    .pipe(css(tile))
                    .children(
                      sleeveOf(h, album),
                      h.span.attrs({ title: album.name }).pipe(css(named)).children(album.name),
                      h.span.attrs({ title: artist }).pipe(css(by)).children(artist),
                    );
                }),
              ),
        }),
      );
  },
});
