import type { Html } from "effect/ui/html";
import { Global, Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";

import { given } from "./decide.ts";
import { faces, tokens } from "./skin.ts";
import { recess } from "./surface.ts";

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
const travel = Global.keyframes("effect-knobs-ticker-travel", {
  "0%, 18%": { transform: "translateX(0)" },
  "82%, 100%": { transform: "translateX(min(0px, calc(100cqi - 100%)))" },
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
const moving = Style.make({}).pipe(
  Style.when(When.motionSafe, {
    display: "inline-block",
    animation: `${travel} 11s ease-in-out infinite alternate`,
  }),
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
