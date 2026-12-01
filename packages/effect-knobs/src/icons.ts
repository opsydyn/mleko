import type { Html } from "@effect/ui/html";

// The library's own icons, in one style: each is a single solid piece, as if stamped
// from sheet metal, and every detail is a thin cut with a round end that runs in from
// an edge. The rules are in ICONS.md at the root of the repository. Nothing here is
// taken from an icon library.

export const iconNames = [
  "play",
  "pause",
  "stop",
  "cue",
  "step",
  "return",
  "eject",
  "preset",
  "lineIn",
  "headphones",
  "kill",
  "loop",
  "tempo",
  "lowPass",
  "highPass",
  "level",
  "waveform",
  "meter",
  "jog",
  "pad",
  "record",
] as const;
export type IconName = (typeof iconNames)[number];

/** Each icon's outline, on a 24-unit canvas. */
export const iconPaths: Readonly<Record<IconName, string>> = {
  play: "M6 3 21 12 6 21V12.75H12.5a.75.75 0 0 0 0-1.5H6Z",
  // Two bars, joined at the foot so the piece stays whole.
  pause: "M5 3H10.5V18.5H13.5V3H19V21H5Z",
  stop: "M4 4H11.25V10a.75.75 0 0 0 1.5 0V4H20V20H4Z",
  // A flag: the mark a cue point leaves on the track.
  cue: "M5 2.5H7.5V4H11.25V8.5a.75.75 0 0 0 1.5 0V4H20L16.5 8.5 20 13H7.5V21.5H5Z",
  step: "M4 4 16 11.3V4H20V20H16V12.7L4 20V12.75H9a.75.75 0 0 0 0-1.5H4Z",
  return: "M4 4H8V11.3L20 4V11.25H15a.75.75 0 0 0 0 1.5H20V20L8 12.7V20H4Z",
  eject: "M12 3 21 14V15.25H5.5a.75.75 0 0 0 0 1.5H21V21H3V14Z",
  preset:
    "M5 2.5H14.5L19 7V10.25H8.5a.75.75 0 0 0 0 1.5H19V14.25H8.5a.75.75 0 0 0 0 1.5H19V21.5H5Z",
  lineIn:
    "M10.5 1.5H13.5V3.5L14.5 4.5V5.75H11.5a.75.75 0 0 0 0 1.5H14.5V8.25H11.5a.75.75 0 0 0 0 1.5H14.5V11.5H17V17.5L14.5 21V22.5H9.5V21L7 17.5V11.5H9.5V4.5L10.5 3.5Z",
  headphones:
    "M2.5 12.5A9.5 9.5 0 0 1 21.5 12.5V16.25H18a.75.75 0 0 0 0 1.5H21.5V20.5H16V13.5H19V12.5A7 7 0 0 0 5 12.5V13.5H8V20.5H2.5Z",
  kill: "M8 2.5H16L21.5 8V11.25H7.5a.75.75 0 0 0 0 1.5H21.5V16L16 21.5H8L2.5 16V8Z",
  // An open ring, with the arrowhead that closes it.
  loop: "M12 3A9 9 0 1 0 21 12H17.5A5.5 5.5 0 1 1 12 6.5ZM12 1.5 17.5 4.75 12 8Z",
  tempo: "M8.5 3H11.25V13a.75.75 0 0 0 1.5 0V3H15.5L20 21H4Z",
  lowPass: "M3 7H12C16 7 17 12 21 19V21H8.75V12a.75.75 0 0 0-1.5 0V21H3Z",
  highPass: "M21 7H12C8 7 7 12 3 19V21H15.25V12a.75.75 0 0 1 1.5 0V21H21Z",
  level:
    "M10.5 2.5H13.5V8.5H19V11.25H8.5a.75.75 0 0 0 0 1.5H19V15.5H13.5V21.5H10.5V15.5H5V8.5H10.5Z",
  waveform:
    "M2.5 11H5V7H8V3H11V8H14V5H17V9H19.5V11H21.5V13H19.5V15H17V19H14V16H11V21H8V17H5V13H2.5Z",
  meter:
    "M3 14H7V10H11.5V6H16V2.5H21V21.5H16.75V8.75a.75.75 0 0 0-1.5 0V21.5H12.25V12.75a.75.75 0 0 0-1.5 0V21.5H7.75V16.75a.75.75 0 0 0-1.5 0V21.5H3Z",
  jog: "M12.75 2.53A9.5 9.5 0 1 1 11.25 2.53V9a.75.75 0 0 0 1.5 0Z",
  pad: "M3.5 3.5H11.25V9.5a.75.75 0 0 0 1.5 0V3.5H20.5V11.25H14.5a.75.75 0 0 0 0 1.5H20.5V20.5H12.75V14.5a.75.75 0 0 0-1.5 0V20.5H3.5V12.75H9.5a.75.75 0 0 0 0-1.5H3.5Z",
  record: "M21.47 11.25A9.5 9.5 0 1 0 21.47 12.75H14a.75.75 0 0 1 0-1.5Z",
};

/**
 * One of the library's icons, drawn in the colour of the text beside it and sized by
 * whatever holds it. It is hidden from assistive technology: name the control it is on.
 */
export const Icon = <M>(h: Html.H<M>, name: IconName) =>
  h.svg
    .attrs({ viewBox: "0 0 24 24", fill: "currentColor", "aria-hidden": "true" })
    .attr("data-icon", name)
    .children(h.path.attr("d", iconPaths[name]));
