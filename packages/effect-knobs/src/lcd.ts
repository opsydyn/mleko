import type { Html } from "effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool, Match, Option } from "effect";

import { given } from "./decide.ts";

import { forced, tokens } from "./skin.ts";
import { recess } from "./bezel.ts";

// A segment display, drawn rather than typeset: seven bars per digit, each either lit
// or left as the faint ghost an unlit LCD segment shows. Segments are lettered a to g:
// top, upper right, lower right, bottom, lower left, upper left, middle.
const glyphs: Readonly<Record<string, string>> = {
  "0": "abcdef",
  "1": "bc",
  "2": "abdeg",
  "3": "abcdg",
  "4": "bcfg",
  "5": "acdfg",
  "6": "acdefg",
  "7": "abc",
  "8": "abcdefg",
  "9": "abcdfg",
  "-": "g",
  _: "d",
  " ": "",
  // The letters seven segments can make legibly. Some only work in one case.
  A: "abcefg",
  B: "cdefg",
  C: "adef",
  D: "bcdeg",
  E: "adefg",
  F: "aefg",
  G: "acdef",
  H: "bcefg",
  I: "ef",
  J: "bcde",
  L: "def",
  N: "ceg",
  O: "cdeg",
  P: "abefg",
  Q: "abcfg",
  R: "eg",
  S: "acdfg",
  T: "defg",
  U: "bcdef",
  Y: "bcdfg",
};

/** The segments `character` lights, or none for one a segment display cannot draw. */
export const glyph = (character: string): string => glyphs[character.toUpperCase()] ?? "";

export type Cell =
  | { readonly kind: "Digit"; readonly lit: string }
  | { readonly kind: "Dot" }
  | { readonly kind: "Colon" };

const cellOf = (character: string): Cell =>
  Match.value(character).pipe(
    Match.when(".", (): Cell => ({ kind: "Dot" })),
    Match.when(":", (): Cell => ({ kind: "Colon" })),
    Match.orElse((): Cell => ({ kind: "Digit", lit: glyph(character) })),
  );

/**
 * The cells that show `value`. A point or colon takes a narrow cell of its own. With
 * `digits`, the value is padded on the left to that many digit cells, so a readout
 * keeps its width as the value changes.
 */
export function cells(value: string, digits = 0): ReadonlyArray<Cell> {
  const shown = [...value].map(cellOf);
  const count = shown.filter((cell) => cell.kind === "Digit").length;
  const blank: Cell = { kind: "Digit", lit: "" };
  return [...Array.from({ length: Math.max(0, digits - count) }, () => blank), ...shown];
}

// Each segment as a path in a 10 by 18 box.
const segments: ReadonlyArray<readonly [string, string]> = [
  ["a", "M1.9 .2H8.1L9 1 8.1 1.8H1.9L1 1Z"],
  ["b", "M8.2 1.9 9 1.1 9.8 1.9V8.1L9 8.9 8.2 8.1Z"],
  ["c", "M8.2 9.9 9 9.1 9.8 9.9V16.1L9 16.9 8.2 16.1Z"],
  ["d", "M1.9 16.2H8.1L9 17 8.1 17.8H1.9L1 17Z"],
  ["e", "M.2 9.9 1 9.1 1.8 9.9V16.1L1 16.9 .2 16.1Z"],
  ["f", "M.2 1.9 1 1.1 1.8 1.9V8.1L1 8.9 .2 8.1Z"],
  ["g", "M1.9 8.2H8.1L9 9 8.1 9.8H1.9L1 9Z"],
];

// The ink is the caller's colour if given, otherwise the current material's accent.
const ink = Var.string("lcd-ink", { fallback: `${tokens.accent}` });

// The pane sits in the same recess as every other gauge.
const pane = recess.pipe(
  Style.merge(
    Style.make({
      display: "flex",
      // One row, always. A pane that wrapped when a value grew would change height and
      // shove whatever sits below it; give each readout `digits` so its width is fixed too.
      flexWrap: "nowrap",
      justifyContent: "space-between",
      alignItems: "flex-end",
      overflow: "hidden",
      padding: "10px 14px",
      color: ink,
      fontFamily: "ui-monospace, monospace",
    }),
  ),
);
// Every size in the pane is so many of this. It is a pixel, unless the pane is fitted to
// its width, when it is whatever share of one the pane has room for.
const unit1 = Var.string("lcd-unit", { fallback: "1px" });
const of = (count: number) => `calc(${count} * ${unit1})`;
// A fitted pane measures itself, so its readouts can be sized from the width it is given.
const fitted = Style.make({ containerType: "inline-size" });
const readout = Style.make({
  display: "grid",
  gap: "5px",
  justifyItems: "start",
  flex: "none",
}).pipe(Style.when(When.not(When.firstChild), { marginLeft: of(12) }));
const caption = Style.make({
  fontSize: of(9),
  lineHeight: "1",
  letterSpacing: "0.14em",
  textTransform: "uppercase",
  opacity: "0.75",
});
const row = Style.make({ display: "flex", alignItems: "flex-end", gap: "0.35em" });
const digits = Style.make({
  display: "flex",
  gap: "0.12em",
  // Lit segments bleed a little light, and real displays lean.
  filter: `drop-shadow(0 0 3px color-mix(in srgb, ${ink} 65%, transparent))`,
  transform: "skewX(-5deg)",
}).pipe(Style.when(forced, { filter: "none" }));
const cell = Style.make({ display: "block", width: "auto", overflow: "visible" });
const sizes = {
  Large: Style.make({ fontSize: of(30) }),
  Small: Style.make({ fontSize: of(16) }),
};
const tall = Style.make({ height: "1em" });
// A drawing keeps its own colours when the user's are forced, and a display's ink is made
// for dark glass: its lit segments take the text colour, and the dark ones are not drawn.
const lit = Style.make({ fill: ink }).pipe(Style.when(forced, { fill: "CanvasText" }));
const ghost = Style.make({ fill: ink, opacity: "0.08" }).pipe(
  Style.when(forced, { display: "none" }),
);
const unit = Style.make({ fontSize: of(10), lineHeight: "1", letterSpacing: "0.08em" });

// With annunciators, the pane stacks its readouts over them; the readouts keep their one row.
const stacked = Style.make({ flexDirection: "column", alignItems: "stretch", gap: of(6) });
const line = Style.make({
  display: "flex",
  flexWrap: "nowrap",
  justifyContent: "space-between",
  alignItems: "flex-end",
});
// Annunciators are printed on the glass, as a real display's are: lit in the segments' ink, or
// the faint print an unlit one still shows. The row keeps its height with nothing lit, and
// the words keep the case they are given: "44.1k" and "24bit" are printed so.
const annunciatorRow = Style.make({
  display: "flex",
  flexWrap: "nowrap",
  gap: of(7),
  height: of(9),
  fontSize: of(8),
  lineHeight: "1",
  letterSpacing: "0.1em",
  whiteSpace: "nowrap",
});
const annunciatorLit = Style.make({
  textShadow: `0 0 3px color-mix(in srgb, ${ink} 65%, transparent)`,
}).pipe(Style.when(forced, { textShadow: "none" }));
const annunciatorUnlit = Style.make({ opacity: "0.16" }).pipe(Style.when(forced, { opacity: "1" }));

export interface Readout {
  /** What the value is, e.g. "BPM". */
  readonly caption: string;
  /** What to show. Digits, a minus, a point, a colon and the letters segments can make. */
  readonly value: string;
  /** Shown small after the value, e.g. "%". */
  readonly unit?: string;
  /** A fixed number of digit cells, so the readout keeps its width. */
  readonly digits?: number;
  readonly size?: "Large" | "Small";
}

/**
 * An annunciator: a word printed on the display's glass, lit or not, e.g. "24bit". A real
 * display's are fixed in place; here the caller keeps their number fixed, so the pane keeps
 * its shape.
 */
export interface Annunciator {
  readonly text: string;
  readonly lit: boolean;
}

// One bar of a digit: lit, or the ghost of itself that an unlit segment still shows.
const bar = <M>(h: Html.H<M>, bars: string, name: string, path: string) =>
  Bool.match(bars.includes(name), {
    onTrue: () => h.path.key(name).attrs({ d: path, "data-lit": "" }).pipe(css(lit)),
    onFalse: () => h.path.key(name).attr("d", path).pipe(css(ghost)),
  });
const digitCell = <M>(h: Html.H<M>, bars: string, at: number) =>
  h.svg
    .key(`${at}`)
    .attr("viewBox", "0 0 10 18")
    .pipe(css(cell, tall))
    .children(segments.map(([name, path]) => bar(h, bars, name, path)));
const point = <M>(h: Html.H<M>, key: string, cy: string) =>
  h.circle.key(key).attrs({ cx: "1.5", cy, r: "1" }).pipe(css(lit));
// A point sits on the baseline; a colon is a pair, one above the other.
const points = <M>(h: Html.H<M>, kind: "Dot" | "Colon") =>
  Match.value(kind).pipe(
    Match.when("Dot", () => [point(h, "point", "16.9")]),
    Match.when("Colon", () => [point(h, "upper", "6"), point(h, "lower", "12")]),
    Match.exhaustive,
  );
const markCell = <M>(h: Html.H<M>, kind: "Dot" | "Colon", at: number) =>
  h.svg.key(`${at}`).attr("viewBox", "0 0 3 18").pipe(css(cell, tall)).children(points(h, kind));
const drawn = <M>(h: Html.H<M>, shown: Cell, at: number) =>
  Match.value(shown).pipe(
    Match.when({ kind: "Digit" }, ({ lit: bars }) => digitCell(h, bars, at)),
    Match.orElse(({ kind }) => markCell(h, kind, at)),
  );

const readoutsOf = <M>(h: Html.H<M>, readouts: ReadonlyArray<Readout>) =>
  readouts.map((item, index) =>
    h.div
      .key(`${index}`)
      .attrs({
        role: "img",
        "aria-label": [item.caption, item.value, item.unit].filter(Boolean).join(" "),
      })
      .pipe(css(readout))
      .children(
        h.span.attr("aria-hidden", "true").pipe(css(caption)).children(item.caption),
        h.div
          .attr("aria-hidden", "true")
          .pipe(css(row, sizes[item.size ?? "Small"]))
          .children(
            h.div
              .pipe(css(digits))
              .children(cells(item.value, item.digits).map((shown, at) => drawn(h, shown, at))),
            item.unit !== undefined && h.span.pipe(css(unit)).children(item.unit),
          ),
      ),
  );

const annunciatorsOf = <M>(
  h: Html.H<M>,
  annunciators: { readonly label: string; readonly items: ReadonlyArray<Annunciator> },
) =>
  h.div
    .key("annunciators")
    .attrs({ role: "img", "aria-label": annunciators.label })
    .pipe(css(annunciatorRow))
    .children(
      annunciators.items.map((item, index) =>
        Bool.match(item.lit, {
          onTrue: () =>
            h.span
              .key(`${index}`)
              .attrs({ "aria-hidden": "true", "data-lit": "" })
              .pipe(css(annunciatorLit))
              .children(item.text),
          onFalse: () =>
            h.span
              .key(`${index}`)
              .attr("aria-hidden", "true")
              .pipe(css(annunciatorUnlit))
              .children(item.text),
        }),
      ),
    );

/**
 * An LCD pane: a row of readouts, each a caption over a value in lit segments, and,
 * where given, a row of annunciators under them. It only displays. Each readout is one
 * image to a screen reader, named in words, and so is the row of annunciators.
 */
export const Lcd = <M>(
  h: Html.H<M>,
  options: {
    /** What the pane as a whole shows, e.g. "Deck A". */
    readonly label: string;
    readonly readouts: ReadonlyArray<Readout>;
    /** The colour of the lit segments, as any CSS colour. */
    readonly ink?: string | undefined;
    /**
     * The width in pixels at which the readouts are full size. Given this, a pane
     * narrower than that shows smaller digits rather than cutting its last readout off.
     * The pane then takes the width its surroundings give it, so give it one.
     */
    readonly fit?: number | undefined;
    /**
     * Annunciators printed under the readouts, each lit or not, as a CD player's display
     * says "24bit" or "DIRECT". `label` says in words what the lit ones mean, for a screen
     * reader, since the annunciators themselves are shorthand.
     */
    readonly annunciators?:
      | { readonly label: string; readonly items: ReadonlyArray<Annunciator> }
      | undefined;
  },
) =>
  h.div
    .attrs({ role: "group", "aria-label": options.label })
    .pipe(
      css(
        pane,
        given(options.annunciators, () => stacked),
        given(options.ink, (colour) => Var.bind(ink, colour)),
        given(options.fit, () => fitted),
        // The pane's padding is no part of the room its readouts have.
        given(options.fit, (width) => Var.bind(unit1, `min(1px, calc(100cqi / ${width - 28}))`)),
      ),
    )
    .children(
      Option.match(Option.fromUndefinedOr(options.annunciators), {
        onNone: () => readoutsOf(h, options.readouts),
        onSome: (annunciators) => [
          h.div.key("readouts").pipe(css(line)).children(readoutsOf(h, options.readouts)),
          annunciatorsOf(h, annunciators),
        ],
      }),
    );
