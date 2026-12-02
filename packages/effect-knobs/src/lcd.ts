import type { Html } from "effect/ui/html";
import { Style, Var } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool, Match } from "effect";

import { given } from "./decide.ts";

import { tokens } from "./skin.ts";
import { recess } from "./surface.ts";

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
      gap: "12px",
      overflow: "hidden",
      padding: "10px 14px",
      color: ink,
      fontFamily: "ui-monospace, monospace",
    }),
  ),
);
const readout = Style.make({ display: "grid", gap: "5px", justifyItems: "start", flex: "none" });
const caption = Style.make({
  fontSize: "9px",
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
});
const cell = Style.make({ display: "block", width: "auto", overflow: "visible" });
const sizes = {
  Large: Style.make({ fontSize: "30px" }),
  Small: Style.make({ fontSize: "16px" }),
};
const tall = Style.make({ height: "1em" });
const lit = Style.make({ fill: ink });
const ghost = Style.make({ fill: ink, opacity: "0.08" });
const unit = Style.make({ fontSize: "10px", lineHeight: "1", letterSpacing: "0.08em" });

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

/**
 * An LCD pane: a row of readouts, each a caption over a value in lit segments. It only
 * displays. Each readout is one image to a screen reader, named in words.
 */
export const Lcd = <M>(
  h: Html.H<M>,
  options: {
    /** What the pane as a whole shows, e.g. "Deck A". */
    readonly label: string;
    readonly readouts: ReadonlyArray<Readout>;
    /** The colour of the lit segments, as any CSS colour. */
    readonly ink?: string | undefined;
  },
) =>
  h.div
    .attrs({ role: "group", "aria-label": options.label })
    .pipe(
      css(
        pane,
        given(options.ink, (colour) => Var.bind(ink, colour)),
      ),
    )
    .children(
      options.readouts.map((item, index) =>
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
      ),
    );
