import { Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool, Option, Schema } from "effect";

import { present, spelled } from "./decide.ts";
import { Icon } from "./icons.ts";
import { Led } from "./led.ts";
import { forced, tokens } from "./skin.ts";
import { Ticker } from "./status.ts";
import { StepFocus } from "./steps.ts";
import { surface } from "./surface.ts";

// A synth's program memory: a row of numbered program keys, each with a lamp, under a lit
// display naming the program in play. The programs are the caller's, and so is which one
// is in play: a key asks for its program, and the display shows what the caller says.
// With nothing chosen from memory, a program loaded from elsewhere can be named instead.
export const ProgramEvent = UiSchema.TaggedEnum({
  Chosen: { index: Schema.Number },
});

const Message = UiSchema.TaggedEnum({
  Pressed: { index: Schema.Number },
  // Focus moved to this key from the keyboard.
  Focused: { index: Schema.Number },
});
type Message = (typeof Message)["Type"];
const Model = Schema.Struct({ cursor: Schema.Number });

/** The two-figure number a program is shown by: its place in memory, from 0. */
export const programNumber = (index: number) => String(index).padStart(2, "0");

/** What the display shows: the program in play, one loaded from elsewhere, or none. */
export const programReadout = (
  names: ReadonlyArray<string>,
  selected: number,
  elsewhere: string | undefined,
) =>
  Option.match(Option.fromUndefinedOr(names[selected]), {
    onSome: (name) => ({ number: programNumber(selected), name }),
    onNone: () => ({ number: "--", name: elsewhere ?? "No program" }),
  });

const columns = Var.string("program-columns", { fallback: "5" });
// A row of more than five keys, in a host too narrow to give ten of them 24px each, falls
// to rows of five: a key is never smaller than a finger can find. Measured against the
// host's container, as below.
const narrowColumns = Var.string("program-columns-narrow", { fallback: "5" });
const tight = When.container("(max-width: 293px)");
const memory = Style.make({ display: "grid", gap: "7px", width: "100%", minWidth: "0" });
// Too narrow to name a program, as on a slim module on a phone: the display goes, and the
// keys close up, leaving the panel's own slot to name what is loaded. Measured against the
// host's container, where it is one: the memory is none itself, so a host can still size
// it by its contents.
const cramped = When.container("(max-width: 76px)");
// Smaller, beside smaller keys.
const smallDisplay = Style.make({ padding: "3px 6px", fontSize: "10px" });
// A vacuum fluorescent display: cyan-green figures glowing behind smoked glass.
const glow = "#7ff3d4";
const display = Style.make({
  display: "flex",
  alignItems: "baseline",
  gap: "0.7em",
  minWidth: "0",
  padding: "5px 8px",
  borderRadius: "4px",
  background: "linear-gradient(180deg, #06100e, #0b1714)",
  boxShadow: "inset 0 1px 3px rgb(0 0 0 / 0.9), 0 1px 0 rgb(255 255 255 / 0.1)",
  color: glow,
  fontFamily: "ui-monospace, monospace",
  fontSize: "11px",
  lineHeight: "1.2",
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  textShadow: `0 0 4px color-mix(in srgb, ${glow} 70%, transparent)`,
}).pipe(
  Style.when(cramped, { display: "none" }),
  Style.when(forced, {
    background: "Canvas",
    color: "CanvasText",
    textShadow: "none",
    border: "1px solid CanvasText",
  }),
);
const figure = Style.make({ flex: "none", fontWeight: "700" });
const name = Style.make({
  minWidth: "0",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});
// From another source the name is dimmer, as a display shows an edit not yet stored.
const elsewhereName = Style.make({ opacity: "0.7" });
const keys = Style.make({
  display: "grid",
  gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
  gap: "5px 6px",
}).pipe(
  Style.when(tight, { gridTemplateColumns: `repeat(${narrowColumns}, minmax(0, 1fr))` }),
  Style.when(cramped, { gap: "3px" }),
);
const cell = Style.make({ display: "grid", justifyItems: "center", gap: "4px", minWidth: "0" });
const lampSize = Style.make({ fontSize: "6px", lineHeight: "1" });
// A small square cap of dark plastic with its number moulded in, lit from above and
// standing a little proud of the panel.
const key = Style.make({
  appearance: "none",
  border: "0",
  margin: "0",
  padding: "0",
  cursor: "pointer",
  width: "100%",
  maxWidth: "30px",
  aspectRatio: "1",
  borderRadius: "3px",
  outline: "none",
  background: "linear-gradient(180deg, #4a4c52, #2a2b30 55%, #1d1e22)",
  boxShadow: "0 2px 0 #0b0b0d, 0 3px 4px rgb(0 0 0 / 0.55), inset 0 1px 0 rgb(255 255 255 / 0.18)",
  color: "#e9e6dc",
  fontFamily: "ui-monospace, monospace",
  fontSize: "10px",
  fontWeight: "700",
}).pipe(
  Style.when(When.motionSafe, { transition: "transform 50ms ease-out, box-shadow 50ms ease-out" }),
  Style.when(When.focusVisible, { outline: `2px solid ${tokens.accent}`, outlineOffset: "2px" }),
  Style.when(When.active, {
    transform: "translateY(1px)",
    boxShadow: "0 1px 0 #0b0b0d, 0 1px 2px rgb(0 0 0 / 0.6), inset 0 1px 0 rgb(255 255 255 / 0.12)",
  }),
  Style.when(forced, {
    border: "1px solid ButtonText",
    background: "ButtonFace",
    color: "ButtonText",
    boxShadow: "none",
  }),
  // The browser lays a plate of the ground behind forced text, which would blank the
  // chosen key's number on its highlight: the key is drawn in the user's colours as given.
  Style.when(When.all(forced, When.data("chosen")), {
    forcedColorAdjust: "none",
    background: "Highlight",
    color: "HighlightText",
  }),
);
// Keys alone, where the panel already names the program: smaller, the chosen one lit
// from within in place of a lamp above it.
const smallKey = Style.make({ maxWidth: "22px", fontSize: "9px", borderRadius: "2px" });
// Keys with no display over them, on a panel that names the program itself: set closer,
// and drawn as large as their room allows, so that each is a key a finger can find.
const closeKeys = Style.make({ gap: "4px 3px" });
const fullKey = Style.make({ maxWidth: "28px" });
const litKey = Style.make({
  background: `linear-gradient(180deg, color-mix(in srgb, ${glow} 55%, #2a2b30), color-mix(in srgb, ${glow} 30%, #1d1e22))`,
  color: "#06100e",
  textShadow: `0 0 3px ${glow}`,
}).pipe(
  // Lit outranks the key's own forced colours, so they are given again here.
  Style.when(forced, {
    forcedColorAdjust: "none",
    background: "Highlight",
    color: "HighlightText",
    textShadow: "none",
  }),
);
const caption = Style.make({
  fontFamily: "ui-monospace, monospace",
  fontSize: "8px",
  letterSpacing: "0.12em",
  color: surface.inkDim,
  textAlign: "center",
});

export const ProgramMemory = Html.component({
  name: "ProgramMemory",
  props: Schema.Struct({
    /** What the memory serves, e.g. "Milk A programs". */
    label: Schema.String,
    /** The programs in memory, in key order. Ten fill a row of 0 to 9. */
    names: Schema.Array(Schema.String),
    /** The program in play, or -1 when none from memory is. */
    selected: Schema.Number,
    /** The name of a program loaded from elsewhere, shown when none from memory is. */
    elsewhere: Schema.optionalKey(Schema.UndefinedOr(Schema.String)),
    /** Keys to a row: five makes two rows of ten, as on a narrow panel. */
    columns: Schema.optionalKey(Schema.Number),
    /** Smaller keys, the chosen one lit from within in place of a lamp, and no caption. */
    compact: Schema.optionalKey(Schema.Boolean),
    /**
     * The keys alone, for a panel that names the program itself: no display, and the keys
     * set closer and drawn up to 28px across.
     */
    alone: Schema.optionalKey(Schema.Boolean),
  }),
  message: Message,
  events: ProgramEvent,
  // The key Tab lands on: the last one pressed or reached with the arrow keys.
  model: Model,
}).make({
  init: () => ({ cursor: 0 }),
  update: {
    Pressed: ($, { index }) => $.set({ cursor: index }).emit(ProgramEvent.Chosen({ index })),
    Focused: ($, { index }) => $.set({ cursor: index }),
  },
  view: (h, model) => {
    const { names, selected, elsewhere } = h.props;
    const compact = h.props.compact === true;
    const alone = h.props.alone === true;
    const shown = programReadout(names, selected, elsewhere);
    const fromElsewhere = names[selected] === undefined && elsewhere !== undefined;
    // Tab lands on the program in play, else where the keys were last left.
    const stop = Bool.match(names[selected] !== undefined, {
      onTrue: () => selected,
      onFalse: () => Math.min(model.cursor, names.length - 1),
    });
    return h.div
      .attrs({ role: "group", "aria-label": h.props.label })
      .attr("data-program-memory", "")
      .pipe(
        css(
          memory,
          Var.bind(columns, String(h.props.columns ?? 5)),
          Var.bind(narrowColumns, String(Math.min(h.props.columns ?? 5, 5))),
        ),
      )
      .children(
        !alone &&
          h.div
            .key("display")
            .attr("data-program-display", "")
            .pipe(
              css(
                display,
                ...Bool.match(compact, { onTrue: () => [smallDisplay], onFalse: () => [] }),
              ),
            )
            .children(
              h.span.key("number").pipe(css(figure)).children(shown.number),
              h.span
                .key("name")
                .pipe(
                  css(
                    name,
                    ...Bool.match(fromElsewhere, {
                      onTrue: () => [elsewhereName],
                      onFalse: () => [],
                    }),
                  ),
                )
                .children(shown.name),
            ),
        h.div
          .key("keys")
          .attrs({ role: "group", "aria-label": `${h.props.label} keys` })
          .onMount(StepFocus().pipe(Mount.map((index) => Message.Focused({ index }))))
          .pipe(css(keys, ...Bool.match(alone, { onTrue: () => [closeKeys], onFalse: () => [] })))
          .children(
            names.map((program, index) => {
              const chosen = index === selected;
              return h.div
                .key(`${index}`)
                .pipe(css(cell))
                .children(
                  !compact &&
                    h.span.pipe(css(lampSize)).children(Led(h, { on: chosen, color: glow })),
                  h.button
                    .attrs({
                      type: "button",
                      "aria-pressed": spelled(chosen),
                      "aria-label": `Program ${index}, ${program}`,
                      title: program,
                      tabindex: Bool.match(index === stop, {
                        onTrue: () => "0",
                        onFalse: () => "-1",
                      }),
                    })
                    .attr("data-chosen", present(chosen))
                    .on("click", Message.Pressed({ index }))
                    .pipe(
                      css(
                        key,
                        ...Bool.match(compact, { onTrue: () => [smallKey], onFalse: () => [] }),
                        ...Bool.match(alone, { onTrue: () => [fullKey], onFalse: () => [] }),
                        ...Bool.match(compact && chosen, {
                          onTrue: () => [litKey],
                          onFalse: () => [],
                        }),
                      ),
                    )
                    .children(String(index)),
                );
            }),
          ),
        !compact &&
          h.span.key("caption").attr("aria-hidden", "true").pipe(css(caption)).children("PROGRAM"),
      );
  },
});

// Where a panel has no room for a key to each program a finger can find, two keys step
// through the memory instead, as a disc player's skip keys step through its tracks: back
// and on, and round from the last program to the first.
/**
 * The program a skip key asks for: the one after the program in play, or the one before,
 * going round at the ends of the memory. With none from memory in play, on asks for the
 * first and back for the last. An empty memory has none to ask for.
 */
export const programSkipped = (
  count: number,
  selected: number,
  by: 1 | -1,
): Option.Option<number> =>
  Bool.match(count > 0, {
    onFalse: () => Option.none(),
    onTrue: () => {
      const from = Bool.match(selected >= 0 && selected < count, {
        onTrue: () => selected,
        // One before the first going on, and the first going back.
        onFalse: () => Math.min(0, -by),
      });
      return Option.some((from + by + count) % count);
    },
  });

// What a press of a skip key asks its caller for: a program, or nothing of an empty memory.
const skipAsks = (count: number, selected: number, by: 1 | -1) =>
  Option.toArray(programSkipped(count, selected, by)).map((index) =>
    ProgramEvent.Chosen({ index }),
  );

// Each key says where it leads, as a program key names its program.
const skipLeads = (names: ReadonlyArray<string>, next: Option.Option<number>, name: string) =>
  Option.match(next, {
    onNone: () => name,
    onSome: (index) => `${name}, ${programNumber(index)} ${names[index]}`,
  });

const SkipMessage = UiSchema.TaggedEnum({
  Skipped: { by: Schema.Literals([1, -1]) },
});
/** How tall the skip keys are. A host sets it; they share its width between them. */
export const programSkipSize = Var.string("program-skip-size", { fallback: "28px" });
const skipSize = programSkipSize;
const skips = Style.make({
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)",
  gap: "4px",
  width: "100%",
  minWidth: "0",
});
// The same cap as a program key, as wide as its half of the pair.
const skipKey = Style.make({
  display: "grid",
  placeItems: "center",
  maxWidth: "none",
  aspectRatio: "auto",
  height: skipSize,
}).pipe(Style.when(When.disabled, { opacity: "0.38", cursor: "default" }));
const skipGlyph = Style.make({ display: "grid", height: "min(14px, 52%)", aspectRatio: "1" });
// The program in play, over the keys: the same lit display as the memory's, as wide as
// the pair. Its number stands still; its name travels where the display is too short for
// it, as a player's does.
const skipFigure = Style.make({
  gridColumn: "1 / -1",
  display: "flex",
  alignItems: "baseline",
  gap: "0.5em",
  minWidth: "0",
  padding: "1px 5px",
  borderRadius: "3px",
  background: "linear-gradient(180deg, #06100e, #0b1714)",
  boxShadow: "inset 0 1px 3px rgb(0 0 0 / 0.9), 0 1px 0 rgb(255 255 255 / 0.1)",
  color: glow,
  fontFamily: "ui-monospace, monospace",
  fontSize: "11px",
  fontWeight: "700",
  lineHeight: "1.1",
  letterSpacing: "0.12em",
  textShadow: `0 0 4px color-mix(in srgb, ${glow} 70%, transparent)`,
}).pipe(
  Style.when(forced, {
    background: "Canvas",
    color: "CanvasText",
    textShadow: "none",
    border: "1px solid CanvasText",
  }),
);
const skipNumber = Style.make({ flex: "none" });
const skipName = Style.make({
  flex: "1",
  minWidth: "0",
  fontWeight: "500",
  letterSpacing: "0.06em",
  textTransform: "uppercase",
});
const skipWays = [
  { by: -1, icon: "return", name: "Previous program" },
  { by: 1, icon: "step", name: "Next program" },
] as const;

export const ProgramSkip = Html.component({
  name: "ProgramSkip",
  props: Schema.Struct({
    /** What the memory serves, e.g. "Deck A programs". */
    label: Schema.String,
    /** The programs in memory, in order. */
    names: Schema.Array(Schema.String),
    /** The program in play, or -1 when none from memory is. */
    selected: Schema.Number,
    /**
     * Shows the program in play over the keys, for a panel with no ten keys to light: its
     * number, or dashes when none from memory is, and its name, travelling where the
     * display is too short for it.
     */
    figure: Schema.optionalKey(Schema.Boolean),
    /** The name of a program loaded from elsewhere, shown when none from memory is. */
    elsewhere: Schema.optionalKey(Schema.UndefinedOr(Schema.String)),
  }),
  message: SkipMessage,
  events: ProgramEvent,
  model: Schema.Null,
}).make({
  init: () => null,
  update: ($, { by }) => $.emit(...skipAsks($.props.names.length, $.props.selected, by)),
  view: (h) => {
    const { names, selected } = h.props;
    const shown = programReadout(names, selected, h.props.elsewhere);
    return h.div
      .attrs({ role: "group", "aria-label": h.props.label })
      .attr("data-program-skip", "")
      .pipe(css(skips))
      .children(
        // Said by the keys, each of which names where it leads; shown for the eye.
        h.props.figure === true &&
          h.span
            .key("figure")
            .attrs({ "aria-hidden": "true", "data-program-figure": "" })
            .pipe(css(skipFigure))
            .children(
              h.span
                .key("number")
                .attr("data-program-number", "")
                .pipe(css(skipNumber))
                .children(shown.number),
              Ticker(h, { text: shown.name }).pipe(css(skipName)),
            ),
        skipWays.map(({ by, icon, name }) => {
          const next = programSkipped(names.length, selected, by);
          const leads = skipLeads(names, next, name);
          return h.button
            .key(icon)
            .attrs({ type: "button", "aria-label": leads, title: leads })
            .attr("disabled", present(Option.isNone(next)))
            .on("click", SkipMessage.Skipped({ by }))
            .pipe(css(key, skipKey))
            .children(h.span.pipe(css(skipGlyph)).children(Icon(h, icon)));
        }),
      );
  },
});
