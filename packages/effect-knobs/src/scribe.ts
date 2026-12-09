import type { Html } from "effect/ui/html";
import { Style } from "@pleat/core";
import { css } from "@pleat/ui";

import { forced } from "./skin.ts";

// A bit: a line scribed into a panel and filled with its ink, faintly, to mark out an area
// or divide one. It says nothing and does nothing when touched.

/** The kinds of scribed line: round its host's edge, or a rule across it or down it. */
export const scribeKinds = ["Outline", "Across", "Down"] as const;
export type ScribeKind = (typeof scribeKinds)[number];

const line = Style.make({ display: "block", flex: "none", pointerEvents: "none" });
// Drawn in a faint share of the text colour, which on a panel is the panel's ink.
const ink = "color-mix(in srgb, currentColor 14%, transparent)";
const kinds: Readonly<Record<ScribeKind, Style.Style>> = {
  // Just outside its host's edge, following its corners. Its host must be positioned.
  // With colours forced it goes, as its host's own shading does.
  Outline: line.pipe(
    Style.merge(
      Style.make({
        position: "absolute",
        inset: "0",
        borderRadius: "inherit",
        boxShadow: `0 0 0 1px ${ink}`,
      }),
    ),
    Style.when(forced, { boxShadow: "none" }),
  ),
  // A rule the width of its host, or the height of it.
  Across: line.pipe(
    Style.merge(Style.make({ width: "100%", height: "1px", background: ink })),
    Style.when(forced, { background: "CanvasText" }),
  ),
  Down: line.pipe(
    Style.merge(
      Style.make({ width: "1px", height: "100%", alignSelf: "stretch", background: ink }),
    ),
    Style.when(forced, { background: "CanvasText" }),
  ),
};

/** A scribed line, as decoration. */
export const Scribe = <M>(h: Html.H<M>, options: { readonly kind: ScribeKind }) =>
  h.span
    .attrs({ "aria-hidden": "true", "data-scribe": options.kind })
    .pipe(css(kinds[options.kind]));
