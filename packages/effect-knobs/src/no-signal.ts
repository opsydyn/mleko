import type { Html } from "effect/ui/html";
import { Style } from "@pleat/core";
import { css } from "@pleat/ui";

import { faces, forced } from "./skin.ts";

// A bit: what a screen shows with nothing reaching it. Not plain black, which reads as
// broken or slow: the screen's name, and that no picture is reaching it, over a dark
// field with the faint lines of a raster. It fills its host, the screen, and says what it
// shows: a screen with nothing on it is worth knowing about.

const field = Style.make({
  position: "relative",
  display: "grid",
  placeContent: "center",
  justifyItems: "center",
  gap: "0.5em",
  width: "100%",
  height: "100%",
  boxSizing: "border-box",
  padding: "1em",
  fontFamily: faces.display,
  textAlign: "center",
  color: "#8f9599",
  backgroundColor: "#07090a",
  backgroundImage: [
    // The raster's lines, so the screen reads as on, and empty.
    "repeating-linear-gradient(180deg, rgb(255 255 255 / 0.025) 0 1px, transparent 1px 3px)",
    // A little light left in the middle of the tube.
    "radial-gradient(ellipse at 50% 45%, rgb(120 140 150 / 0.08), transparent 70%)",
  ].join(", "),
}).pipe(Style.when(forced, { backgroundImage: "none", background: "Canvas", color: "CanvasText" }));
const name = Style.make({
  fontSize: "clamp(11px, 1.2em, 22px)",
  letterSpacing: "0.2em",
  textTransform: "uppercase",
  color: "#c3c8cb",
}).pipe(Style.when(forced, { color: "CanvasText" }));
const caption = Style.make({ fontSize: "clamp(9px, 0.8em, 13px)", letterSpacing: "0.08em" });

/** What screen `name` shows when no picture reaches it. */
export const NoSignal = <M>(h: Html.H<M>, options: { readonly name: string }) =>
  h.div
    .attrs({ role: "img", "aria-label": `${options.name}: no picture`, "data-no-signal": "" })
    .pipe(css(field))
    .children(
      h.span.attr("aria-hidden", "true").pipe(css(name)).children(options.name),
      h.span.attr("aria-hidden", "true").pipe(css(caption)).children("No picture"),
    );
