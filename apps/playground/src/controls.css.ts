import { style } from "@vanilla-extract/css";

export const button = style({
  marginRight: 8,
  background: "#25292a",
  color: "inherit",
  border: "1px solid #62615d",
  padding: ".65em 1em",
  borderRadius: 3,
  font: "inherit",
  cursor: "pointer",
  ":focus-visible": { outline: "2px solid white", outlineOffset: 3 },
});
export const primary = style([
  button,
  { background: "#e8ad76", borderColor: "#e8ad76", color: "#161713" },
]);

export const pickers = style({
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  gap: "0.7rem 1.5rem",
  marginBottom: ".7rem",
});
export const picker = style({
  display: "inline-flex",
  alignItems: "center",
  gap: ".6rem",
  fontSize: ".85rem",
});
export const pickerInput = style({ maxWidth: "13rem", font: "inherit" });

export const presetDropHint = style({
  position: "fixed",
  inset: 8,
  zIndex: 1,
  pointerEvents: "none",
  display: "grid",
  placeItems: "center",
  border: "2px dashed #e8ad76",
  background: "rgb(16 17 19 / 65%)",
  color: "white",
  fontSize: "clamp(1rem, 3vw, 2rem)",
});

export const transport = style({ display: "flex", alignItems: "center", gap: "1.5rem" });
export const dial = style({
  display: "grid",
  justifyItems: "center",
  gap: ".4rem",
  fontSize: ".75rem",
  fontVariantNumeric: "tabular-nums",
  whiteSpace: "nowrap",
});
export const dialKnob = style({ width: 64 });
