import type { Html } from "effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool, Option } from "effect";

import { present } from "./decide.ts";
import { Screw, screwSize, screwTurns, type ScrewKind } from "./screw.ts";
import type { Colourway, Finish } from "./surface.ts";

// Mods are the pieces an instrument is dressed in and that do nothing when touched: the
// covering a cabinet is wrapped in, the grille over its speaker, the trim between the
// two, a badge, and the hardware at its corners. Each is a slot with a few pieces that
// fit it, and a kit is one piece for every slot. The pieces are drawn here from
// gradients and generated pictures. None copies a maker's product, and a badge carries
// the caller's own words.

export const coverings = ["Vinyl", "Moulded", "Laminate", "Shell", "Wood"] as const;
export const grilles = ["Weave", "Mesh", "Vents", "Perforated", "Glass"] as const;
export const trims = ["Piping", "Stripe", "Extrusion", "Cheeks", "Bezel"] as const;
export const letterings = ["Plate", "Print", "Stencil", "Enamel", "Etched"] as const;
export const hardwares = ["Corners", "Screws", "Balls", "Hex"] as const;
// A handle and feet stand outside the cabinet's box, and a kit may have neither.
export const handles = ["None", "Strap", "Bar"] as const;
export const feetKinds = ["None", "Rubber", "Glide"] as const;
export type Covering = (typeof coverings)[number];
export type GrillePattern = (typeof grilles)[number];
export type Trim = (typeof trims)[number];
export type Lettering = (typeof letterings)[number];
export type Hardware = (typeof hardwares)[number];
export type HandleKind = (typeof handles)[number];
export type FeetKind = (typeof feetKinds)[number];

export const kitNames = [
  "Stack",
  "RhythmBox",
  "FlightCase",
  "MonoSynth",
  "TapeEcho",
  "HiFi",
] as const;
export type Kit = (typeof kitNames)[number];

/** One piece for every slot, and the panel that suits them. */
export interface KitPieces {
  readonly covering: Covering;
  readonly grille: GrillePattern;
  readonly trim: Trim;
  readonly lettering: Lettering;
  readonly hardware: Hardware;
  readonly handle: HandleKind;
  readonly feet: FeetKind;
  readonly colourway: Colourway;
  readonly finish: Finish;
}

export const kits: Readonly<Record<Kit, KitPieces>> = {
  // A guitar amplifier: pebbled vinyl, woven cloth, a bead of gold piping.
  Stack: {
    covering: "Vinyl",
    grille: "Weave",
    trim: "Piping",
    lettering: "Plate",
    hardware: "Corners",
    handle: "Strap",
    feet: "Rubber",
    colourway: "Cream",
    finish: "Brushed",
  },
  // A drum machine: moulded plastic, cooling slots, one orange rule and a grey lip.
  RhythmBox: {
    covering: "Moulded",
    grille: "Vents",
    trim: "Stripe",
    lettering: "Print",
    hardware: "Screws",
    handle: "None",
    feet: "Rubber",
    colourway: "Graphite",
    finish: "Matte",
  },
  // A road case: black laminate in aluminium edging, with ball corners.
  FlightCase: {
    covering: "Laminate",
    grille: "Perforated",
    trim: "Extrusion",
    lettering: "Stencil",
    hardware: "Balls",
    handle: "Bar",
    feet: "None",
    colourway: "Signal",
    finish: "Satin",
  },
  // A small synthesiser: a grey plastic shell between two wooden end cheeks.
  MonoSynth: {
    covering: "Shell",
    grille: "Vents",
    trim: "Cheeks",
    lettering: "Print",
    hardware: "Screws",
    handle: "None",
    feet: "Rubber",
    colourway: "Ash",
    finish: "Matte",
  },
  // A tape echo: a vinyl-covered box, a green panel, cream enamel lettering.
  TapeEcho: {
    covering: "Vinyl",
    grille: "Perforated",
    trim: "Bezel",
    lettering: "Enamel",
    hardware: "Corners",
    handle: "Strap",
    feet: "Rubber",
    colourway: "Teal",
    finish: "Satin",
  },
  // Hi-fi separates: a walnut sleeve, an aluminium front, a window of smoked glass.
  HiFi: {
    covering: "Wood",
    grille: "Glass",
    trim: "Bezel",
    lettering: "Etched",
    hardware: "Hex",
    handle: "None",
    feet: "Glide",
    colourway: "Silver",
    finish: "Brushed",
  },
};

// A generated picture, as an image. The markup is percent-encoded: a style value may
// not hold an angle bracket.
const picture = (width: number, height: number, body: string): string =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}'>${body}</svg>`,
  )}")`;

// Noise raised into bumps and lit from above, for a surface with a texture you could feel.
const pebbled = (frequency: number, height: number, colour: string) =>
  picture(
    160,
    160,
    `<filter id='p' x='0' y='0' width='100%' height='100%'>` +
      `<feTurbulence type='fractalNoise' baseFrequency='${frequency}' numOctaves='2' stitchTiles='stitch'/>` +
      `<feDiffuseLighting surfaceScale='${height}' lighting-color='${colour}'>` +
      `<feDistantLight azimuth='270' elevation='58'/></feDiffuseLighting></filter>` +
      `<rect width='100%' height='100%' filter='url(#p)'/>`,
  );

// Noise drawn out along the grain and coloured as timber. The frequency is across then
// down, so a low first number runs the grain sideways.
const timber = (frequency: string) =>
  picture(
    200,
    200,
    `<filter id='w' x='0' y='0' width='100%' height='100%'>` +
      `<feTurbulence type='fractalNoise' baseFrequency='${frequency}' numOctaves='3' seed='7' stitchTiles='stitch'/>` +
      `<feColorMatrix values='0 0 0 .62 .12 0 0 0 .4 .06 0 0 0 .2 .02 0 0 0 0 1'/></filter>` +
      `<rect width='100%' height='100%' filter='url(#w)'/>`,
  );

const cabinet = Style.make({
  position: "relative",
  display: "grid",
  gap: "12px",
  padding: "22px",
  // Its own stacking context, so the trim and hardware stay inside it.
  isolation: "isolate",
});
// The trim and the hardware each lie over the cabinet without taking the pointer.
const overlay = {
  content: '""',
  position: "absolute",
  pointerEvents: "none",
  borderRadius: "inherit",
} as const;

const coveringStyles: Readonly<Record<Covering, Style.Style>> = {
  Vinyl: Style.make({
    borderRadius: "18px",
    backgroundColor: "#151517",
    backgroundImage: `linear-gradient(180deg, rgb(255 255 255 / 0.05), rgb(0 0 0 / 0.3)), ${pebbled(0.42, 1.5, "#34343a")}`,
    boxShadow:
      "inset 0 1px 0 rgb(255 255 255 / 0.1), inset 0 -2px 3px rgb(0 0 0 / 0.6), 0 30px 50px -30px rgb(0 0 0 / 0.9)",
  }),
  Moulded: Style.make({
    borderRadius: "10px",
    backgroundColor: "#1c1d1f",
    backgroundImage: `linear-gradient(180deg, #2b2c2f, #151618), ${pebbled(0.95, 0.5, "#2a2b2e")}`,
    backgroundBlendMode: "soft-light, normal",
    boxShadow:
      "inset 0 1px 0 rgb(255 255 255 / 0.12), inset 0 -1px 0 rgb(0 0 0 / 0.6), 0 24px 40px -26px rgb(0 0 0 / 0.9)",
  }),
  Laminate: Style.make({
    borderRadius: "6px",
    backgroundColor: "#17181a",
    // A fine stipple, pressed into the sheet: a lit dot beside a shadowed one.
    backgroundImage: `linear-gradient(180deg, rgb(255 255 255 / 0.04), rgb(0 0 0 / 0.25)), ${picture(
      6,
      6,
      `<rect width='6' height='6' fill='#17181a'/><circle cx='1.5' cy='1.5' r='1' fill='#2b2d30'/>` +
        `<circle cx='4.5' cy='4.5' r='1' fill='#2b2d30'/><circle cx='2' cy='2' r='.6' fill='#0c0d0e'/>` +
        `<circle cx='5' cy='5' r='.6' fill='#0c0d0e'/>`,
    )}`,
    boxShadow: "0 30px 50px -30px rgb(0 0 0 / 0.9)",
  }),
  // Grey plastic from a mould, with the slight sheen it comes out with.
  Shell: Style.make({
    borderRadius: "8px",
    backgroundColor: "#8b9195",
    backgroundImage: `linear-gradient(180deg, #a9afb3, #767c81), ${pebbled(0.95, 0.5, "#9aa0a4")}`,
    backgroundBlendMode: "soft-light, normal",
    boxShadow:
      "inset 0 1px 0 rgb(255 255 255 / 0.4), inset 0 -1px 0 rgb(0 0 0 / 0.45), 0 24px 40px -26px rgb(0 0 0 / 0.9)",
  }),
  // A walnut sleeve, oiled, with the grain running along it.
  Wood: Style.make({
    borderRadius: "5px",
    backgroundColor: "#5a3a1e",
    backgroundImage: `linear-gradient(180deg, rgb(255 255 255 / 0.1), rgb(0 0 0 / 0.3)), ${timber("0.008 0.22")}`,
    boxShadow:
      "inset 0 1px 0 rgb(255 255 255 / 0.18), inset 0 -2px 3px rgb(0 0 0 / 0.5), 0 30px 50px -30px rgb(0 0 0 / 0.9)",
  }),
};

const trimStyles: Readonly<Record<Trim, Style.Style>> = {
  // A round bead between the covering and what it frames, lit along its top.
  Piping: Style.make({}).pipe(
    Style.when(When.before, {
      ...overlay,
      inset: "11px",
      borderRadius: "10px",
      border: "3px solid",
      borderColor: "#ecd58d #b8963f #7f6322 #b8963f",
      boxShadow:
        "0 0 0 1px rgb(0 0 0 / 0.55), 0 2px 3px rgb(0 0 0 / 0.7), inset 0 0 0 1px rgb(0 0 0 / 0.5)",
    }),
  ),
  // One printed rule under the top edge, and a grey lip along the bottom.
  Stripe: Style.make({}).pipe(
    Style.when(When.before, {
      ...overlay,
      inset: "0",
      backgroundImage:
        "linear-gradient(#f2681d, #f2681d), linear-gradient(180deg, #a3a5a8, #77797d)",
      backgroundRepeat: "no-repeat",
      backgroundPosition: "left 22px top 11px, left 0 bottom 0",
      backgroundSize: "calc(100% - 44px) 2px, 100% 10px",
    }),
  ),
  // Aluminium edging, wrapped round the outside of the case.
  Extrusion: Style.make({}).pipe(
    Style.when(When.before, {
      ...overlay,
      inset: "0",
      border: "7px solid",
      borderColor: "#dfe1e4 #a3a6ac #74777d #a3a6ac",
      boxShadow:
        "inset 0 0 0 1px rgb(0 0 0 / 0.65), inset 0 3px 4px rgb(0 0 0 / 0.55), 0 0 0 1px rgb(0 0 0 / 0.6)",
    }),
  ),
  // A wooden end cheek down each side of the case.
  Cheeks: Style.make({}).pipe(
    Style.when(When.before, {
      ...overlay,
      inset: "0",
      backgroundImage: `linear-gradient(90deg, rgb(255 255 255 / 0.18), rgb(0 0 0 / 0.35)), linear-gradient(90deg, rgb(255 255 255 / 0.18), rgb(0 0 0 / 0.35)), ${timber("0.3 0.01")}, ${timber("0.3 0.01")}`,
      backgroundRepeat: "no-repeat, no-repeat, repeat-y, repeat-y",
      backgroundPosition: "left top, right top, left top, right top",
      backgroundSize: "14px 100%, 14px 100%, 14px 200px, 14px 200px",
      boxShadow: "inset 15px 0 0 -14px rgb(0 0 0 / 0.6), inset -15px 0 0 -14px rgb(0 0 0 / 0.6)",
    }),
  ),
  // A thin bright line scribed round what the case frames.
  Bezel: Style.make({}).pipe(
    Style.when(When.before, {
      ...overlay,
      inset: "14px",
      borderRadius: "5px",
      border: "1px solid",
      borderColor: "#f1f1ee #b9bbbd #7d8084 #b9bbbd",
      boxShadow: "0 0 0 1px rgb(0 0 0 / 0.5), inset 0 0 0 1px rgb(0 0 0 / 0.35)",
    }),
  ),
};

// One corner piece, drawn for the top left and turned over for the other three.
const turned = (size: number, body: string) => (across: 1 | -1, down: 1 | -1) =>
  picture(
    size,
    size,
    `<g transform='translate(${(size * (1 - across)) / 2} ${(size * (1 - down)) / 2}) scale(${across} ${down})'>${body}</g>`,
  );
const atCorners = (piece: ReturnType<typeof turned>, offset: number) => ({
  ...overlay,
  inset: "0",
  backgroundImage: [piece(1, 1), piece(-1, 1), piece(1, -1), piece(-1, -1)].join(", "),
  backgroundRepeat: "no-repeat",
  backgroundPosition: `left ${offset}px top ${offset}px, right ${offset}px top ${offset}px, left ${offset}px bottom ${offset}px, right ${offset}px bottom ${offset}px`,
});
const metal =
  `<radialGradient id='m' cx='38%' cy='32%' r='75%'><stop offset='0' stop-color='#ffffff'/>` +
  `<stop offset='.45' stop-color='#b4b7bd'/><stop offset='1' stop-color='#55585e'/></radialGradient>`;

const hardwareStyles: Readonly<Record<Hardware, Style.Style>> = {
  // A moulded protector capping each corner, held by one brass rivet.
  Corners: Style.make({}).pipe(
    Style.when(
      When.after,
      atCorners(
        turned(
          34,
          `<radialGradient id='b' cx='35%' cy='30%' r='80%'><stop offset='0' stop-color='#f6e3a1'/><stop offset='1' stop-color='#8a6d27'/></radialGradient>` +
            `<path d='M0 0H34A34 34 0 0 1 0 34Z' fill='#0d0d0f'/>` +
            `<path d='M0 0H32A32 32 0 0 1 0 32Z' fill='#1f1f23'/>` +
            `<path d='M1 1H30A30 30 0 0 1 22 15' fill='none' stroke='#4a4a50' stroke-width='1'/>` +
            `<circle cx='11' cy='11' r='3' fill='url(#b)' stroke='#0a0a0b' stroke-width='.8'/>`,
        ),
        0,
      ),
    ),
  ),
  // Screws are bits, drawn by the cabinet as elements of their own: see `cornerScrews`.
  Screws: Style.make({}),
  // A steel ball corner on a riveted bracket.
  Balls: Style.make({}).pipe(
    Style.when(
      When.after,
      atCorners(
        turned(
          36,
          `${metal}<linearGradient id='s' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#d9dbdf'/><stop offset='1' stop-color='#84878d'/></linearGradient>` +
            `<path d='M0 0H36V11H17Q11 11 11 17V36H0Z' fill='url(#s)' stroke='#2a2b2e' stroke-width='1'/>` +
            `<circle cx='29' cy='5.5' r='1.8' fill='#5b5e63'/><circle cx='5.5' cy='29' r='1.8' fill='#5b5e63'/>` +
            `<circle cx='11' cy='11' r='9' fill='#18191b'/><circle cx='11' cy='11' r='8' fill='url(#m)'/>`,
        ),
        0,
      ),
    ),
  ),
  Hex: Style.make({}),
};

// How far the cloth is pushed out, from rest at 0 to full at 1, bound per render.
const drive = Var.number("mod-drive", { fallback: "0" });

/** How far a grille's cloth moves for a level: within 0 and 1, and at rest for no number. */
export const excursion = (level: number): number =>
  Bool.match(Number.isFinite(level), {
    onTrue: () => Math.min(1, Math.max(0, level)),
    onFalse: () => 0,
  });

const grille = Style.make({
  position: "relative",
  display: "grid",
  placeItems: "center",
  minHeight: "64px",
  borderRadius: "6px",
  overflow: "hidden",
  pointerEvents: "none",
  // Set behind the covering: shadowed under its top edge.
  boxShadow:
    "inset 0 3px 7px rgb(0 0 0 / 0.85), inset 0 0 0 1px rgb(0 0 0 / 0.7), 0 1px 0 rgb(255 255 255 / 0.07)",
}).pipe(
  // The speaker behind the cloth: where it pushes out, the weave catches more light.
  Style.when(When.all(When.data("mod-driven"), When.after), {
    content: '""',
    position: "absolute",
    inset: "-10% 20%",
    borderRadius: "50%",
    pointerEvents: "none",
    background:
      "radial-gradient(closest-side, rgb(255 255 255 / 0.5), rgb(255 255 255 / 0.16) 55%, transparent)",
    opacity: `calc(${drive} * 1)`,
    transform: `scale(calc(0.8 + ${drive} * 0.2))`,
  }),
);
const shade = "linear-gradient(180deg, rgb(255 255 255 / 0.05), rgb(0 0 0 / 0.32))";
const grilleStyles: Readonly<Record<GrillePattern, Style.Style>> = {
  // Salt-and-pepper cloth: pale threads across, darker ones down, over and under.
  Weave: Style.make({
    backgroundColor: "#22211e",
    backgroundImage: `${shade}, ${picture(
      8,
      8,
      `<rect width='8' height='8' fill='#22211e'/><rect y='.5' width='4.5' height='3' fill='#cbc3ae'/>` +
        `<rect x='4' y='4.5' width='4.5' height='3' fill='#cbc3ae'/><rect x='-.5' y='4.5' width='1' height='3' fill='#cbc3ae'/>` +
        `<rect x='5' width='2.2' height='4' fill='#7e7868'/><rect x='1' y='4' width='2.2' height='4' fill='#7e7868'/>`,
    )}`,
  }),
  // Expanded metal: gold wire in diamonds over a dark baffle.
  Mesh: Style.make({
    backgroundColor: "#0e1118",
    backgroundImage: `${shade}, ${picture(
      12,
      12,
      `<rect width='12' height='12' fill='#0e1118'/>` +
        `<path d='M0 6 6 0 12 6 6 12Z' fill='none' stroke='#6e5a22' stroke-width='2.4'/>` +
        `<path d='M0 5.6 6 -.4 12 5.6 6 11.6Z' fill='none' stroke='#e3c877' stroke-width='1.3'/>`,
    )}`,
  }),
  // Cooling slots moulded into the case.
  Vents: Style.make({
    backgroundColor: "#1b1c1e",
    backgroundImage: `${shade}, repeating-linear-gradient(180deg, #040405 0 4px, #3a3c40 4px 5px, #1f2023 5px 10px)`,
  }),
  // Punched steel: rows of round holes, each row set half a step along.
  Perforated: Style.make({
    backgroundColor: "#2c2e32",
    backgroundImage: `${shade}, ${picture(
      8,
      8,
      `<rect width='8' height='8' fill='#2c2e32'/><circle cx='2' cy='2' r='1.6' fill='#050506'/>` +
        `<circle cx='6' cy='6' r='1.6' fill='#050506'/><path d='M.6 2.6A1.6 1.6 0 0 0 3.4 2.6M4.6 6.6A1.6 1.6 0 0 0 7.4 6.6' fill='none' stroke='#55585e' stroke-width='.5'/>`,
    )}`,
  }),
  // Smoked glass over a dark window, catching the light in one corner.
  Glass: Style.make({
    backgroundColor: "#06080a",
    backgroundImage:
      "linear-gradient(155deg, rgb(255 255 255 / 0.16), rgb(255 255 255 / 0.03) 26%, transparent 44%), linear-gradient(180deg, #10151a, #030405)",
  }),
};

const badge = Style.make({
  position: "relative",
  zIndex: "1",
  display: "inline-block",
  justifySelf: "center",
  lineHeight: "1",
  whiteSpace: "nowrap",
  pointerEvents: "none",
  userSelect: "none",
});
const letteringStyles: Readonly<Record<Lettering, Style.Style>> = {
  // An engraved brass plate, held by a pin at each end.
  Plate: Style.make({
    padding: "6px 22px 7px",
    borderRadius: "3px",
    fontFamily: 'Didot, "Bodoni 72", "Bodoni MT", Georgia, serif',
    fontStyle: "italic",
    fontWeight: "700",
    fontSize: "17px",
    letterSpacing: "0.04em",
    color: "#2b2109",
    textShadow: "0 1px 0 rgb(255 255 255 / 0.45)",
    backgroundImage:
      "radial-gradient(circle at 8px 50%, #3b2e0d 1.6px, transparent 2.2px), radial-gradient(circle at calc(100% - 8px) 50%, #3b2e0d 1.6px, transparent 2.2px), linear-gradient(180deg, #f1dc98, #c9a84f 48%, #9a7b2c)",
    boxShadow:
      "inset 0 1px 0 rgb(255 255 255 / 0.6), inset 0 -1px 0 rgb(0 0 0 / 0.4), 0 2px 4px rgb(0 0 0 / 0.8)",
  }),
  // Printed straight on the case, over a rule.
  Print: Style.make({
    padding: "0 0 5px",
    fontFamily: "ui-sans-serif, system-ui, sans-serif",
    fontWeight: "700",
    fontSize: "13px",
    letterSpacing: "0.34em",
    textTransform: "uppercase",
    color: "#f2681d",
    borderBottom: "2px solid #f2681d",
  }),
  // Sprayed through a stencil, inside its box.
  Stencil: Style.make({
    padding: "6px 12px",
    fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
    fontWeight: "800",
    fontSize: "13px",
    letterSpacing: "0.22em",
    textTransform: "uppercase",
    color: "#e9e4d4",
    border: "2px solid #e9e4d4",
    opacity: "0.88",
  }),
  // Cream enamel, painted on in a slanted hand.
  Enamel: Style.make({
    fontFamily: '"Avenir Next", "Gill Sans", ui-sans-serif, system-ui, sans-serif',
    fontStyle: "italic",
    fontWeight: "600",
    fontSize: "16px",
    letterSpacing: "0.02em",
    color: "#f2dca4",
    textShadow: "0 1px 1px rgb(0 0 0 / 0.8)",
  }),
  // Thin capitals, wide apart, etched so the light comes through them.
  Etched: Style.make({
    fontFamily: '"Avenir Next", "Helvetica Neue", ui-sans-serif, system-ui, sans-serif',
    fontWeight: "300",
    fontSize: "13px",
    letterSpacing: "0.5em",
    // The last letter's spacing would otherwise push the word off centre.
    paddingLeft: "0.5em",
    textTransform: "uppercase",
    color: "#dfe3e6",
    textShadow: "0 0 6px rgb(190 215 235 / 0.55)",
  }),
};

// The hardware that is screws: which head, and how far in from each corner its centre is.
const screwHardware: Readonly<Record<Hardware, Option.Option<readonly [ScrewKind, number]>>> = {
  Corners: Option.none(),
  Screws: Option.some(["Slot", 12]),
  Balls: Option.none(),
  Hex: Option.some(["Hex", 11]),
};
// Each sits in a hole in the moulding: a dark rim round the head.
const cornerScrew = Style.make({
  position: "absolute",
  zIndex: "1",
  marginLeft: "-4.5px",
  marginTop: "-4.5px",
  boxShadow: "0 0 0 1px #08080a, 0 1px 1.5px 1px rgb(0 0 0 / 0.5)",
});
const screwCorners = (inset: number): ReadonlyArray<Style.Style> => [
  Style.make({ left: `${inset}px`, top: `${inset}px` }),
  Style.make({ right: `${inset}px`, top: `${inset}px`, marginLeft: "0", marginRight: "-4.5px" }),
  Style.make({ left: `${inset}px`, bottom: `${inset}px`, marginTop: "0", marginBottom: "-4.5px" }),
  Style.make({
    right: `${inset}px`,
    bottom: `${inset}px`,
    marginLeft: "0",
    marginRight: "-4.5px",
    marginTop: "0",
    marginBottom: "-4.5px",
  }),
];
// A screw at each corner, each turned its own way, seeded from what the cabinet is called.
const cornerScrews = <M>(h: Html.H<M>, hardware: Hardware, seed: string) =>
  Option.match(screwHardware[hardware], {
    onNone: () => [],
    onSome: ([kind, inset]) => {
      const turns = screwTurns(seed, 4);
      return screwCorners(inset).map((corner, i) =>
        Screw(h, { kind, turn: turns[i]! })
          .key(`screw-${i}`)
          .pipe(css(cornerScrew, corner, Var.bind(screwSize, "9px"))),
      );
    },
  });

const firstKit: Kit = kitNames[0];

/**
 * The case an instrument sits in. Name a `kit` for all three of its pieces, and any one
 * piece to swap it. What it holds is its children: grilles, badges and panels.
 */
export const Cabinet = <M>(
  h: Html.H<M>,
  options: {
    /** What the cabinet is, for assistive technology, e.g. "Player". */
    readonly label: string;
    readonly kit?: Kit | undefined;
    readonly covering?: Covering | undefined;
    readonly trim?: Trim | undefined;
    readonly hardware?: Hardware | undefined;
  },
) => {
  const pieces = kits[options.kit ?? firstKit];
  const covering = options.covering ?? pieces.covering;
  const trim = options.trim ?? pieces.trim;
  const hardware = options.hardware ?? pieces.hardware;
  return h.div
    .attrs({ role: "group", "aria-label": options.label })
    .attr("data-mod-covering", covering)
    .attr("data-mod-trim", trim)
    .attr("data-mod-hardware", hardware)
    .pipe(css(cabinet, coveringStyles[covering], trimStyles[trim], hardwareStyles[hardware]))
    .children(...cornerScrews(h, hardware, options.label));
};

/**
 * A grille, as decoration. Give it a `drive` from the music, 0 to 1, and the cloth
 * moves with it; without one it is still.
 */
export const Grille = <M>(
  h: Html.H<M>,
  options: {
    readonly kit?: Kit | undefined;
    readonly pattern?: GrillePattern | undefined;
    readonly drive?: number | undefined;
  },
) => {
  const pattern = options.pattern ?? kits[options.kit ?? firstKit].grille;
  const travel = Option.map(
    Option.fromUndefinedOr(options.drive),
    (level) => Math.round(excursion(level) * 1000) / 1000,
  );
  return h.div
    .attr("aria-hidden", "true")
    .attr("data-mod-grille", pattern)
    .attr("data-mod-driven", present(Option.isSome(travel)))
    .pipe(
      css(
        grille,
        grilleStyles[pattern],
        Option.getOrUndefined(Option.map(travel, (amount) => Var.bind(drive, amount))),
      ),
    );
};

/** A nameplate, as decoration: its words are not announced. */
export const Badge = <M>(
  h: Html.H<M>,
  options: {
    readonly text: string;
    readonly kit?: Kit | undefined;
    readonly lettering?: Lettering | undefined;
  },
) => {
  const lettering = options.lettering ?? kits[options.kit ?? firstKit].lettering;
  return h.span
    .attr("aria-hidden", "true")
    .attr("data-mod-badge", lettering)
    .pipe(css(badge, letteringStyles[lettering]))
    .children(options.text);
};

const outside = {
  position: "absolute",
  pointerEvents: "none",
} as const;
const handle = Style.make({
  ...outside,
  bottom: "100%",
  left: "50%",
  transform: "translateX(-50%)",
  boxSizing: "border-box",
  borderBottom: "0",
});
// The fixing at each end of a handle, standing on the cabinet's top edge.
const ends = (colour: string) =>
  ({
    content: '""',
    position: "absolute",
    bottom: "0",
    width: "14px",
    height: "6px",
    borderRadius: "2px 2px 0 0",
    background: colour,
    boxShadow: "inset 0 1px 0 rgb(255 255 255 / 0.5), 0 0 0 1px rgb(0 0 0 / 0.6)",
  }) as const;
const brass = "linear-gradient(180deg, #f1dc98, #9a7b2c)";
const steel = "linear-gradient(180deg, #e3e5e8, #7d8086)";
const handleStyles: Readonly<Record<HandleKind, Style.Style>> = {
  None: Style.make({ display: "none" }),
  // A strap, seen edge on: it bows up from a brass end cap either side.
  Strap: Style.make({
    display: "block",
    width: "min(34%, 190px)",
    height: "15px",
    border: "5px solid #1b1b1e",
    borderRadius: "50% 50% 0 0 / 100% 100% 0 0",
    filter: "drop-shadow(0 -1px 0 rgb(255 255 255 / 0.12))",
  }).pipe(
    Style.when(When.before, { ...ends(brass), left: "-12px" }),
    Style.when(When.after, { ...ends(brass), right: "-12px" }),
  ),
  // A steel bar on two posts.
  Bar: Style.make({
    display: "block",
    width: "min(28%, 160px)",
    height: "13px",
    border: "4px solid",
    borderColor: "#e3e5e8 #a3a6ac",
    borderRadius: "5px 5px 0 0",
  }).pipe(
    Style.when(When.before, { ...ends(steel), left: "-9px" }),
    Style.when(When.after, { ...ends(steel), right: "-9px" }),
  ),
};

const foot = (body: string) => {
  const drawn = picture(36, 8, body);
  return {
    display: "block",
    backgroundImage: `${drawn}, ${drawn}`,
    backgroundRepeat: "no-repeat",
    backgroundPosition: "left 26px top, right 26px top",
  } as const;
};
const feet = Style.make({ ...outside, top: "100%", left: "0", right: "0", height: "8px" });
const feetStyles: Readonly<Record<FeetKind, Style.Style>> = {
  None: Style.make({ display: "none" }),
  Rubber: Style.make(
    foot(
      `<path d='M0 0H36V4Q36 8 32 8H4Q0 8 0 4Z' fill='#0b0b0c'/><path d='M1 1H35' stroke='#3a3a3e' stroke-width='1'/>`,
    ),
  ),
  // A turned metal foot: a wide flange, and a narrower disc that meets the shelf.
  Glide: Style.make(
    foot(
      `<linearGradient id='g' x1='0' y1='0' x2='1' y2='0'><stop offset='0' stop-color='#8a8d93'/><stop offset='.35' stop-color='#f0f1f2'/><stop offset='1' stop-color='#6d7076'/></linearGradient>` +
        `<path d='M3 0H33V3H28V8H8V3H3Z' fill='url(#g)' stroke='#1b1c1e' stroke-width='.6'/>`,
    ),
  ),
};

/** A carrying handle on the cabinet's top edge. Put it inside the `Cabinet` it belongs to. */
export const Handle = <M>(
  h: Html.H<M>,
  options: { readonly kit?: Kit | undefined; readonly kind?: HandleKind | undefined },
) => {
  const kind = options.kind ?? kits[options.kit ?? firstKit].handle;
  return h.span
    .attr("aria-hidden", "true")
    .attr("data-mod-handle", kind)
    .pipe(css(handle, handleStyles[kind]));
};

/** Feet under the cabinet's bottom edge. Put them inside the `Cabinet` they belong to. */
export const Feet = <M>(
  h: Html.H<M>,
  options: { readonly kit?: Kit | undefined; readonly kind?: FeetKind | undefined },
) => {
  const kind = options.kind ?? kits[options.kit ?? firstKit].feet;
  return h.span
    .attr("aria-hidden", "true")
    .attr("data-mod-feet", kind)
    .pipe(css(feet, feetStyles[kind]));
};

// How hard the valves are working, from idle at 0 to full at 1, bound per render.
const glow = Var.number("mod-glow", { fallback: "0" });
const valve = Style.make({
  display: "inline-flex",
  alignItems: "flex-end",
  justifyContent: "center",
  gap: "7px",
  padding: "7px 12px 0",
  height: "44px",
  boxSizing: "border-box",
  borderRadius: "6px",
  overflow: "hidden",
  pointerEvents: "none",
  background: "linear-gradient(180deg, #0a0706, #050303)",
  boxShadow:
    "inset 0 3px 7px rgb(0 0 0 / 0.9), inset 0 0 0 1px rgb(0 0 0 / 0.7), 0 1px 0 rgb(255 255 255 / 0.07)",
});
// One valve: a glass envelope, with the heater alight low down inside it. A valve that
// is switched on glows a little at rest, and more the harder it is driven.
const tube = Style.make({
  width: "15px",
  height: "33px",
  borderRadius: "7px 7px 2px 2px",
  backgroundImage: `linear-gradient(90deg, rgb(255 255 255 / 0.2), rgb(255 255 255 / 0.02) 38%, rgb(255 255 255 / 0.09) 82%, rgb(255 255 255 / 0.02)), radial-gradient(ellipse 70% 55% at 50% 72%, rgb(255 150 50 / calc(0.3 + ${glow} * 0.7)), rgb(255 90 20 / calc(0.08 + ${glow} * 0.3)) 55%, transparent 80%), linear-gradient(180deg, #1c1614, #0d0a09)`,
  boxShadow: `0 0 calc(3px + ${glow} * 12px) rgb(255 120 30 / calc(0.12 + ${glow} * 0.5)), inset 0 0 0 1px rgb(255 255 255 / 0.08)`,
});

/**
 * A window onto the valves, as decoration. `glow` is a level from the music, 0 to 1:
 * they are lit a little at rest and burn brighter with it.
 */
export const Valve = <M>(
  h: Html.H<M>,
  options: { readonly glow?: number | undefined; readonly count?: number | undefined },
) => {
  const count = Math.max(1, Math.round(options.count ?? 2));
  const level = Math.round(excursion(options.glow ?? 0) * 1000) / 1000;
  return h.span
    .attr("aria-hidden", "true")
    .attr("data-mod-valve", `${count}`)
    .pipe(css(valve, Var.bind(glow, level)))
    .children(
      Array.from({ length: count }, (_, at) =>
        h.span.key(`${at}`).attr("data-mod-tube", "").pipe(css(tube)),
      ),
    );
};

/**
 * Whether a lamp keeping time is lit `seconds` into a track at `bpm`: on the beat, and
 * for `share` of the way to the next. Dark when there is no tempo or no time to go by.
 */
export const beatLit = (seconds: number, bpm: number, share = 0.25): boolean =>
  Bool.match(Number.isFinite(seconds) && Number.isFinite(bpm) && bpm > 0, {
    onTrue: () => {
      const beats = (seconds * bpm) / 60;
      // Rounded to a millionth of a beat, so a beat that lands on the line counts as on it.
      const into = Math.round((beats - Math.floor(beats)) * 1e6) / 1e6;
      return into % 1 < share;
    },
    onFalse: () => false,
  });

// The lamp's colour when lit: the red of a mains indicator unless the caller says.
const jewel = Var.string("mod-pilot", { fallback: "#ff4a3a" });
const pilot = Style.make({
  display: "inline-block",
  flex: "none",
  width: "16px",
  height: "16px",
  borderRadius: "50%",
  pointerEvents: "none",
  // A faceted lens in a chrome bezel. Unlit, the jewel still shows its colour.
  backgroundImage: `repeating-conic-gradient(from 0deg, rgb(255 255 255 / 0.1) 0 30deg, rgb(0 0 0 / 0.16) 30deg 60deg), radial-gradient(circle at 42% 36%, color-mix(in srgb, ${jewel} 42%, #1a1a1c), color-mix(in srgb, ${jewel} 16%, #060607))`,
  boxShadow:
    "0 0 0 2px #1a1b1d, 0 0 0 3.5px #c9ccd1, 0 0 0 4.5px #55585e, 0 2px 3px 4px rgb(0 0 0 / 0.6)",
}).pipe(
  Style.when(When.motionSafe, { transition: "box-shadow 60ms linear" }),
  Style.when(When.data("lit"), {
    backgroundImage: `repeating-conic-gradient(from 0deg, rgb(255 255 255 / 0.22) 0 30deg, rgb(0 0 0 / 0.08) 30deg 60deg), radial-gradient(circle at 42% 36%, #ffffff, ${jewel} 45%, color-mix(in srgb, ${jewel} 60%, #000000))`,
    boxShadow: `0 0 0 2px #1a1b1d, 0 0 0 3.5px #c9ccd1, 0 0 0 4.5px #55585e, 0 0 14px 4px ${jewel}`,
  }),
);

/** A jewelled pilot lamp, as decoration. Light it on the beat with `beatLit`. */
export const Pilot = <M>(
  h: Html.H<M>,
  options: { readonly on: boolean; readonly color?: string | undefined },
) =>
  h.span
    .attr("aria-hidden", "true")
    .attr("data-mod-pilot", "")
    .attr("data-lit", present(options.on))
    .pipe(
      css(
        pilot,
        Option.getOrUndefined(
          Option.map(Option.fromUndefinedOr(options.color), (colour) => Var.bind(jewel, colour)),
        ),
      ),
    );
