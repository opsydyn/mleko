import { Var } from "@pleat/core";

/** The brand's colours, as the asset pack gives them. */
export const palette = {
  black: "#090807",
  orange: "#FF5500",
  cream: "#FAEDDA",
  eye: "#A8B5B6",
} as const;

// Each is a custom property with the brand's value as its fallback, so a section can
// turn itself over (cream ground, black ink) by binding two of them.
export const ground = Var.string("mleko-ground", { fallback: palette.black });
export const ink = Var.string("mleko-ink", { fallback: palette.cream });
export const dim = Var.string("mleko-dim", { fallback: "#b3a895" });
export const accent = Var.string("mleko-accent", { fallback: palette.orange });
export const rule = Var.string("mleko-rule", { fallback: "#2a2622" });

/** The app's display face: labels and readouts say what the instrument is doing. */
export const mono = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace';
export const sans = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** The widths the layout changes at. */
export const wide = "900px";
export const medium = "620px";
