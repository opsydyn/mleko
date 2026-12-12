import { Style, When } from "@pleat/core";

import { faces, forced, forcedFocus, tokens } from "./skin.ts";

// The look shared by the rack's lists, the patch sheet and the module list: quiet engraved
// rows, each with a mark, its words and at most one button.

/** Kept for a screen reader, out of sight. */
export const visuallyHidden = Style.make({
  position: "absolute",
  width: "1px",
  height: "1px",
  overflow: "hidden",
  clipPath: "inset(50%)",
  whiteSpace: "nowrap",
});

export const listSkin = {
  root: Style.make({
    fontFamily: faces.engraved,
    fontSize: "13px",
    color: "#e8e6e1",
    outline: "none",
    borderRadius: "3px",
  }).pipe(
    // Focus lands here when the last cable comes out: show where it went.
    Style.when(When.focusVisible, { outline: `2px solid ${tokens.accent}`, outlineOffset: "4px" }),
    Style.when(forcedFocus, { outline: "2px solid Highlight" }),
  ),
  rows: Style.make({ listStyle: "none", margin: "0", padding: "0", display: "grid", gap: "2px" }),
  row: Style.make({
    display: "grid",
    gridTemplateColumns: "auto minmax(0, 1fr) auto",
    alignItems: "center",
    gap: "10px",
    minHeight: "32px",
    padding: "2px 4px 2px 8px",
    borderBottom: "1px solid rgb(255 255 255 / 0.07)",
  }),
  // A plug's back in the cable's colour, as the cable is drawn over the rack.
  swatch: Style.make({
    width: "12px",
    height: "12px",
    borderRadius: "50%",
    flexShrink: "0",
    // Lit from above as the plugs are, with a faint rim so a black cable still shows on a
    // dark panel.
    backgroundImage:
      "radial-gradient(circle at 38% 30%, rgb(255 255 255 / 0.4), rgb(255 255 255 / 0) 50%, rgb(0 0 0 / 0.35))",
    boxShadow: "inset 0 0 0 1px rgb(255 255 255 / 0.2), 0 1px 1px rgb(0 0 0 / 0.5)",
  }),
  route: Style.make({ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }),
  // Drawn, not lettered, so the row's text reads "Oscillator out to Filter in".
  arrow: Style.make({
    display: "inline-block",
    width: "14px",
    height: "8px",
    margin: "0 7px",
    verticalAlign: "middle",
    background: "rgb(255 255 255 / 0.45)",
    clipPath: "polygon(0 40%, 62% 40%, 62% 0, 100% 50%, 62% 100%, 62% 60%, 0 60%)",
  }).pipe(
    // The browser would drop the arrow's fill with colours forced: draw it in the text colour.
    Style.when(forced, { forcedColorAdjust: "none", background: "CanvasText" }),
  ),
  // A row's one action: Unpatch, Add, Remove.
  button: Style.make({
    appearance: "none",
    minHeight: "28px",
    padding: "0 10px",
    border: "1px solid rgb(255 255 255 / 0.18)",
    borderRadius: "3px",
    background: "transparent",
    color: "inherit",
    font: "inherit",
    fontSize: "12px",
    letterSpacing: "0.04em",
    cursor: "pointer",
  }).pipe(
    Style.when(When.hover, { background: "rgb(255 255 255 / 0.08)" }),
    Style.when(When.focusVisible, { outline: `2px solid ${tokens.accent}`, outlineOffset: "2px" }),
    Style.when(forcedFocus, { outline: "2px solid Highlight" }),
  ),
  empty: Style.make({ margin: "0", padding: "8px", color: "rgb(255 255 255 / 0.55)" }),
  caption: Style.make({
    margin: "12px 0 4px",
    padding: "0 8px",
    fontSize: "11px",
    letterSpacing: "0.12em",
    textTransform: "uppercase",
    color: "rgb(255 255 255 / 0.55)",
  }).pipe(Style.when(forced, { color: "CanvasText" })),
  // A default is no cable: a ring where a cable's plug would be.
  ring: Style.make({
    width: "12px",
    height: "12px",
    boxSizing: "border-box",
    borderRadius: "50%",
    border: "1.5px dashed rgb(255 255 255 / 0.5)",
  }).pipe(Style.when(forced, { borderColor: "CanvasText" })),
  quiet: Style.make({ color: "rgb(255 255 255 / 0.7)" }).pipe(
    Style.when(forced, { color: "CanvasText" }),
  ),
};
