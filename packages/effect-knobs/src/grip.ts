import type { Html } from "effect/ui/html";
import { Style } from "@pleat/core";
import { css } from "@pleat/ui";

import { forced } from "./skin.ts";

// A bit: a finger grip, six raised dots in two rows, printed where a part is picked up.
// It fills its host, which is what the hand or the keyboard acts on; the grip only shows
// where. The dots are in the text colour.

const dots = "radial-gradient(circle, currentColor 32%, transparent 38%) 0 0 / 33.33% 50% repeat";

const grip = Style.make({
  display: "block",
  width: "100%",
  height: "100%",
  pointerEvents: "none",
  background: dots,
}).pipe(
  // The browser would drop the dots with colours forced, and with them the only sign of
  // where to take hold: drawn in the text colour alone, they may stay.
  Style.when(forced, {
    forcedColorAdjust: "none",
    background: dots.replace("currentColor", "CanvasText"),
  }),
);

/** A finger grip, as decoration. It fills its host: put it in what is picked up. */
export const Grip = <M>(h: Html.H<M>) =>
  h.span.attrs({ "aria-hidden": "true", "data-grip": "" }).pipe(css(grip));
