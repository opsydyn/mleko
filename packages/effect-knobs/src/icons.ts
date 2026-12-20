import type { Html } from "effect/ui/html";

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
  "next",
  "previous",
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
  "screen",
  "turntable",
  "rack",
  "disco",
  "lists",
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
  // Two arrowheads to a bar: on to the next track, and back to the one before.
  next: "M2.5 4 11 10.6V4L19 10.6V4H21.5V20H19V13.4L11 20V13.4L2.5 20V12.75H7a.75.75 0 0 0 0-1.5H2.5Z",
  previous:
    "M21.5 4 13 10.6V4L5 10.6V4H2.5V20H5V13.4L13 20V13.4L21.5 20V12.75H17a.75.75 0 0 1 0-1.5H21.5Z",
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
  // A picture on its stand.
  screen: "M2.5 4H21.5V17H13.5V19H17V21H7V19H10.5V17H2.5V14.25H16a.75.75 0 0 0 0-1.5H2.5Z",
  // A record under its tonearm, which comes down from its pivot and in at the edge.
  turntable:
    "M2.04 12.25A8 8 0 0 1 17.99 12.59L20 10.58V5H18.5V2H22V11.42L17.41 16.01A8 8 0 0 1 2.04 13.75H9.25a.75.75 0 0 0 0-1.5H2.04Z",
  // Three modules hanging from a rail, a cut between each.
  rack: "M2 3H22V5.5H20V21H15.67V8.75a.75.75 0 0 0-1.5 0V21H9.83V8.75a.75.75 0 0 0-1.5 0V21H4V5.5H2Z",
  // A mirror ball on its stem, with one glint. The one icon made of separate pieces:
  // a mirror ball is its tiles, and no single cut makes a grid.
  disco:
    "M10 1.5H12V6.2H10ZM4.53 9.3L4.9 9.3L4.9 11.4L3.43 11.4A8 8 0 0 1 4.53 9.3ZM3.09 12.8L4.9 12.8L4.9 15.2L3.09 15.2A8 8 0 0 1 3.09 12.8ZM3.43 16.6L4.9 16.6L4.9 18.7L4.53 18.7A8 8 0 0 1 3.43 16.6ZM8.4 6.43L8.4 7.9L6.3 7.9L6.3 7.53A8 8 0 0 1 8.4 6.43ZM6.3 9.3L8.4 9.3L8.4 11.4L6.3 11.4ZM6.3 12.8L8.4 12.8L8.4 15.2L6.3 15.2ZM6.3 16.6L8.4 16.6L8.4 18.7L6.3 18.7ZM6.3 20.1L8.4 20.1L8.4 21.57A8 8 0 0 1 6.3 20.47ZM9.8 6.09A8 8 0 0 1 12.2 6.09L12.2 7.9L9.8 7.9ZM9.8 9.3L12.2 9.3L12.2 11.4L9.8 11.4ZM9.8 12.8L12.2 12.8L12.2 15.2L9.8 15.2ZM9.8 16.6L12.2 16.6L12.2 18.7L9.8 18.7ZM9.8 20.1L12.2 20.1L12.2 21.91A8 8 0 0 1 9.8 21.91ZM15.7 7.53L15.7 7.9L13.6 7.9L13.6 6.43A8 8 0 0 1 15.7 7.53ZM13.6 9.3L15.7 9.3L15.7 11.4L13.6 11.4ZM13.6 12.8L15.7 12.8L15.7 15.2L13.6 15.2ZM13.6 16.6L15.7 16.6L15.7 18.7L13.6 18.7ZM13.6 20.1L15.7 20.1L15.7 20.47A8 8 0 0 1 13.6 21.57ZM17.1 9.3L17.47 9.3A8 8 0 0 1 18.57 11.4L17.1 11.4ZM17.1 12.8L18.91 12.8A8 8 0 0 1 18.91 15.2L17.1 15.2ZM17.1 16.6L18.57 16.6A8 8 0 0 1 17.47 18.7L17.1 18.7ZM19.5 1.8 20.35 4.15 22.7 5 20.35 5.85 19.5 8.2 18.65 5.85 16.3 5 18.65 4.15Z",
  // A sheet of rows: the lists a drawer holds, two cuts from its right edge between them.
  lists: "M3 4H21V8.25H9a.75.75 0 0 0 0 1.5H21V14.25H9a.75.75 0 0 0 0 1.5H21V20H3Z",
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
