import type { Html } from "effect/ui/html";

import { SynthPanel } from "./synth-panel.ts";

// A bit: a blank panel, plain and screwed in, filling the units a row has no module for,
// as a real rack's gaps are filled so the case is closed. It says nothing.

/** A blank panel `width` units wide, as decoration. */
export const Blank = <M>(h: Html.H<M>, options: { readonly width: number }) =>
  SynthPanel(h, { title: "", width: options.width, finish: "Matte", screws: true }).attrs({
    "aria-hidden": "true",
    "data-blank": "",
  });
