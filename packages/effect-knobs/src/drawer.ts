import type { Html } from "effect/ui/html";
import { Style, When } from "@pleat/core";
import { css } from "@pleat/ui";

import { present } from "./decide.ts";
import { forced } from "./skin.ts";

// A bit: a drawer that slides in from the right edge of the window over whatever is
// there, for what a desk keeps to hand but need not show: lists, settings. Shut, it is
// out of the window and inert, so no key or reader reaches what is in it. The caller
// decides when it is open, and puts in it what it holds.

const reduced = When.media("(prefers-reduced-motion: reduce)");

const drawer = Style.make({
  position: "fixed",
  top: "0",
  right: "0",
  bottom: "0",
  zIndex: "30",
  width: "min(400px, 92vw)",
  overflowY: "auto",
  boxSizing: "border-box",
  padding: "20px 22px",
  display: "grid",
  alignContent: "start",
  gap: "18px",
  background: "linear-gradient(180deg, #1b1e20f7, #121415f7)",
  borderLeft: "1px solid #ffffff1f",
  boxShadow: "-18px 0 40px rgb(0 0 0 / 0.55)",
  transform: "translateX(102%)",
  visibility: "hidden",
  transition: "transform 220ms cubic-bezier(0.2, 0.7, 0.2, 1), visibility 0s linear 220ms",
}).pipe(
  Style.when(When.data("drawer-open"), {
    transform: "none",
    visibility: "visible",
    transition: "transform 220ms cubic-bezier(0.2, 0.7, 0.2, 1), visibility 0s",
  }),
  Style.when(reduced, { transition: "none" }),
  Style.when(forced, {
    background: "Canvas",
    borderLeft: "1px solid CanvasText",
    boxShadow: "none",
  }),
);

/**
 * A drawer at the window's right edge, open or shut, named for a reader. Put what it
 * holds in it; it says nothing itself.
 */
export const Drawer = <M>(
  h: Html.H<M>,
  options: { readonly open: boolean; readonly label: string },
) =>
  h.aside
    .attr("aria-label", options.label)
    .attr("data-drawer", "")
    .attr("data-drawer-open", present(options.open))
    .attr("inert", present(!options.open))
    .pipe(css(drawer));
