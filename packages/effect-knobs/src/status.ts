import type { Html } from "effect/ui/html";
import { Global, Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";

import { given } from "./decide.ts";
import { faces, forced, tokens } from "./skin.ts";
import { recess } from "./bezel.ts";

// The colour the message is lit in: the caller's if given, otherwise the material's accent.
const ink = Var.string("status-ink", { fallback: `${tokens.accent}` });
// Every size in the pane is so many of this, so a surface can scale the line with itself.
const unit = Var.string("status-unit", { fallback: "1px" });
const of = (count: number) => `calc(${count} * ${unit})`;

// The same recess as every other display, one line deep.
const pane = recess.pipe(
  Style.merge(
    Style.make({
      display: "flex",
      alignItems: "center",
      minWidth: "0",
      overflow: "hidden",
      padding: `${of(5)} ${of(10)}`,
      color: ink,
    }),
  ),
);
const line = Style.make({
  display: "block",
  flex: "1",
  minWidth: "0",
  // One line, always: a message that wrapped would make the pane taller and shove
  // whatever sits beside it. A message too long for the pane is cut short.
  overflow: "hidden",
  whiteSpace: "nowrap",
  textOverflow: "ellipsis",
  fontFamily: faces.display,
  fontSize: `max(9px, ${of(11)})`,
  lineHeight: "1.3",
  letterSpacing: "0.04em",
  textShadow: `0 0 6px color-mix(in srgb, ${ink} 55%, transparent)`,
});

/**
 * A message line: one line of text on a display, saying what the instrument has just
 * done or is doing. It is a status, so a screen reader announces each new message
 * without moving focus. It only displays.
 */
export const StatusLine = <M>(
  h: Html.H<M>,
  options: {
    readonly text: string;
    /** An id for the line itself, for a caller that writes its messages there directly. */
    readonly id?: string | undefined;
    /** The colour of the lit text, as any CSS colour. */
    readonly ink?: string | undefined;
  },
) =>
  h.div
    .attr("data-status-line", "")
    .pipe(
      css(
        pane,
        given(options.ink, (colour) => Var.bind(ink, colour)),
      ),
    )
    .children(
      h.output.attrs({ role: "status", id: options.id }).pipe(css(line)).children(options.text),
    );

// A line too long for its pane travels to its far end and back, resting at each. The
// distance is the line's own width less the pane's, and nothing where the line fits, so
// a short line stays where it is.
//
// Where the line runs on past an edge of the pane it fades out there, as lettering does
// behind the edge of a display's window, and is never cut off mid-letter. It fades only
// at an edge with more of the line beyond it: resting at its start the line is whole on
// the left and fades on the right, at its end the other way about, and a line that fits
// fades nowhere.
//
// The fade is a mask on the line itself, in three parts laid end to end: a fade in, a
// solid stretch, and a fade out. The solid stretch is the pane's width less one fade, and
// the three travel along the line as the line travels across the pane, so they stay over
// what the pane shows. A part placed by a percentage is moved by that share of the
// line's width less its own, which for the solid stretch is the line's travel and a fade
// more: that fade is what slides one fade out of the pane at each end of the journey.
// The longest a fade is.
const fade = "1.5em";
// A fade's width on this line: as much of the line as its pane cannot show, up to the
// longest. A line that fits has none, and one only a few pixels too long fades over
// those few and no more.
const fadeHere = `clamp(0px, calc(100% - 100cqi), ${fade})`;
// A fade is drawn in a part two of the longest fade wide, less its own width, with its
// solid end one longest fade from the part's far edge. So the part's place is the same
// whatever the fade's width, and each fade's own width is known where it is drawn: it is
// what the part lacks of two.
const fadePart = `calc(2 * ${fade} - ${fadeHere})`;
// The solid stretch laps a little under each fade's solid end, so no seam shows between
// them wherever a part falls between two pixels.
const lap = "1.5px";
const travel = Global.keyframes("effect-knobs-ticker-travel", {
  "0%, 18%": {
    transform: "translateX(0)",
    maskPosition: `calc(0% - ${fade}) 0, calc(0% - ${lap}) 0, calc(0% + 100cqi - ${fade}) 0`,
  },
  "82%, 100%": {
    transform: "translateX(min(0px, calc(100cqi - 100%)))",
    maskPosition: `calc(100% + ${fade} - 100cqi) 0, calc(100% + ${lap}) 0, calc(100% + ${fade}) 0`,
  },
});
const window = Style.make({
  display: "block",
  minWidth: "0",
  overflow: "hidden",
  whiteSpace: "nowrap",
  // Where motion is unwelcome the line stays still, cut short, with the whole of it in
  // the pane's tooltip.
  textOverflow: "ellipsis",
  containerType: "inline-size",
});
// Most of each fade's falling away is in its outer half, so an edge the fade has only
// half reached is already soft. Its stops are measured in its part, where the fade runs
// from the part's width less the longest fade, to the longest fade.
const fading = (towards: "left" | "right") =>
  `linear-gradient(to ${towards}, #000 calc(100% - ${fade}), rgb(0 0 0 / 0.2) calc(55% - 0.1 * ${fade}), transparent ${fade})`;
const moving = Style.make({}).pipe(
  Style.when(When.motionSafe, {
    display: "inline-block",
    animation: `${travel} 11s ease-in-out infinite alternate`,
    maskImage: `${fading("left")}, linear-gradient(#000, #000), ${fading("right")}`,
    maskRepeat: "no-repeat",
    maskSize: `${fadePart} 100%, calc(100cqi - ${fadeHere} + 2 * ${lap}) 100%, ${fadePart} 100%`,
  }),
  // With colours forced every letter keeps its full contrast: the line travels unfaded.
  // Said of the same moving line the fade is, so that it is the later word on it.
  Style.when(When.all(When.motionSafe, forced), { maskImage: "none" }),
);

/**
 * A line of text that is never cut short: a track's title, say. Where it is wider than
 * the room it has, it travels slowly to its end and back, as the display of a CD player
 * does. It takes its face, size and colour from where it is put. With motion reduced it
 * stays still and is cut short, and its tooltip holds the whole line.
 */
export const Ticker = <M>(h: Html.H<M>, options: { readonly text: string }) =>
  h.div
    .attrs({ "data-ticker": "", title: options.text })
    .pipe(css(window))
    .children(h.span.pipe(css(moving)).children(options.text));
