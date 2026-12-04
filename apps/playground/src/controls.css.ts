import { style } from "@vanilla-extract/css";

export const button = style({
  marginRight: 6,
  background: "#25292a",
  // Its own light text, whatever colour the panel it sits on prints in.
  color: "#e8e5dd",
  border: "1px solid #62615d",
  // Narrow at the sides, so three still fit to a row with their icons.
  padding: ".65em .6em",
  borderRadius: 3,
  font: "inherit",
  cursor: "pointer",
  // The icon sits before the word, on its centre line.
  display: "inline-flex",
  alignItems: "center",
  gap: ".35em",
  ":focus-visible": { outline: "2px solid white", outlineOffset: 3 },
});
export const primary = style([
  button,
  { background: "#e8ad76", borderColor: "#e8ad76", color: "#161713" },
]);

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
