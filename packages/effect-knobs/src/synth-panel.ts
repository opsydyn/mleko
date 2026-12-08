import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool, Number as Num } from "effect";

import { given } from "./decide.ts";
import { forced } from "./skin.ts";
import { faces, Panel, surface, type Colourway, type Finish } from "./surface.ts";

// A module's face in the common 3U modular format: 128.5 mm tall, a whole number of 5.08 mm
// units wide, screwed to the rack's rails at its top and bottom. Everything on it is sized
// from the unit width, so a module drawn small is the same module, smaller. Between its
// title strip and its bottom screws it is a container, so the caller's controls can size
// themselves in container units to the room they have. The title strip is where the rack
// picks the module up; the controls below belong to themselves.

const unitMm = 5.08;
const heightMm = 128.5;
// Twice the 84 units of a row in a 19-inch rack: as wide as any one panel is made.
const widest = 168;

/** A width as a panel is cut: a whole number of units, at least one. */
export const panelUnits = (width: number) =>
  Num.clamp(
    Math.round(Bool.match(Number.isFinite(width), { onTrue: () => width, onFalse: () => 1 })),
    {
      minimum: 1,
      maximum: widest,
    },
  );

// The title's full size, and how far across one of its capitals reaches, spacing and all,
// as a share of that size: measured in Chrome on the engraved face at up to 0.85, for a
// wide M, with some to spare. The panel's edge takes a little room as well as its margin.
const titleMm = 4.2;
const advance = 0.92;
const sideMm = 1.6;
const edgeMm = 0.4;

/**
 * How tall the title prints, in millimetres: its full size where there is room, and
 * smaller on a panel too narrow for it, as a narrow module prints its name.
 */
export const titleSize = (title: string, width: number) =>
  Math.min(
    titleMm,
    (panelUnits(width) * unitMm - (sideMm + edgeMm) * 2) /
      (Math.max(1, Array.from(title).length) * advance),
  );

export type Edge = "Top" | "Bottom";
export type Side = "Left" | "Right";

/** A screw in the rail: which corner it is in, and how far its cross is turned, 0 to 90°. */
export interface Screw {
  readonly edge: Edge;
  readonly side: Side;
  readonly turn: number;
}

// The narrowest panel with room for a screw on each side.
const fourScrews = 10;
// Screws driven home by hand stop where the thread does: each at its own angle, but the
// same one every time the module is drawn. The angles come from the module's title.
const hashOf = (text: string) =>
  Array.from(text).reduce(
    (hash, char) => Math.imul(hash ^ char.charCodeAt(0), 16777619),
    2166136261,
  );
// Steps that never bring two of a panel's four screws to the same angle.
const spread = [0, 31, 58, 17] as const;
const corners: ReadonlyArray<readonly [Edge, Side]> = [
  ["Top", "Left"],
  ["Bottom", "Left"],
  ["Top", "Right"],
  ["Bottom", "Right"],
];

/** Where a module's screws go, and how each is turned: two on a narrow panel, four on a wide one. */
export const screwsFor = (title: string, width: number): ReadonlyArray<Screw> => {
  const base = (hashOf(title) >>> 0) % 90;
  const count = Bool.match(panelUnits(width) >= fourScrews, { onTrue: () => 4, onFalse: () => 2 });
  return corners.slice(0, count).map(([edge, side], i) => ({
    edge,
    side,
    turn: (base + spread[i]!) % 90,
  }));
};

/** How wide one unit is drawn. A rack sets it to fit its rows; 15px if nothing does. */
export const rackUnit = Var.string("rack-unit", { fallback: "15px" });
// Lengths on the face, given in millimetres, drawn from the unit width so they scale with
// it. Container units would not do: the face's own are its parent's, and inside it they
// measure the room between the strip and the screws, which is the caller's to use.
const mm = (value: number) => `calc(${Math.round((value / unitMm) * 1000) / 1000} * ${rackUnit})`;
const turn = Var.string("screw-turn", { fallback: "0deg" });
// Legends printed on it scale with it, and may print smaller than on a desk's panel.
const legendUnit = Var.string("surface-legend-unit", { fallback: "1px" });
const legendFloor = Var.string("surface-legend-floor", { fallback: "9px" });
const across = Var.string("screw-across", { fallback: mm(7.5) });

const face = Style.make({
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  flexShrink: "0",
  containerType: "size",
  height: "auto",
  // Room for the screws above and below; the controls fill what is between.
  padding: `${mm(8)} ${mm(sideMm)} ${mm(9)}`,
  gap: mm(3),
  // A punched aluminium panel: the edge only just broken, not rounded off.
  borderRadius: mm(0.6),
  boxShadow:
    "inset 0 1px 0 rgb(255 255 255 / 0.14), inset 1px 0 0 rgb(255 255 255 / 0.05), inset -1px 0 0 rgb(0 0 0 / 0.35), inset 0 -1px 0 rgb(0 0 0 / 0.5), 0 2px 3px -1px rgb(0 0 0 / 0.7)",
}).pipe(Style.when(forced, { boxShadow: "none" }));

// The strip along the top that a module is picked up by.
const strip = Style.make({
  display: "grid",
  justifyItems: "center",
  gap: mm(0.8),
  textAlign: "center",
  userSelect: "none",
});
const holdable = Style.make({ cursor: "grab" });
const title = Style.make({
  fontFamily: faces.engraved,
  fontWeight: "600",
  lineHeight: "1",
  letterSpacing: "0.12em",
  textTransform: "uppercase",
  color: surface.ink,
  // Sized to fit, so it never wraps; should a face print wider than measured, it is
  // cut at the panel's edge rather than spilling over the next module.
  maxWidth: "100%",
  overflow: "hidden",
  textOverflow: "clip",
  whiteSpace: "nowrap",
});
const subtitle = Style.make({
  fontFamily: faces.engraved,
  fontSize: mm(2.6),
  lineHeight: "1.1",
  letterSpacing: "0.08em",
  color: surface.inkDim,
}).pipe(Style.when(forced, { color: "CanvasText" }));

// An M3 pan head in the rail's hole: lit from above, its cross recess turned as it was left.
const screw = Style.make({
  position: "absolute",
  width: mm(5.4),
  height: mm(5.4),
  marginLeft: mm(-2.7),
  marginTop: mm(-2.7),
  borderRadius: "50%",
  pointerEvents: "none",
  background:
    "radial-gradient(circle at 38% 28%, #fbfbf8 0, #d3d5d6 22%, #9a9ea2 55%, #5d6165 82%, #3c3f42 100%)",
  boxShadow:
    "0 0 0 0.5px rgb(0 0 0 / 0.55), 0 0.6px 1px rgb(0 0 0 / 0.6), 0 1.5px 2.5px -0.5px rgb(0 0 0 / 0.45)",
}).pipe(
  Style.when(When.after, {
    content: '""',
    position: "absolute",
    inset: "22%",
    transform: `rotate(${turn})`,
    // Two slots crossing, cut into the head, with a lit lower lip on each.
    background: [
      "linear-gradient(0deg, transparent 40%, #2a2c2f 40%, #1a1b1d 55%, #8d9195 60%, transparent 60%)",
      "linear-gradient(90deg, transparent 40%, #2a2c2f 40%, #1a1b1d 55%, #8d9195 60%, transparent 60%)",
    ].join(", "),
    borderRadius: "12%",
  }),
  // In forced colours a ring and its cross, drawn in the text colour.
  // Drawn in system colours alone, so the browser may keep the cross's gradients.
  Style.when(forced, {
    forcedColorAdjust: "none",
    boxSizing: "border-box",
    background: "Canvas",
    border: "1px solid CanvasText",
    boxShadow: "none",
  }),
  Style.when(When.all(forced, When.after), {
    background: [
      "linear-gradient(0deg, transparent 44%, CanvasText 44% 56%, transparent 56%)",
      "linear-gradient(90deg, transparent 44%, CanvasText 44% 56%, transparent 56%)",
    ].join(", "),
  }),
);
const edges: Readonly<Record<Edge, Style.Style>> = {
  Top: Style.make({ top: mm(3) }),
  Bottom: Style.make({ bottom: mm(3), marginTop: "0", marginBottom: mm(-2.7) }),
};
const sides: Readonly<Record<Side, Style.Style>> = {
  Left: Style.make({ left: across }),
  Right: Style.make({ right: across, marginLeft: "0", marginRight: mm(-2.7) }),
};

const screwOf = <M>(h: Html.H<M>, at: Screw, i: number) =>
  h.span
    .key(`screw-${i}`)
    .attrs({ "aria-hidden": "true", "data-screw": "" })
    .pipe(css(screw, edges[at.edge], sides[at.side], Var.bind(turn, `${at.turn}deg`)));

/**
 * A module's face: its title strip, its screws, and whatever controls and ports the caller
 * puts on it. It keeps no state. `grip`, if given, sits in the title strip: the rack's move
 * key, as the strip is the only place a module is picked up. Name it for the module, as
 * the title is what a screen reader calls the whole face.
 */
export const SynthPanel = <M>(
  h: Html.H<M>,
  options: {
    readonly title: string;
    /** Printed small under the title, e.g. "24 dB ladder". */
    readonly subtitle?: string | undefined;
    /** In units of 5.08 mm. */
    readonly width: number;
    readonly finish?: Finish | undefined;
    readonly colourway?: Colourway | undefined;
    /** Screwed to the rails, as it is unless told otherwise. */
    readonly screws?: boolean | undefined;
    readonly grip?: View.Children<M>[number] | undefined;
  },
) => {
  const units = panelUnits(options.width);
  const screwed = Bool.match(options.screws ?? true, {
    onTrue: () => screwsFor(options.title, units),
    onFalse: () => [],
  });
  return Panel(h, {
    label: options.title,
    finish: options.finish,
    colourway: options.colourway,
  })
    .attr("data-units", String(units))
    .pipe(
      css(
        face,
        Style.make({
          width: `calc(${units} * ${rackUnit})`,
          aspectRatio: `${Math.round(units * unitMm * 100) / 100} / ${heightMm}`,
        }),
        // A panel narrower than its screws' inset keeps them on its middle line.
        Var.bind(across, `min(${mm(7.5)}, 50%)`),
        Var.bind(legendUnit, mm(0.42)),
        Var.bind(legendFloor, "6px"),
      ),
    )
    .children(
      ...screwed.map((at, i) => screwOf(h, at, i)),
      h.div
        .key("strip")
        .attr("data-rack-grip", "")
        .pipe(css(strip, options.grip !== undefined && holdable))
        .children(
          // The face is already named for its title, so it is printed and not spoken twice.
          h.span
            .attr("aria-hidden", "true")
            .pipe(css(title, Style.make({ fontSize: mm(titleSize(options.title, units)) })))
            .children(options.title),
          given(options.subtitle, (text) => h.span.pipe(css(subtitle)).children(text)),
          options.grip,
        ),
    );
};
