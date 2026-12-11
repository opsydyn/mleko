import { Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool, Option, Schema } from "effect";

import { present, spelled } from "./decide.ts";
import { Led } from "./led.ts";
import { forced, tokens } from "./skin.ts";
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
}).pipe(Style.when(cramped, { gap: "3px" }));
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
  Style.when(When.all(forced, When.data("chosen")), {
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
});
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
      .pipe(css(memory, Var.bind(columns, String(h.props.columns ?? 5))))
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
