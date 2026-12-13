import { Style } from "@pleat/core";
import { cssClass } from "@pleat/ui";

export const set = cssClass(
  Style.make({
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(104px, 1fr))",
    gap: "10px",
  }),
);
export const tile = cssClass(
  Style.make({
    display: "grid",
    justifyItems: "center",
    gap: "8px",
    padding: "14px 6px 10px",
    border: "1px solid #2a2c30",
    borderRadius: "8px",
    color: "#e8e5dd",
  }),
);
export const bigIcon = cssClass(
  Style.make({
    display: "block",
    width: "48px",
    height: "48px",
  }),
);
export const pixelsIcon = cssClass(
  Style.make({
    display: "block",
    width: "16px",
    height: "16px",
    color: "#8d8f8a",
  }),
);
export const caption = cssClass(
  Style.make({
    fontSize: "11px",
    color: "#8d8f8a",
  }),
);
export const panels = cssClass(
  Style.make({
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    gap: "16px",
  }),
);
const panel = Style.make({
  display: "grid",
  gap: "16px",
  alignContent: "start",
  padding: "18px",
  borderRadius: "14px",
});
export const graphite = cssClass(
  panel,
  Style.make({
    color: "#d8d5cc",
    background: "linear-gradient(180deg, #27292d, #111214)",
    border: "1px solid #1c1d20",
  }),
);
export const cream = cssClass(
  panel,
  Style.make({
    color: "#2a251e",
    background: "linear-gradient(180deg, #f3eddd, #cfc6ae)",
    border: "1px solid #a9a188",
  }),
);
export const faces = cssClass(
  Style.make({
    display: "flex",
    flexWrap: "wrap",
    gap: "12px",
  }),
);
export const face = cssClass(
  Style.make({
    display: "grid",
    placeItems: "center",
    width: "52px",
    height: "52px",
    borderRadius: "50%",
    color: "#1b1c1f",
    background:
      "conic-gradient( from 25deg, #eceef0, #8b8e95 11%, #dfe1e5 24%, #7b7e85 38%, #eef0f2 50%, #8b8e95 61%, #dfe1e5 74%, #7b7e85 88%, #eceef0 )",
    boxShadow: "0 0 0 4px #101012, 0 0 0 5px #3a3c41, 0 3px 5px #000000b3",
  }),
);
export const faceIcon = cssClass(
  Style.make({
    width: "24px",
    height: "24px",
  }),
);
export const legends = cssClass(
  Style.make({
    display: "flex",
    flexWrap: "wrap",
    gap: "8px 14px",
  }),
);
export const legend = cssClass(
  Style.make({
    display: "inline-flex",
    alignItems: "center",
    gap: "5px",
    fontSize: "10px",
    letterSpacing: "0.14em",
    textTransform: "uppercase",
  }),
);
export const smallIcon = cssClass(
  Style.make({
    display: "block",
    width: "16px",
    height: "16px",
  }),
);
export const lamp = cssClass(
  Style.make({
    display: "grid",
    placeItems: "center",
    width: "34px",
    height: "34px",
    borderRadius: "6px",
    background: "#0b1211",
    color: "#f2681d",
    boxShadow: "inset 0 1px 4px #000000e6",
  }),
);
export const lampIcon = cssClass(
  Style.make({
    width: "20px",
    height: "20px",
    filter: "drop-shadow(0 0 3px #f2681db3)",
  }),
);
