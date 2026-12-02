import type { Html } from "effect/ui/html";
import { Style, When } from "@pleat/core";
import { css } from "@pleat/ui";

import { present, spelled } from "./decide";

// The site's own buttons: the ones that choose what a demonstration shows, as against
// the controls being demonstrated. They are drawn as the small interlocked keys on a
// hardware front panel: set in a recessed bank, lettered like a panel legend, and the
// one that is down is lit. Every page uses these, so they look and behave alike.

const ink = "#e8e5dd";
const dim = "#9a9c96";
// The site's accent, the same blue the controls take by default.
const lamp = "#3aa0ff";
const lettering = {
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
  fontSize: "10px",
  lineHeight: "1",
  letterSpacing: "0.07em",
  textTransform: "uppercase",
} as const;

const key = Style.make({
  ...lettering,
  position: "relative",
  height: "22px",
  padding: "0 8px",
  border: "0",
  borderRadius: "3px",
  background: "linear-gradient(180deg, #292b30, #1d1f22)",
  boxShadow: "inset 0 1px 0 rgb(255 255 255 / 0.08), 0 1px 0 rgb(0 0 0 / 0.5)",
  color: dim,
  whiteSpace: "nowrap",
  cursor: "pointer",
}).pipe(
  Style.when(When.hover, { color: ink }),
  Style.when(When.active, { background: "#17181b", boxShadow: "inset 0 1px 3px rgb(0 0 0 / 0.8)" }),
  Style.when(When.focusVisible, {
    outline: `2px solid ${lamp}`,
    outlineOffset: "1px",
    zIndex: "1",
  }),
  // Down, and lit: pushed into the panel, with a lamp along its lower edge.
  Style.when(When.pressed, {
    background: "linear-gradient(180deg, #141517, #1a1c1f)",
    boxShadow: "inset 0 1px 3px rgb(0 0 0 / 0.85)",
    color: ink,
  }),
  Style.when(When.all(When.pressed, When.after), {
    content: '""',
    position: "absolute",
    left: "7px",
    right: "7px",
    bottom: "2px",
    height: "2px",
    borderRadius: "1px",
    background: lamp,
    boxShadow: `0 0 5px ${lamp}`,
    pointerEvents: "none",
  }),
  Style.when(When.disabled, { opacity: "0.35", cursor: "not-allowed" }),
  // Under a finger rather than a mouse, a key is tall enough to hit.
  Style.when(When.media("(pointer: coarse)"), {
    height: "32px",
    padding: "0 11px",
    fontSize: "11px",
  }),
);
// The recess a row of keys sits in. Keys that do not fit go on to another row.
const bank = Style.make({
  display: "inline-flex",
  flexWrap: "wrap",
  gap: "1px",
  padding: "2px",
  borderRadius: "5px",
  background: "#0a0b0c",
  boxShadow: "inset 0 1px 2px rgb(0 0 0 / 0.9), 0 1px 0 rgb(255 255 255 / 0.06)",
});
const legend = Style.make({ ...lettering, color: dim });
const beside = Style.make({ display: "inline-flex", alignItems: "center", gap: "8px" });
const above = Style.make({ display: "grid", justifyItems: "start", gap: "6px" });
// Legends in a column of their own, so a stack of banks lines up.
const aligned = Style.make({
  display: "grid",
  gridTemplateColumns: "64px auto",
  justifyContent: "start",
  alignItems: "center",
  gap: "8px",
});
const layouts = { Beside: beside, Above: above, Aligned: aligned };

/** A row of banks and keys, wrapping as the page narrows. */
export const keyRow = Style.make({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "8px 18px",
  ...lettering,
  color: dim,
});

/**
 * A bank of keys of which one is down: a choice among a few named things. The legend
 * names the choice, beside the bank or above it.
 */
export const KeyBank = <M, A extends string>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly options: ReadonlyArray<A>;
    readonly value: A;
    readonly pick: (option: A) => M;
    /** What each key says, where that is not its name. */
    readonly titles?: Readonly<Partial<Record<A, string>>> | undefined;
    /** Keys that cannot be chosen just now. */
    readonly allowed?: ((option: A) => boolean) | undefined;
    readonly legend?: keyof typeof layouts | undefined;
  },
) =>
  h.div
    .key(options.label)
    .attrs({ role: "group", "aria-label": options.label })
    .pipe(css(layouts[options.legend ?? "Beside"]))
    .children(
      h.span.attr("aria-hidden", "true").pipe(css(legend)).children(options.label),
      h.div.pipe(css(bank)).children(
        options.options.map((name) =>
          h.button
            .key(name)
            .attrs({ type: "button", "aria-pressed": spelled(name === options.value) })
            .attr("disabled", present(options.allowed?.(name) === false))
            .pipe(css(key))
            .on("click", options.pick(name))
            .children(options.titles?.[name] ?? name),
        ),
      ),
    );

/** One key that stays down while something is on. */
export const ToggleKey = <M>(
  h: Html.H<M>,
  options: { readonly text: string; readonly on: boolean; readonly message: M },
) =>
  h.span
    .key(options.text)
    .pipe(css(bank))
    .children(
      h.button
        .attrs({ type: "button", "aria-pressed": spelled(options.on) })
        .pipe(css(key))
        .on("click", options.message)
        .children(options.text),
    );

/** One key that does something each time it is pressed. */
export const ActionKey = <M>(
  h: Html.H<M>,
  options: { readonly text: string; readonly message: M },
) =>
  h.span
    .key(options.text)
    .pipe(css(bank))
    .children(
      h.button
        .attr("type", "button")
        .pipe(css(key))
        .on("click", options.message)
        .children(options.text),
    );
