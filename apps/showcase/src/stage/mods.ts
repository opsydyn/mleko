import { UiSchema } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import { Style, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Schema } from "effect";
import {
  Badge,
  Cabinet,
  coverings,
  Grille,
  grilles,
  hardwares,
  kitNames,
  kits,
  Knob,
  Legend,
  letterings,
  Panel,
  StepRow,
  trims,
} from "@opsydyn/effect-knobs";

import { replaced, spelled, within } from "./decide";

const page = Style.make({ display: "grid", gap: "28px" });
const shelf = Style.make({
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
  gap: "24px",
  alignItems: "start",
});
const stand = Style.make({ display: "grid", gap: "10px" });
const caption = Style.make({ fontSize: "12px", color: "#8d8f8a" });
const controls = Style.make({ display: "flex", alignItems: "center", gap: "16px" });
const knobBox = Style.make({ width: "56px", flex: "none" });
const dial = Style.make({ display: "grid", justifyItems: "center", gap: "8px" });
const steps = Style.make({ flex: "1", minWidth: "0" });
const slim = Style.make({ padding: "14px 16px", borderRadius: "8px" });
const pickers = Style.make({
  display: "grid",
  gap: "8px",
  fontSize: "12px",
  color: "#8d8f8a",
});
const pickerGroup = Style.make({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "6px",
});
const slot = Style.make({ width: "70px" });
const option = Style.make({
  padding: "6px 10px",
  border: "1px solid #34363b",
  borderRadius: "6px",
  background: "#1e2023",
  color: "#e8e5dd",
  font: "inherit",
  cursor: "pointer",
}).pipe(
  Style.when(When.focusVisible, { outline: "2px solid #3aa0ff", outlineOffset: "2px" }),
  Style.when(When.pressed, { background: "#e8e5dd", borderColor: "#e8e5dd", color: "#131416" }),
);
const bench = Style.make({
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.2fr)",
  gap: "24px",
  alignItems: "start",
});

const titles = {
  Stack: "Stack",
  RhythmBox: "Rhythm box",
  FlightCase: "Flight case",
  MonoSynth: "Mono synth",
  TapeEcho: "Tape echo",
  HiFi: "Hi-fi",
} as const;

const Message = UiSchema.TaggedEnum({
  Driven: { drive: Schema.Number },
  Stepped: { index: Schema.Number, on: Schema.Boolean },
  Covered: { covering: Schema.Literals(coverings) },
  Grilled: { grille: Schema.Literals(grilles) },
  Trimmed: { trim: Schema.Literals(trims) },
  Lettered: { lettering: Schema.Literals(letterings) },
  Fitted: { hardware: Schema.Literals(hardwares) },
});

const Mods = Html.component({
  name: "Mods",
  message: Message,
  model: Schema.Struct({
    drive: Schema.Number,
    steps: Schema.Array(Schema.Boolean),
    covering: Schema.Literals(coverings),
    grille: Schema.Literals(grilles),
    trim: Schema.Literals(trims),
    lettering: Schema.Literals(letterings),
    hardware: Schema.Literals(hardwares),
  }),
}).make({
  init: () => ({
    drive: 0.6,
    steps: [true, false, false, true, false, false, true, false],
    // Not one of the kits: vinyl with a gold mesh, as a portable speaker might wear.
    covering: "Vinyl" as const,
    grille: "Mesh" as const,
    trim: "Piping" as const,
    lettering: "Plate" as const,
    hardware: "Screws" as const,
  }),
  update: {
    Driven: ($, { drive }) => $.evolve({ drive }),
    Stepped: ($, { index, on }) => $.evolve({ steps: replaced($.model.steps, index, on) }),
    Covered: ($, { covering }) => $.evolve({ covering }),
    Grilled: ($, { grille }) => $.evolve({ grille }),
    Trimmed: ($, { trim }) => $.evolve({ trim }),
    Lettered: ($, { lettering }) => $.evolve({ lettering }),
    Fitted: ($, { hardware }) => $.evolve({ hardware }),
  },
  view: (h, model) => {
    const pick = <A extends string>(
      title: string,
      options: ReadonlyArray<A>,
      current: A,
      message: (name: A) => (typeof Message)["Type"],
    ) =>
      h.div
        .attrs({ role: "group", "aria-label": title })
        .pipe(css(pickerGroup))
        .children(
          h.span.pipe(css(slot)).children(title),
          options.map((name) =>
            h.button
              .key(name)
              .attrs({ type: "button", "aria-pressed": spelled(name === current) })
              .pipe(css(option))
              .on("click", message(name))
              .children(name),
          ),
        );
    const drive = (key: string) =>
      h.div.pipe(css(dial)).children(
        h.div.pipe(css(knobBox)).children(
          Knob(h, {
            key,
            props: {
              label: "Drive",
              valueText: `${Math.round(model.drive * 100)}%`,
              value: model.drive,
              min: 0,
              max: 1,
              rest: 0.5,
              taper: "Linear",
            },
            onEmit: ({ value }) => Message.Driven({ drive: value }),
          }),
        ),
        Legend(h, "Drive"),
      );
    return h.div.pipe(css(page)).children(
      h.div.pipe(css(shelf)).children(
        kitNames.map((kit) =>
          h.div
            .key(kit)
            .pipe(css(stand))
            .children(
              Cabinet(h, { label: titles[kit], kit }).children(
                Grille(h, { kit, drive: model.drive }).children(Badge(h, { text: "Widmo", kit })),
                Panel(h, {
                  label: `${titles[kit]} controls`,
                  colourway: kits[kit].colourway,
                  finish: kits[kit].finish,
                })
                  .pipe(css(slim))
                  .children(
                    h.div.pipe(css(controls)).children(
                      drive(kit),
                      h.div.pipe(css(steps)).children(
                        StepRow(h, {
                          key: kit,
                          props: {
                            label: `${titles[kit]} pattern`,
                            steps: model.steps,
                            playing: -1,
                          },
                          onEmit: ({ index, on }) => Message.Stepped({ index, on }),
                        }),
                      ),
                    ),
                  ),
              ),
              h.span.pipe(css(caption)).children(titles[kit]),
            ),
        ),
      ),
      h.div.pipe(css(bench)).children(
        h.div.pipe(css(pickers)).children(
          pick("Covering", coverings, model.covering, (covering) => Message.Covered({ covering })),
          pick("Grille", grilles, model.grille, (grille) => Message.Grilled({ grille })),
          pick("Trim", trims, model.trim, (trim) => Message.Trimmed({ trim })),
          pick("Badge", letterings, model.lettering, (lettering) =>
            Message.Lettered({ lettering }),
          ),
          pick("Hardware", hardwares, model.hardware, (hardware) => Message.Fitted({ hardware })),
        ),
        Cabinet(h, {
          label: "Your own",
          covering: model.covering,
          trim: model.trim,
          hardware: model.hardware,
        }).children(
          Grille(h, { pattern: model.grille, drive: model.drive }).children(
            Badge(h, { text: "Your name", lettering: model.lettering }),
          ),
        ),
      ),
    );
  },
});

export const mountMods = () =>
  within("[data-mods]", (element) => BrowserHost.mountEffect(Mods, {}, element));
