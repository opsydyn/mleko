import { Html } from "effect/ui/html";
import { UiSchema } from "effect/ui";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Match, Schema } from "effect";

import { given, present } from "./decide.ts";
import { faces, tokens } from "./skin.ts";
import { recess } from "./bezel.ts";

// A window to type into: a caption printed on the panel above a recessed display, with
// what has been typed lit in it. It is the one control that takes words, such as where a
// library is, who is asking, or what to look for.

/** What an entry reports: each change to what is typed, and Enter pressed to act on it. */
export const EntryEvent = UiSchema.TaggedEnum({
  Changed: { value: Schema.String },
  Submitted: { value: Schema.String },
});
export type EntryEvent = (typeof EntryEvent)["Type"];

const kinds = ["Text", "Secret", "Address", "Search"] as const;

const Props = Schema.Struct({
  /** What the entry is for, for assistive technology, e.g. "Library address". */
  label: Schema.String,
  /** Printed above the window, e.g. "ADDRESS". */
  legend: Schema.String,
  /** What is typed in it. The caller keeps it and passes it back, as with any control. */
  value: Schema.String,
  /**
   * What it takes: words, a secret shown as dots, a web address, or what to search for.
   * Each brings the keyboard and the browser's help that suit it.
   */
  kind: Schema.optionalKey(Schema.Literals(kinds)),
  /** Shown faintly while it is empty, e.g. "http://music.local:4533". */
  placeholder: Schema.optionalKey(Schema.String),
  /** Out of use: dimmed, and it takes nothing. */
  disabled: Schema.optionalKey(Schema.Boolean),
});
type Props = typeof Props.Type;

/** The input's type and the browser's help for each kind. */
const typed = (kind: Props["kind"]) =>
  Match.value(kind ?? "Text").pipe(
    Match.when("Secret", () => ({ type: "password", autocomplete: "current-password" })),
    Match.when("Address", () => ({ type: "url", autocomplete: "url" })),
    Match.when("Search", () => ({ type: "search", autocomplete: "off" })),
    Match.orElse(() => ({ type: "text", autocomplete: "off" })),
  );

/** Enter acts on what is typed; any other key only types. */
const submitting = (key: string, value: string) =>
  Match.value(key).pipe(
    Match.when("Enter", () => EntryEvent.Submitted({ value })),
    Match.orElse(() => undefined),
  );

const ink = Var.string("entry-ink", { fallback: `${tokens.accent}` });
const off = When.data("disabled");

const root = Style.make({ display: "grid", gap: "5px", minWidth: "0" }).pipe(
  Style.when(off, { opacity: "0.45" }),
);
const caption = Style.make({
  fontFamily: faces.engraved,
  fontSize: "9px",
  lineHeight: "1",
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  color: "#8d8f8a",
});
// The same recess as every display; the text in it is lit like one.
const window = recess.pipe(
  Style.merge(
    Style.make({
      display: "block",
      width: "100%",
      minWidth: "0",
      boxSizing: "border-box",
      border: "none",
      padding: "7px 10px",
      color: ink,
      caretColor: ink,
      fontFamily: faces.display,
      fontSize: "12px",
      lineHeight: "1.3",
      letterSpacing: "0.04em",
      textShadow: `0 0 6px color-mix(in srgb, ${ink} 55%, transparent)`,
      outline: "none",
    }),
  ),
  Style.when(When.focusVisible, { outline: `2px solid ${tokens.accent}`, outlineOffset: "2px" }),
  Style.when(When.pseudoElement("::placeholder"), { color: "#5d615e", textShadow: "none" }),
);

// A picker is the same window with a list behind it.
export { caption as entryCaption, root as entryRoot, window as entryWindow };

export const Entry = Html.component({
  name: "Entry",
  props: Props,
  message: EntryEvent,
  events: EntryEvent,
  model: Schema.Null,
}).make({
  init: () => null,
  // What is typed is the caller's, so each event goes straight out.
  update: ($, event) => $.emit(event),
  view: (h) => {
    const { label, legend, value, kind, placeholder, disabled } = h.props;
    const out = disabled === true;
    return h.label
      .attr("data-disabled", present(out))
      .pipe(css(root))
      .children(
        h.span.attr("aria-hidden", "true").pipe(css(caption)).children(legend),
        h.input
          .attrs({ ...typed(kind), "aria-label": label, spellcheck: "false" })
          .attr(
            "placeholder",
            given(placeholder, (text) => text),
          )
          .attr("disabled", present(out))
          .value(value)
          .on("input", ({ value: typedValue }) => EntryEvent.Changed({ value: typedValue }))
          .on("keydown", ({ key }) => submitting(key, value))
          .pipe(css(window)),
      );
  },
});
