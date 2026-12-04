import type { Html } from "effect/ui/html";
import { Global, Style, Theme, Token, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool, Match } from "effect";

import type { Orientation } from "./control.ts";
import { given } from "./decide.ts";
import { clamp } from "./motion.ts";
import { tokens as skin } from "./skin.ts";

// Light the controls give off: a ring round a jog wheel, a rim round a pad, a strip under a
// fader, a wash behind a panel. What colour it is and how it moves is a lighting scheme,
// chosen once for everything inside an element, the way a colourway is. How bright it is,
// and the tempo it moves to, are the caller's, so it can follow the music.

/** A lighting scheme: a palette and a way of moving, kept in time with a tempo. */
export type Scheme = "Disco" | "Trance" | "Techno" | "Rhythm" | "Custom";
/** Where the light falls: round a circle, round a box, along a bar, or soft behind. */
export type LightShape = "Ring" | "Frame" | "Strip" | "Wash";

export const schemeNames = [
  "Disco",
  "Trance",
  "Techno",
  "Rhythm",
  "Custom",
] as const satisfies ReadonlyArray<Scheme>;
export const lightShapes = [
  "Ring",
  "Frame",
  "Strip",
  "Wash",
] as const satisfies ReadonlyArray<LightShape>;

export const lightingAttribute = "data-lighting";

const light = Token.make(
  {
    // Along a frame, strip or wash, and its size, so it can slide or step.
    paint: Token.value,
    size: Token.value,
    // Round a ring.
    ringPaint: Token.value,
    ringSize: Token.value,
    lineMotion: Token.value,
    ringMotion: Token.value,
    easing: Token.value,
    // How many beats one cycle of the movement takes.
    beats: Token.number,
  },
  { prefix: "light-" },
);

/** The Custom scheme's colour. Unset, it is the accent of the colourway it sits on. */
const colour = Var.string("light-colour", { fallback: String(skin.accent) });
/** One beat, in seconds. */
const beat = Var.number("light-beat", { fallback: "0.5" });
/** How brightly it shines, from 0 for dark to 1. */
const level = Var.number("light-level", { fallback: "1" });
const radius = Var.string("light-radius", { fallback: "14px" });
const thickness = Var.string("light-thickness", { fallback: "6px" });

const spin = Global.keyframes("effect-knobs-light-spin", {
  from: { transform: "rotate(0turn)" },
  to: { transform: "rotate(1turn)" },
});
// The paint is two copies of the palette side by side, so sliding one copy's width loops.
const flow = Global.keyframes("effect-knobs-light-flow", {
  from: { backgroundPosition: "0% 50%" },
  to: { backgroundPosition: "100% 50%" },
});
const breathe = Global.keyframes("effect-knobs-light-breathe", {
  "0%, 100%": { opacity: "0.35" },
  "50%": { opacity: "1" },
});
// A short flash once a cycle and dark the rest.
const strobe = Global.keyframes("effect-knobs-light-strobe", {
  "0%, 8%": { opacity: "1" },
  "14%, 100%": { opacity: "0.06" },
});
// Four bands of colour, one shown at a time: with `steps(4, end)` each beat shows the next.
const step = Global.keyframes("effect-knobs-light-step", {
  from: { backgroundPosition: "0% 50%" },
  to: { backgroundPosition: "133.333% 50%" },
});

/** The movements a scheme can use, by name, for tests and for anyone drawing their own. */
export const lightMotions = { spin, flow, breathe, strobe, step } as const;

const twice = (stops: ReadonlyArray<string>) => [...stops, ...stops, stops[0]!].join(", ");
const once = (stops: ReadonlyArray<string>) => [...stops, stops[0]!].join(", ");

const spectrum = [
  "#ff3b30",
  "#ff9500",
  "#ffcc00",
  "#34c759",
  "#00c7be",
  "#007aff",
  "#af52de",
  "#ff2d92",
];
const trance = ["#00e5ff", "#2979ff", "#7c4dff", "#e040fb"];
// Red, orange, yellow and cream: the colours of a classic drum machine's step keys, in order.
const rhythm = ["#e8412c", "#f08c1e", "#f4cf2a", "#f1e9d2"];
const bands = (stops: ReadonlyArray<string>) =>
  `linear-gradient(90deg, ${stops.map((stop, index) => `${stop} ${index * 25}% ${(index + 1) * 25}%`).join(", ")})`;
const lighter = (amount: number) => `color-mix(in srgb, ${colour} ${amount}%, #ffffff)`;
const darker = (amount: number) => `color-mix(in srgb, ${colour} ${amount}%, #000000)`;

/** The colours each scheme shows, for a picker's swatches. Custom shows the colour chosen. */
export const schemeSwatches: Readonly<Record<Exclude<Scheme, "Custom">, ReadonlyArray<string>>> = {
  Disco: spectrum,
  Trance: trance,
  Techno: ["#ff1a1a", "#ffffff"],
  Rhythm: rhythm,
};

const custom = Theme.make(light, {
  paint: `linear-gradient(90deg, ${colour}, ${lighter(55)}, ${colour})`,
  size: "100% 100%",
  ringPaint: `conic-gradient(${colour}, ${lighter(55)} 25%, ${colour} 50%, ${darker(45)} 75%, ${colour})`,
  ringSize: "100% 100%",
  lineMotion: breathe,
  ringMotion: breathe,
  easing: "ease-in-out",
  beats: 4,
});

const schemes: Readonly<Record<Scheme, Theme.Theme>> = {
  // Every colour, turning: a ring spins and a strip slides, one turn every two bars.
  Disco: Theme.extend(custom, light, {
    paint: `linear-gradient(90deg, ${twice(spectrum)})`,
    size: "200% 100%",
    ringPaint: `conic-gradient(${once(spectrum)})`,
    lineMotion: flow,
    ringMotion: spin,
    easing: "linear",
    beats: 8,
  }),
  // Cold blues into violet, sweeping slowly: one turn every eight bars.
  Trance: Theme.extend(custom, light, {
    paint: `linear-gradient(90deg, ${twice(trance)})`,
    size: "200% 100%",
    ringPaint: `conic-gradient(${once(trance)})`,
    lineMotion: flow,
    ringMotion: spin,
    easing: "linear",
    beats: 32,
  }),
  // Red with a white core, flashing once a beat and dark between.
  Techno: Theme.extend(custom, light, {
    paint: "linear-gradient(90deg, #ff1a1a, #ffe8e8 50%, #ff1a1a)",
    ringPaint: "conic-gradient(#ff1a1a, #ffe8e8 12%, #ff1a1a 24% 76%, #ffe8e8 88%, #ff1a1a)",
    lineMotion: strobe,
    ringMotion: strobe,
    easing: "linear",
    beats: 1,
  }),
  // A step sequencer's running light: one colour a beat, red, orange, yellow, cream.
  Rhythm: Theme.extend(custom, light, {
    paint: bands(rhythm),
    size: "400% 100%",
    ringPaint: bands(rhythm),
    ringSize: "400% 100%",
    lineMotion: step,
    ringMotion: step,
    easing: "steps(4, end)",
    beats: 4,
  }),
  // One colour of the caller's, breathing over a bar.
  Custom: custom,
};

// Custom is the default; any element can choose another scheme for the lights inside it.
Global.theme(custom);
for (const scheme of schemeNames) {
  Global.theme(schemes[scheme], { selector: `[${lightingAttribute}="${scheme}"]` });
}

/**
 * The length of one beat in seconds at `bpm`. The tempo is held between 40 and 180 BPM, so
 * Techno, which flashes once a beat, never flashes more than three times a second.
 */
export const beatLength = (bpm: number) =>
  60 / clamp(Bool.match(Number.isFinite(bpm), { onTrue: () => bpm, onFalse: () => 120 }), 40, 180);

const motion = (name: string | typeof light.paint) =>
  `${name} calc(${beat} * ${light.beats} * 1s) ${light.easing} infinite`;

const layer = Style.make({
  position: "absolute",
  pointerEvents: "none",
});

// Draws the light inside whichever outline holds it.
const linePaint = layer.pipe(
  Style.merge(Style.make({ inset: "0", background: light.paint, backgroundSize: light.size })),
  Style.when(When.motionSafe, { animation: motion(light.lineMotion) }),
);
const ringPaint = layer.pipe(
  Style.merge(
    Style.make({ inset: "0", background: light.ringPaint, backgroundSize: light.ringSize }),
  ),
  Style.when(When.motionSafe, { animation: motion(light.ringMotion) }),
);
// A vertical strip's paint is a horizontal one turned a quarter, so it runs along the bar.
const upright = linePaint.pipe(
  Style.merge(
    Style.make({
      inset: "auto",
      top: "0",
      left: "0",
      width: "100cqb",
      height: "100cqi",
      transformOrigin: "0 0",
      rotate: "90deg",
      translate: "100cqi 0",
    }),
  ),
);

// The outlines the paint is seen through.
const outlines: Readonly<Record<LightShape, Style.Style>> = {
  Ring: layer.pipe(
    Style.merge(
      Style.make({
        inset: "-5%",
        borderRadius: "50%",
        overflow: "hidden",
        maskImage: "radial-gradient(closest-side, transparent 89%, #000 91% 97%, transparent 99%)",
      }),
    ),
  ),
  Frame: layer.pipe(
    Style.merge(
      Style.make({
        inset: "-3px",
        padding: "3px",
        borderRadius: `calc(${radius} + 3px)`,
        overflow: "hidden",
        maskImage: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
        maskComposite: "exclude",
      }),
    ),
  ),
  Strip: layer.pipe(
    Style.merge(Style.make({ inset: "0", borderRadius: "999px", overflow: "hidden" })),
  ),
  Wash: layer.pipe(
    Style.merge(Style.make({ inset: "0", borderRadius: radius, overflow: "hidden" })),
  ),
};

// The glow: the same outline, blurred. A filter on the outline itself would be cut off by its
// mask, so the blur is on a layer round it.
const bloom = layer.pipe(
  Style.merge(Style.make({ inset: "0", filter: "blur(7px)", opacity: "0.85" })),
);
const soft = layer.pipe(
  Style.merge(Style.make({ inset: "0", filter: "blur(28px)", opacity: "0.8" })),
);
const lit = layer.pipe(Style.merge(Style.make({ inset: "0" })));
// Every layer of light sits behind what it holds, and dims together.
const lamp = layer.pipe(Style.merge(Style.make({ inset: "0", zIndex: "-1", opacity: level })));

const holder = Style.make({
  position: "relative",
  display: "block",
  isolation: "isolate",
  borderRadius: radius,
});
// A strip has no contents to size it, so it measures itself, and is its own container so a
// vertical one can turn its paint to fit.
const strips: Readonly<Record<Orientation, Style.Style>> = {
  Horizontal: holder.pipe(
    Style.merge(Style.make({ width: "100%", height: thickness, containerType: "size" })),
  ),
  Vertical: holder.pipe(
    Style.merge(Style.make({ width: thickness, height: "100%", containerType: "size" })),
  ),
};

/**
 * Light round what it holds: `Light(h, { shape: "Ring" }).children(JogWheel(...))`. A `Strip`
 * holds nothing and is a bar of light on its own. The scheme is the nearest `Lighting`'s, or
 * `scheme` here, and Custom when neither says. It is decoration: what it shows is already said
 * by the control it lights, so it is hidden from assistive technology. It stays still for
 * anyone who has asked for less motion.
 */
export const Light = <M>(
  h: Html.H<M>,
  options: {
    readonly shape: LightShape;
    /** How brightly it shines, from 0 for dark to 1. 1 when not given. */
    readonly level?: number | undefined;
    readonly scheme?: Scheme | undefined;
    /** The colour of the Custom scheme, as any CSS colour. */
    readonly colour?: string | undefined;
    /** The tempo the movement keeps, in BPM. */
    readonly tempo?: number | undefined;
    /** The corner radius of a Frame or Wash, matching what it holds, e.g. `"12px"`. */
    readonly radius?: string | undefined;
    /** How thick a Strip is, e.g. `"6px"`. */
    readonly thickness?: string | undefined;
    /** Which way a Strip runs. Horizontal when not given. */
    readonly orientation?: Orientation | undefined;
  },
) => {
  const { shape } = options;
  const orientation = options.orientation ?? "Horizontal";
  const paint = Match.value({ shape, orientation }).pipe(
    Match.when({ shape: "Ring" }, () => ringPaint),
    Match.when({ shape: "Strip", orientation: "Vertical" }, () => upright),
    Match.orElse(() => linePaint),
  );
  const outline = () => h.span.pipe(css(outlines[shape])).children(h.span.pipe(css(paint)));
  // A wash is all glow; the other shapes are a sharp line with a glow behind it.
  const glow = Bool.match(shape === "Wash", {
    onTrue: () => [h.span.pipe(css(soft)).children(outline())],
    onFalse: () => [
      h.span.pipe(css(bloom)).children(outline()),
      h.span.pipe(css(lit)).children(outline()),
    ],
  });
  const box = Bool.match(shape === "Strip", {
    onTrue: () => strips[orientation],
    onFalse: () => holder,
  });
  return h.div
    .attr("data-light", shape)
    .attr(lightingAttribute, options.scheme)
    .pipe(
      css(
        box,
        given(options.colour, (value) => Var.bind(colour, value)),
        given(options.tempo, (bpm) => Var.bind(beat, beatLength(bpm))),
        given(options.level, (value) => Var.bind(level, clamp(value, 0, 1))),
        given(options.radius, (value) => Var.bind(radius, value)),
        given(options.thickness, (value) => Var.bind(thickness, value)),
      ),
    )
    .children(
      h.span
        .attr("aria-hidden", "true")
        .pipe(css(lamp))
        .children(...glow),
    );
};

/**
 * Chooses the lighting for every `Light` inside it, as a panel's colourway does for its
 * controls: the scheme, the Custom colour, and the tempo the lights keep.
 */
export const Lighting = <M>(
  h: Html.H<M>,
  options: {
    readonly scheme: Scheme;
    readonly colour?: string | undefined;
    readonly tempo?: number | undefined;
  },
) =>
  h.div.attr(lightingAttribute, options.scheme).pipe(
    css(
      given(options.colour, (value) => Var.bind(colour, value)),
      given(options.tempo, (bpm) => Var.bind(beat, beatLength(bpm))),
    ),
  );
