import type { Html } from "effect/ui/html";
import { Global, Style, When } from "@pleat/core";
import { css } from "@pleat/ui";

import { faces, forced, tokens } from "./skin.ts";
import { surface } from "./surface.ts";

// A bit: the marking a module shows while a file is dragged. While a file is anywhere over
// the page, every module that would take it is marked faintly, so the user sees where it
// can go; over one, that module's mark lights and says what it will do. It lies over its
// host, which must be positioned, and takes no pointer: the host takes the drop. What a
// drop did is the caller's to say, in its own words, where a screen reader hears it.

/** Whether a file is being dragged: not at all, somewhere on the page, or over this. */
export const dropStates = ["Hidden", "Ready", "Over"] as const;
export type DropState = (typeof dropStates)[number];

// The dashes march slowly round a well with a file over it, as long as motion is welcome.
const march = Global.keyframes("effect-knobs-drop-march", {
  from: { backgroundPosition: "0 0, 0 100%, 0 0, 100% 0" },
  to: { backgroundPosition: "12px 0, -12px 100%, 0 -12px, 100% 12px" },
});
const dashes = (colour: string) =>
  [
    `linear-gradient(90deg, ${colour} 50%, transparent 50%) 0 0 / 12px 1.5px repeat-x`,
    `linear-gradient(90deg, ${colour} 50%, transparent 50%) 0 100% / 12px 1.5px repeat-x`,
    `linear-gradient(0deg, ${colour} 50%, transparent 50%) 0 0 / 1.5px 12px repeat-y`,
    `linear-gradient(0deg, ${colour} 50%, transparent 50%) 100% 0 / 1.5px 12px repeat-y`,
  ].join(", ");

const well = Style.make({
  position: "absolute",
  inset: "4px",
  zIndex: "3",
  display: "grid",
  placeItems: "center",
  borderRadius: "6px",
  pointerEvents: "none",
  padding: "8px",
});
const states: Readonly<Record<DropState, Style.Style>> = {
  Hidden: well.pipe(Style.merge(Style.make({ display: "none" }))),
  // Faint: a file is on its way somewhere, and this would take it. Drawn in the panel's
  // ink, so it shows on a light panel as on a dark one.
  Ready: well.pipe(
    Style.merge(
      Style.make({ background: dashes(`color-mix(in srgb, ${surface.ink} 45%, transparent)`) }),
    ),
    Style.when(forced, { forcedColorAdjust: "none", background: dashes("CanvasText") }),
  ),
  // Lit: let go here. The well dims what is under it, and its words sit on a plate of
  // their own, so they never run into the panel's legends.
  Over: well.pipe(
    Style.merge(
      Style.make({
        background: `${dashes(`${tokens.accent}`)}, rgb(4 8 12 / 0.6)`,
        boxShadow: `inset 0 0 18px color-mix(in srgb, ${tokens.accent} 35%, transparent)`,
      }),
    ),
    Style.when(When.motionSafe, { animation: `${march} 0.8s linear infinite` }),
    Style.when(forced, {
      forcedColorAdjust: "none",
      background: `${dashes("Highlight")}, Canvas`,
      boxShadow: "none",
    }),
    Style.when(When.all(forced, When.motionSafe), { animation: "none" }),
  ),
};

// The words: what a drop will do, shown only while the file is over the well.
const caption = Style.make({
  padding: "5px 9px",
  borderRadius: "4px",
  fontFamily: faces.engraved,
  fontSize: "11px",
  fontWeight: "600",
  lineHeight: "1.2",
  letterSpacing: "0.12em",
  textTransform: "uppercase",
  textAlign: "center",
  color: "#f2f4f5",
  background: "rgb(4 8 12 / 0.92)",
  boxShadow: `0 0 0 1px color-mix(in srgb, ${tokens.accent} 60%, transparent)`,
}).pipe(
  Style.when(forced, {
    color: "CanvasText",
    background: "Canvas",
    border: "1px solid CanvasText",
    boxShadow: "none",
  }),
);
const captions: Readonly<Record<DropState, Style.Style>> = {
  Hidden: caption.pipe(Style.merge(Style.make({ visibility: "hidden" }))),
  Ready: caption.pipe(Style.merge(Style.make({ visibility: "hidden" }))),
  Over: caption,
};

/**
 * The marking over a module a file can be dropped on. `label` says what a drop will do,
 * e.g. "Load preset", and shows while the file is over it.
 */
export const DropWell = <M>(
  h: Html.H<M>,
  options: { readonly state: DropState; readonly label: string },
) =>
  h.span
    .attrs({ "aria-hidden": "true", "data-drop-well": options.state })
    .pipe(css(states[options.state]))
    .children(
      h.span
        .attr("data-part", "caption")
        .pipe(css(captions[options.state]))
        .children(options.label),
    );
