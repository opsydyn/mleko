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
