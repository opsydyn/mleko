import { Style } from "@pleat/core";
import { css } from "@pleat/ui";
import { Legend, Panel } from "@opsydyn/effect-knobs";
import type { Html } from "effect/ui/html";

// What the desk's three modules share: each is a cream matte panel, the dress the app's
// Mleko theme gives its own, with its name printed at the top and its controls beneath.

const module = Style.make({
  display: "grid",
  alignContent: "start",
  justifyItems: "center",
  gap: "18px",
  height: "100%",
  padding: "18px 18px 22px",
});
const name = Style.make({ justifySelf: "start" });

/** The module's panel. Give it `Title` first, then the controls. */
export const Module = <M>(h: Html.H<M>, label: string) =>
  Panel(h, { label, finish: "Matte", colourway: "Cream" }).pipe(css(module));
export const Title = <M>(h: Html.H<M>, label: string) =>
  h.div.pipe(css(name)).children(Legend(h, label, { size: "Large", tone: "Ink" }));

/** A control with its printed name beneath. */
export const captioned = Style.make({ display: "grid", justifyItems: "center", gap: "6px" });
export const row = Style.make({
  display: "flex",
  alignItems: "end",
  justifyContent: "center",
  gap: "18px",
  flexWrap: "wrap",
});
