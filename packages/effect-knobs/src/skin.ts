import { Global, Style, Theme, Token, Var, When } from "@pleat/core";

// One geometry, several materials: a material is a theme over these tokens.
export const tokens = Token.make(
  {
    bodyLit: Token.color,
    bodyShade: Token.color,
    face: Token.value,
    indicator: Token.color,
    accent: Token.color,
    track: Token.color,
  },
  { prefix: "knob-" },
);

/**
 * The two faces an instrument is lettered in. What is printed on a panel is `engraved`:
 * legends, captions, key caps. What a display shows is `display`: times, tempos, names
 * that change. Everything a surface says is in one or the other.
 */
export const faces = {
  engraved: "ui-sans-serif, system-ui, sans-serif",
  display: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace',
} as const;

// The base every other material and every colourway's accent is a change to.
export const matte = Theme.make(tokens, {
  bodyLit: "#3a3c41",
  bodyShade: "#0b0c0d",
  face: "linear-gradient(180deg, #2d2f33, #131416)",
  indicator: "#f3f3f1",
  accent: "#3aa0ff",
  track: "#26282c",
});
const aluminium = Theme.extend(matte, tokens, {
  bodyLit: "#f1f2f4",
  bodyShade: "#64676e",
  face: "conic-gradient(from 20deg, #e9eaed, #8e9198 12%, #dcdee2 25%, #7d8087 38%, #eceef0 50%, #8e9198 62%, #dcdee2 75%, #7d8087 88%, #e9eaed)",
  indicator: "#17181b",
  accent: "#ff8a3d",
});
const signal = Theme.extend(matte, tokens, {
  bodyLit: "#8cc2f8",
  bodyShade: "#17477f",
  face: "linear-gradient(180deg, #5ea6ee, #2a6fbd)",
  indicator: "#ffffff",
  accent: "#8cc2f8",
});

// Frosted glass: the cap is translucent, so the grip turning beneath it shows
// through as a soft, moving blur.
const glass = Theme.extend(matte, tokens, {
  bodyLit: "#d5e9ff",
  bodyShade: "#1a3350",
  face: "linear-gradient(180deg, rgb(255 255 255 / 0.42), rgb(255 255 255 / 0.1) 48%, rgb(0 0 0 / 0.22))",
  indicator: "#ffffff",
  accent: "#7fd0ff",
});

export const materialAttribute = "data-knob-material";
export type Material = "Matte" | "Aluminium" | "Signal" | "Glass";

// Matte is the default; any element can re-skin the controls inside it.
Global.theme(matte);
Global.theme(matte, { selector: `[${materialAttribute}="Matte"]` });
Global.theme(aluminium, { selector: `[${materialAttribute}="Aluminium"]` });
Global.theme(signal, { selector: `[${materialAttribute}="Signal"]` });
Global.theme(glass, { selector: `[${materialAttribute}="Glass"]` });

// Travel in [0, 1], bound per render. `from`/`to` bracket the lit part of the ring.
export const turn = Var.number("knob-turn");
export const from = Var.number("knob-from");
export const to = Var.number("knob-to");

/**
 * Windows High Contrast and its like. The controls give up their materials for the user's
 * colours, as the cables do: `CanvasText` lines on `Canvas`, and `Highlight` for what is
 * in hand or has focus.
 */
export const forced = When.media("(forced-colors: active)");
/** The focus ring in forced colours, over the accent one: it outranks a plain `:focus-visible`. */
export const forcedFocus = When.all(forced, When.focusVisible);
// A line drawn round a part, inside its edge, thick enough to see on a small knob.
export const outlined = {
  boxSizing: "border-box",
  border: "max(1px, 2.5cqi) solid CanvasText",
  boxShadow: "none",
} as const;

const sweep = 270;
const rotation = `rotate(calc(${-sweep / 2}deg + ${turn} * ${sweep}deg))`;
const pressed = When.data("pressed");
const layer = Style.make({ position: "absolute", borderRadius: "50%", pointerEvents: "none" });
const annulus = "radial-gradient(closest-side, transparent 87%, #000 88% 98%, transparent 99%)";

export const root = Style.make({
  position: "relative",
  display: "block",
  width: "100%",
  aspectRatio: "1",
  borderRadius: "50%",
  containerType: "inline-size",
  touchAction: "none",
  userSelect: "none",
  cursor: "grab",
  outline: "none",
}).pipe(
  Style.when(When.focusVisible, { outline: `2px solid ${tokens.accent}`, outlineOffset: "3px" }),
  Style.when(pressed, { cursor: "grabbing" }),
  Style.when(forcedFocus, { outline: "2px solid Highlight" }),
);

export const ring = layer.pipe(
  Style.merge(
    Style.make({
      inset: "0",
      maskImage: annulus,
      background: `conic-gradient(from ${-sweep / 2}deg, ${tokens.track} calc(${from} * ${sweep}deg), ${tokens.accent} 0 calc(${to} * ${sweep}deg), ${tokens.track} 0 ${sweep}deg, transparent 0)`,
    }),
  ),
  // The lit arc alone, in the text colour: the system's quieter colour means disabled, so
  // there is no track. The browser drops gradients in forced colours unless told not to
  // adjust them, and this one is drawn in a system colour alone.
  Style.when(forced, {
    forcedColorAdjust: "none",
    background: `conic-gradient(from ${-sweep / 2}deg, transparent calc(${from} * ${sweep}deg), CanvasText 0 calc(${to} * ${sweep}deg), transparent 0)`,
  }),
);

// The same lit arc, blurred, so the ring reads as emitting light.
export const glow = layer.pipe(
  Style.merge(
    Style.make({
      inset: "0",
      maskImage: annulus,
      filter: "blur(2.5cqi)",
      opacity: "0.7",
      background: `conic-gradient(from ${-sweep / 2}deg, transparent calc(${from} * ${sweep}deg), ${tokens.accent} 0 calc(${to} * ${sweep}deg), transparent 0)`,
    }),
  ),
  Style.when(forced, { display: "none" }),
);

export const skirt = layer.pipe(
  Style.merge(
    Style.make({
      inset: "13%",
      background: `radial-gradient(circle at 50% 30%, ${tokens.bodyLit}, ${tokens.bodyShade} 72%)`,
      boxShadow:
        "0 7cqi 9cqi -3cqi rgb(0 0 0 / 0.7), 0 1cqi 2cqi rgb(0 0 0 / 0.5), inset 0 0.5px 0 rgb(255 255 255 / 0.2)",
    }),
  ),
  Style.when(When.motionSafe, { transition: "box-shadow 90ms ease-out" }),
  // A held knob sits closer to the panel, so its contact shadow tightens.
  Style.when(pressed, {
    boxShadow:
      "0 3cqi 4cqi -2cqi rgb(0 0 0 / 0.8), 0 0.5cqi 1cqi rgb(0 0 0 / 0.6), inset 0 0.5px 0 rgb(255 255 255 / 0.2)",
  }),
  // The body as a plain disc with a drawn edge.
  Style.when(forced, { ...outlined, background: "Canvas" }),
  Style.when(When.all(forced, pressed), { boxShadow: "none" }),
);

export const knurl = layer.pipe(
  Style.merge(
    Style.make({
      inset: "17%",
      transform: rotation,
      background: `repeating-conic-gradient(${tokens.bodyLit} 0 3deg, ${tokens.bodyShade} 3deg 6deg)`,
    }),
  ),
  Style.when(forced, { display: "none" }),
);

// Lighting never rotates: the grip turns underneath a fixed highlight and shadow.
export const lighting = layer.pipe(
  Style.merge(
    Style.make({
      inset: "17%",
      background:
        "linear-gradient(180deg, rgb(255 255 255 / 0.22), transparent 42%, rgb(0 0 0 / 0.6))",
    }),
  ),
  Style.when(forced, { display: "none" }),
);

export const face = layer.pipe(
  Style.merge(
    Style.make({
      inset: "23%",
      background: tokens.face,
      // Only a translucent face lets this show: it frosts whatever turns underneath.
      backdropFilter: "blur(1.6cqi) saturate(1.5)",
      boxShadow:
        "inset 0 0.5px 0 rgb(255 255 255 / 0.4), inset 0 -1cqi 2cqi rgb(0 0 0 / 0.45), 0 1cqi 2cqi rgb(0 0 0 / 0.55)",
    }),
  ),
  Style.when(When.motionSafe, { transition: "transform 90ms ease-out" }),
  Style.when(pressed, { transform: "scale(0.985)" }),
  Style.when(forced, { background: "Canvas", backdropFilter: "none", boxShadow: "none" }),
);

export const pointer = layer.pipe(Style.merge(Style.make({ inset: "23%", transform: rotation })));

export const indicator = Style.make({
  position: "absolute",
  left: "47%",
  top: "6%",
  width: "6%",
  height: "34%",
  borderRadius: "999px",
  background: tokens.indicator,
  boxShadow: "0 0.5cqi 1cqi rgb(0 0 0 / 0.5)",
}).pipe(Style.when(forced, { background: "CanvasText", boxShadow: "none" }));
