import type { Html } from "effect/ui/html";
import { Global, Style, Theme, Token, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Option } from "effect";

import { present } from "./decide.ts";

import { faces, forced, matte, tokens as controlTokens } from "./skin.ts";

export { faces };

// Surfaces are what instruments are laid out on: a faceplate, the sections marked out
// on it, and the wells set into it. They nest, and each is a container that takes
// children. One light, from above, falls on all of them, as it does on the controls.

export const surface = Token.make(
  {
    base: Token.color,
    // The panel's colour where the light catches it, and where it falls away.
    lit: Token.color,
    shade: Token.color,
    // Printed legends, and the quieter ink for captions.
    ink: Token.color,
    inkDim: Token.color,
    // The lines a finish leaves in the panel. Lighter panels need darker lines.
    grain: Token.value,
  },
  { prefix: "surface-" },
);

export type Finish = "Brushed" | "Satin" | "Matte";
export type Colourway = "Graphite" | "Cream" | "Teal" | "Signal" | "Ash" | "Silver";
export type Depth = "Raised" | "Flush" | "Sunk";

// A tile of generated noise, as an image. The frequency is across then down, so a low
// first number draws the noise out sideways into brush strokes. The noise is grey at a
// fixed strength, so it speckles a dark panel lighter and a pale one darker. The markup
// is percent-encoded: a style value may not hold an angle bracket.
const noise = (frequency: string, strength: number): string => {
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='256' height='256'>` +
    `<filter id='n' x='0' y='0' width='100%' height='100%'>` +
    `<feTurbulence type='fractalNoise' baseFrequency='${frequency}' numOctaves='2' stitchTiles='stitch'/>` +
    `<feColorMatrix values='1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 0 0 0 0 ${strength}'/>` +
    `</filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
};

// A finish is the grain: long strokes for brushed metal, shorter and fainter ones for
// satin, and an even speckle for a powder coat. Brushed keeps a few ruled lines as well,
// in the panel's own ink, for the deeper scratches a brush leaves.
const grains: Readonly<Record<Finish, string>> = {
  // The brush runs across the panel, so the strokes lie flat.
  Brushed: `${noise("0.006 0.9", 0.13)}, repeating-linear-gradient(0deg, color-mix(in srgb, currentColor 2.5%, transparent) 0 1px, transparent 1px 3px)`,
  Satin: noise("0.04 0.9", 0.07),
  Matte: noise("0.8", 0.05),
};

// A colourway is the panel's colour, its printed ink and the accent its controls light
// in. Graphite is the default; the others look back to studio and flight hardware.
const colourways: Readonly<
  Record<
    Colourway,
    { base: string; lit: string; shade: string; ink: string; inkDim: string; accent: string }
  >
> = {
  Graphite: {
    base: "#1b1d20",
    lit: "#27292d",
    shade: "#111214",
    ink: "#d8d5cc",
    inkDim: "#8d8f8a",
    accent: "#3aa0ff",
  },
  Cream: {
    base: "#e6dfcc",
    lit: "#f3eddd",
    shade: "#cfc6ae",
    ink: "#2a251e",
    inkDim: "#6d6455",
    accent: "#f2681d",
  },
  Teal: {
    base: "#0f3d40",
    lit: "#18585c",
    shade: "#0a2b2d",
    ink: "#f2dca4",
    inkDim: "#9fb8ab",
    accent: "#ffb000",
  },
  Signal: {
    base: "#0d0d0e",
    lit: "#1c1c1e",
    shade: "#050505",
    ink: "#ece9e1",
    inkDim: "#8a8a86",
    accent: "#ff2d2d",
  },
  // Grey moulded plastic, as a small synthesiser is cased in.
  Ash: {
    base: "#9aa0a4",
    lit: "#b3b9bd",
    shade: "#7f858a",
    ink: "#17181a",
    inkDim: "#3f4347",
    accent: "#e23b2e",
  },
  // Bare aluminium, as on the front of a hi-fi amplifier.
  Silver: {
    base: "#cfd1d4",
    lit: "#eceded",
    shade: "#a9acb1",
    ink: "#1a1b1d",
    inkDim: "#575a5f",
    accent: "#ffb000",
  },
};

export const finishAttribute = "data-surface-finish";
export const colourwayAttribute = "data-surface-colourway";

const panelOf = ({ base, lit, shade, ink, inkDim }: (typeof colourways)[Colourway]) => ({
  base,
  lit,
  shade,
  ink,
  inkDim,
});
const themeOf = (colourway: Colourway, finish: Finish) =>
  Theme.make(surface, { ...panelOf(colourways[colourway]), grain: grains[finish] });
// A panel with neither attribute is brushed graphite.
Global.theme(themeOf("Graphite", "Brushed"));
for (const colourway of Object.keys(colourways) as Colourway[]) {
  const { accent } = colourways[colourway];
  const panel = panelOf(colourways[colourway]);
  const selector = `[${colourwayAttribute}="${colourway}"]`;
  Global.theme(Theme.patch(themeOf("Graphite", "Brushed"), surface, panel), { selector });
  // Only the accent is set for the controls, so a material chosen outside the panel
  // still holds inside it.
  Global.theme(Theme.patch(matte, controlTokens, { accent }), { selector });
}
for (const finish of Object.keys(grains) as Finish[]) {
  Global.theme(Theme.patch(themeOf("Graphite", "Brushed"), surface, { grain: grains[finish] }), {
    selector: `[${finishAttribute}="${finish}"]`,
  });
}

// In forced colours the user's colours stand alone, with no grain or sheen under them.
const plain = { backgroundImage: "none", boxShadow: "none" } as const;

const panel = Style.make({
  position: "relative",
  padding: "28px",
  borderRadius: "20px",
  color: surface.ink,
  backgroundColor: surface.base,
  // The grain runs across the panel under a sheen that stays where the light is.
  backgroundImage: `${surface.grain}, linear-gradient(180deg, ${surface.lit}, ${surface.shade})`,
  border: `1px solid color-mix(in srgb, ${surface.lit} 70%, #000000)`,
  boxShadow:
    "inset 0 1px 0 rgb(255 255 255 / 0.1), inset 0 -1px 0 rgb(0 0 0 / 0.45), 0 40px 60px -40px rgb(0 0 0 / 0.9)",
}).pipe(
  Style.when(forced, {
    ...plain,
    backgroundColor: "Canvas",
    color: "CanvasText",
    border: "1px solid CanvasText",
  }),
);

const section = Style.make({ position: "relative", borderRadius: "12px", padding: "16px" }).pipe(
  Style.when(forced, plain),
);
const depths: Readonly<Record<Depth, Style.Style>> = {
  // Stands proud of the panel: a lit top edge, and a shadow thrown below.
  Raised: section.pipe(
    Style.merge(
      Style.make({
        backgroundImage: `linear-gradient(180deg, ${surface.lit}, ${surface.base})`,
        boxShadow:
          "inset 0 1px 0 rgb(255 255 255 / 0.14), inset 0 -1px 0 rgb(0 0 0 / 0.4), 0 10px 18px -10px rgb(0 0 0 / 0.85)",
      }),
    ),
  ),
  // Level with the panel: only a scribed line marks it out.
  Flush: section.pipe(
    Style.merge(
      Style.make({ boxShadow: `0 0 0 1px color-mix(in srgb, ${surface.ink} 14%, transparent)` }),
    ),
  ),
  // Cut into the panel: shadowed under its top edge, lit along its bottom lip.
  Sunk: section.pipe(
    Style.merge(
      Style.make({
        backgroundImage: `linear-gradient(180deg, ${surface.shade}, color-mix(in srgb, ${surface.shade} 70%, ${surface.base}))`,
        boxShadow:
          "inset 0 2px 6px rgb(0 0 0 / 0.7), inset 0 0 0 1px rgb(0 0 0 / 0.35), 0 1px 0 rgb(255 255 255 / 0.08)",
      }),
    ),
  ),
};

// A legend's size is a number of units. A unit is a pixel unless the surface the legend
// is printed on sets `--surface-legend-unit`, as one that scales with its window does.
// No legend is printed under 9px: smaller than that it is a texture, not a word. A surface
// drawn as a scale model of itself, to fit a small window, may lower the floor.
const legendUnit = Var.string("surface-legend-unit", { fallback: "1px" });
const legendFloor = Var.string("surface-legend-floor", { fallback: "9px" });
const legendSize = (units: number) => `max(${legendFloor}, calc(${units} * ${legendUnit}))`;
const legend = Style.make({
  fontFamily: faces.engraved,
  fontSize: legendSize(10),
  lineHeight: "1",
  letterSpacing: "0.14em",
  textTransform: "uppercase",
  color: surface.inkDim,
}).pipe(Style.when(forced, { color: "CanvasText" }));
const legendSizes = {
  Small: Style.make({ fontSize: legendSize(9) }),
  Medium: Style.make({}),
  Large: Style.make({ fontSize: legendSize(12), fontWeight: "600" }),
} as const;
const legendTones = {
  Dim: Style.make({}),
  Ink: Style.make({ color: surface.ink }),
  Accent: Style.make({ color: controlTokens.accent }),
} as const;
const title = legend.pipe(
  Style.merge(Style.make({ display: "block", marginBottom: "12px", color: surface.ink })),
);

/**
 * The recess a gauge sits in: dark glass behind the panel, shadowed under its top edge.
 * The displays use it themselves, and `Inset` gives it to anything else.
 */
export const recess = Style.make({
  borderRadius: "8px",
  background: "linear-gradient(180deg, #0b1211, #050908)",
  boxShadow:
    "inset 0 1px 4px rgb(0 0 0 / 0.9), inset 0 0 0 1px rgb(255 255 255 / 0.04), 0 0.5px 0 rgb(255 255 255 / 0.12)",
});
// The bevel that frames an inset, cut at an angle into the panel round it.
const inset = Style.make({
  position: "relative",
  display: "grid",
  padding: "5px",
  borderRadius: "11px",
  backgroundImage: `linear-gradient(160deg, ${surface.shade}, ${surface.lit})`,
  boxShadow: "inset 0 1px 2px rgb(0 0 0 / 0.6), 0 1px 0 rgb(255 255 255 / 0.08)",
}).pipe(Style.when(forced, { ...plain, border: "1px solid CanvasText" }));
// A pane of glass over the well, catching the light in one corner.
const glazed = Style.make({}).pipe(
  Style.when(When.after, {
    content: '""',
    position: "absolute",
    inset: "5px",
    borderRadius: "8px",
    background:
      "linear-gradient(155deg, rgb(255 255 255 / 0.13), rgb(255 255 255 / 0.02) 28%, transparent 46%)",
    pointerEvents: "none",
  }),
);

/** A faceplate. Its finish and colourway hold for everything laid out on it. */
export const Panel = <M>(
  h: Html.H<M>,
  options: {
    /** What the panel is, for assistive technology, e.g. "Deck A". */
    readonly label: string;
    readonly finish?: Finish | undefined;
    readonly colourway?: Colourway | undefined;
  },
) =>
  h.div
    .attrs({ role: "group", "aria-label": options.label })
    .attr(finishAttribute, options.finish ?? "Brushed")
    .attr(colourwayAttribute, options.colourway ?? "Graphite")
    .pipe(css(panel));

/** An area marked out on a panel: raised from it, level with it, or sunk into it. */
export const Section = <M>(
  h: Html.H<M>,
  options: {
    /** Printed at the top of the section, and its name to assistive technology. */
    readonly title?: string | undefined;
    readonly depth?: Depth | undefined;
  },
) => {
  const box = h.div.pipe(css(depths[options.depth ?? "Flush"]));
  return Option.match(Option.fromUndefinedOr(options.title), {
    onNone: () => box,
    onSome: (text) =>
      box
        .attrs({ role: "group", "aria-label": text })
        .children(h.span.attr("aria-hidden", "true").pipe(css(title)).children(text)),
  });
};

/** A bevelled well for a gauge, so it reads as set behind the panel. */
export const Inset = <M>(h: Html.H<M>, options: { readonly glazed?: boolean | undefined }) =>
  h.div
    .attr("data-surface-inset", "")
    .attr("data-surface-glazed", present(options.glazed === true))
    .pipe(css(inset, options.glazed && glazed));

/**
 * A label printed on the panel. `size` is `Small` for the positions of a switch,
 * `Medium` for a control's caption and `Large` for a section's name. `tone` is the
 * quiet ink unless given: `Ink` is the panel's full ink, and `Accent` the colour its
 * controls light in, for a legend that says something is on.
 */
export const Legend = <M>(
  h: Html.H<M>,
  text: string,
  options: {
    readonly size?: keyof typeof legendSizes | undefined;
    readonly tone?: keyof typeof legendTones | undefined;
  } = {},
) =>
  h.span
    .pipe(css(legend, legendSizes[options.size ?? "Medium"], legendTones[options.tone ?? "Dim"]))
    .children(text);
