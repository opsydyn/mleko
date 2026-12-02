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
// A little larger than the letters beside it, as a legend's mark is.
export const buttonIcon = style({ display: "grid", width: "1.1em", height: "1.1em" });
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

export const transport = style({
  display: "flex",
  alignItems: "flex-end",
  justifyContent: "space-between",
  flexWrap: "wrap",
  gap: "1rem 1.5rem",
});
// The pickers and buttons give way first, so the dials stay beside them.
export const transportMain = style({ flex: "1 1 18rem", minWidth: 0 });
export const dials = style({ display: "flex", alignItems: "flex-end", gap: ".25rem" });
export const dial = style({
  display: "grid",
  justifyItems: "center",
  gap: ".4rem",
  fontSize: ".75rem",
  fontVariantNumeric: "tabular-nums",
  whiteSpace: "nowrap",
  // A fixed width, so a readout changing length cannot move the controls about.
  width: "5.25rem",
  textAlign: "center",
  userSelect: "none",
});
export const dialKnob = style({ width: 64 });
// Tall and narrow, so the jack stands as high as the knobs beside it.
export const dialJack = style({ width: 34 });
export const dialJog = style({ width: 84 });
export const dialFader = style({ width: 34 });
// The waveform runs the full width, above the rest of the transport.
export const wave = style({ flex: "1 1 100%" });
// A pair of output meters, as tall as the fader beside them.
// The fader and its meters share one cell, so the meters add no width to the row.
export const levelRow = style({ display: "flex", alignItems: "flex-start", gap: 6 });
export const meters = style({ display: "flex", gap: 3, height: 96 });
export const meterBar = style({ width: 9 });
