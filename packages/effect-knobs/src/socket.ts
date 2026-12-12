import type { Html } from "effect/ui/html";
import { Style, When } from "@pleat/core";
import { css } from "@pleat/ui";

import { present } from "./decide.ts";
import { forced, tokens } from "./skin.ts";
import { turnedMetal } from "./sockets.ts";

// A bit: a 3.5 mm jack socket in a panel, seen face-on: its washer, the hex nut that holds
// it, the threaded bushing and the bore a plug goes into. It fills its host, which is what
// is pressed and named; the socket only shows it. Lengths are shares of its own width.

const held = When.data("held");
const accepts = When.data("accepts");
// In forced colours: a drawn ring for the washer and one for the bushing, and the mouth
// filled in the text colour, so a socket reads as a socket and not a dot.
const forcedRing = (width: string) =>
  Style.when(forced, {
    boxSizing: "border-box",
    background: "Canvas",
    border: `max(1px, ${width}) solid CanvasText`,
    boxShadow: "none",
  });
const part = Style.make({ position: "absolute", pointerEvents: "none", borderRadius: "50%" });
const add = (declarations: Parameters<typeof Style.make>[0]) =>
  Style.merge(Style.make(declarations));
const centred = (size: number) =>
  add({
    width: `${size}%`,
    height: `${size}%`,
    left: `${(100 - size) / 2}%`,
    top: `${(100 - size) / 2}%`,
  });

const socket = Style.make({
  position: "relative",
  display: "block",
  width: "100%",
  aspectRatio: "1",
  containerType: "inline-size",
  pointerEvents: "none",
});

const skin = {
  // The washer, spun on a lathe: fine rings round its face.
  washer: part.pipe(
    centred(82),
    add({
      backgroundImage: `repeating-radial-gradient(circle, rgb(0 0 0 / 0.1) 0 0.6cqi, transparent 0.6cqi 1.6cqi), radial-gradient(circle at 42% 30%, #f2f3f5, #a3a6ac 55%, #6a6d73)`,
      boxShadow: "0 1.5cqi 2.5cqi rgb(0 0 0 / 0.55), inset 0 0.5px 0 rgb(255 255 255 / 0.6)",
    }),
    // A free input, while a cable is held from an output: a fine ring, as a lit panel
    // marking would be, and nothing brighter.
    Style.when(accepts, {
      boxShadow: `0 0 0 0.8cqi color-mix(in srgb, ${tokens.accent} 70%, transparent), 0 1.5cqi 2.5cqi rgb(0 0 0 / 0.55)`,
    }),
    forcedRing("3cqi"),
    Style.when(When.all(forced, accepts), { borderColor: "Highlight" }),
  ),
  // The hex nut: its six flats catch the light from above at different strengths.
  nut: part.pipe(
    centred(64),
    add({
      borderRadius: "0",
      clipPath: "polygon(25% 6%, 75% 6%, 100% 50%, 75% 94%, 25% 94%, 0 50%)",
      background:
        // From 30deg each band is one flat: upper right, lower right, bottom, lower left,
        // upper left, top, lit from above and a little to the left.
        "conic-gradient(from 30deg, #c9ccd1 0 60deg, #7b7e84 60deg 120deg, #63666c 120deg 180deg, #a3a6ac 180deg 240deg, #f6f7f8 240deg 300deg, #eef0f2 300deg 360deg)",
    }),
    Style.when(forced, { display: "none" }),
  ),
  // The threaded bushing the nut runs on, its threads seen end-on as rings.
  bushing: part.pipe(
    centred(42),
    add({
      backgroundImage: `repeating-radial-gradient(circle, rgb(0 0 0 / 0.28) 0 0.5cqi, transparent 0.5cqi 1.4cqi), ${turnedMetal}`,
      boxShadow: "inset 0 0.8cqi 1.4cqi rgb(0 0 0 / 0.5)",
    }),
    forcedRing("2.5cqi"),
  ),
  // The bore the plug goes into.
  bore: part.pipe(
    centred(24),
    add({ background: "#040405", boxShadow: "inset 0 1.2cqi 1.6cqi rgb(0 0 0 / 1)" }),
    Style.when(held, { boxShadow: `inset 0 1.2cqi 1.6cqi #000, 0 0 0 0.8cqi ${tokens.accent}` }),
    Style.when(forced, { background: "CanvasText", boxShadow: "none" }),
    Style.when(When.all(forced, held), { background: "Highlight", boxShadow: "none" }),
  ),
};

/**
 * A jack socket, as decoration. `held` marks the bore whose cable is in the user's hand;
 * `accepts` rings the washer of a free socket the held cable may go into.
 */
export const Socket = <M>(
  h: Html.H<M>,
  options: { readonly held?: boolean | undefined; readonly accepts?: boolean | undefined } = {},
) =>
  h.span
    .attrs({ "aria-hidden": "true", "data-socket": "" })
    .pipe(css(socket))
    .children(
      h.span.attr("data-accepts", present(options.accepts === true)).pipe(css(skin.washer)),
      h.span.pipe(css(skin.nut)),
      h.span.pipe(css(skin.bushing)),
      h.span.attr("data-held", present(options.held === true)).pipe(css(skin.bore)),
    );
