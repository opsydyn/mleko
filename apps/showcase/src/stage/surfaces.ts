import { UiSchema } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import { Style, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Effect, Schema } from "effect";
import {
  Inset,
  Knob,
  Lcd,
  Legend,
  Meter,
  Panel,
  Section,
  type Colourway,
  type Depth,
  type Finish,
} from "@opsydyn/effect-knobs";

const finishes = ["Brushed", "Satin", "Matte"] as const satisfies ReadonlyArray<Finish>;
const colourways = [
  "Graphite",
  "Cream",
  "Teal",
  "Signal",
] as const satisfies ReadonlyArray<Colourway>;
const depths = ["Raised", "Flush", "Sunk"] as const satisfies ReadonlyArray<Depth>;

const page = Style.make({ display: "grid", gap: "16px" });
const pickers = Style.make({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "8px 20px",
  fontSize: "12px",
  color: "#8d8f8a",
});
const pickerGroup = Style.make({ display: "flex", alignItems: "center", gap: "6px" });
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
const row = Style.make({
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
  gap: "20px",
});
const cell = Style.make({ display: "grid", justifyItems: "center", gap: "10px" });
const knobBox = Style.make({ width: "64px" });
const gauges = Style.make({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "stretch",
  gap: "16px",
  marginTop: "20px",
});
const meterBox = Style.make({ width: "14px", height: "58px" });

const Message = UiSchema.TaggedEnum({
  Finished: { finish: Schema.Literals(finishes) },
  Coloured: { colourway: Schema.Literals(colourways) },
  Turned: { depth: Schema.Literals(depths), value: Schema.Number },
});

const Surfaces = Html.component({
  name: "Surfaces",
  message: Message,
  model: Schema.Struct({
    finish: Schema.Literals(finishes),
    colourway: Schema.Literals(colourways),
    Raised: Schema.Number,
    Flush: Schema.Number,
    Sunk: Schema.Number,
  }),
}).make({
  init: () => ({
    finish: "Brushed" as const,
    colourway: "Graphite" as const,
    Raised: 0.3,
    Flush: 0.55,
    Sunk: 0.8,
  }),
  update: {
    Finished: ($, { finish }) => $.evolve({ finish }),
    Coloured: ($, { colourway }) => $.evolve({ colourway }),
    Turned: ($, { depth, value }) => $.evolve({ [depth]: value }),
  },
  view: (h, model) => {
    const pick = <A extends string>(
      title: string,
      options: ReadonlyArray<A>,
      current: A,
      message: (name: A) => (typeof Message)["Type"],
    ) =>
      h.div.pipe(css(pickerGroup)).children(
        h.span(title),
        options.map((name) =>
          h.button
            .key(name)
            .attrs({ type: "button", "aria-pressed": name === current ? "true" : "false" })
            .pipe(css(option))
            .on("click", message(name))
            .children(name),
        ),
      );
    const level = (model.Raised + model.Flush + model.Sunk) / 3;
    return h.div.pipe(css(page)).children(
      h.div.pipe(css(pickers)).children(
        pick("Colourway", colourways, model.colourway, (colourway) =>
          Message.Coloured({ colourway }),
        ),
        pick("Finish", finishes, model.finish, (finish) => Message.Finished({ finish })),
      ),
      Panel(h, {
        label: "Sample panel",
        finish: model.finish,
        colourway: model.colourway,
      }).children(
        h.div.pipe(css(row)).children(
          depths.map((depth) =>
            Section(h, { title: depth, depth })
              .key(depth)
              .children(
                h.div.pipe(css(cell)).children(
                  h.div.pipe(css(knobBox)).children(
                    Knob(h, {
                      key: depth,
                      props: {
                        label: `${depth} level`,
                        valueText: Math.round(model[depth] * 100) + "%",
                        value: model[depth],
                        min: 0,
                        max: 1,
                        rest: 0.5,
                        taper: "Linear",
                      },
                      onEmit: ({ value }) => Message.Turned({ depth, value }),
                    }),
                  ),
                  Legend(h, "Level"),
                ),
              ),
          ),
        ),
        h.div.pipe(css(gauges)).children(
          Inset(h, { glazed: true }).children(
            Lcd(h, {
              label: "Readings",
              readouts: [
                { caption: "Mean", value: (level * 100).toFixed(1), digits: 4, size: "Large" },
                { caption: "Glass", value: "On" },
              ],
            }),
          ),
          Inset(h, {}).children(
            Lcd(h, {
              label: "Unglazed readings",
              readouts: [{ caption: "Glass", value: "OFF", digits: 3 }],
            }),
          ),
          Inset(h, {}).children(
            h.div
              .pipe(css(meterBox))
              .children(
                Meter(h, { label: "Mean level", level, segments: 10, orientation: "Vertical" }),
              ),
          ),
        ),
      ),
    );
  },
});

export function mountSurfaces() {
  const element = document.querySelector<HTMLElement>("[data-surfaces]");
  if (!element) return;
  Effect.runFork(
    Effect.scoped(
      Effect.gen(function* () {
        yield* BrowserHost.mountEffect(Surfaces, {}, element);
        yield* Effect.never;
      }),
    ),
  );
}
