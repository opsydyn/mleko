import { UiSchema } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";
import { Style } from "@pleat/core";
import { css } from "@pleat/ui";
import { Schema } from "effect";
import {
  Inset,
  Knob,
  Lcd,
  Legend,
  Meter,
  Panel,
  Section,
  StatusLine,
  Ticker,
  type Colourway,
  type Depth,
  type Finish,
} from "@opsydyn/effect-knobs";

import { within } from "./decide";
import { KeyBank, keyRow } from "./keys";

const finishes = ["Brushed", "Satin", "Matte"] as const satisfies ReadonlyArray<Finish>;
const colourways = [
  "Graphite",
  "Cream",
  "Teal",
  "Signal",
  "Ash",
  "Silver",
] as const satisfies ReadonlyArray<Colourway>;
const depths = ["Raised", "Flush", "Sunk"] as const satisfies ReadonlyArray<Depth>;

const page = Style.make({ display: "grid", gap: "16px" });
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
const message = Style.make({ display: "grid", gap: "12px", marginTop: "20px", maxWidth: "340px" });
// A track as a deck names it: its title, which is too long for the room and travels, and
// under it a line that fits and stays still.
const titles = Style.make({ display: "grid", gap: "3px" });
const title = Style.make({ fontSize: "17px", fontWeight: "600", lineHeight: "1.25" });
const byline = Style.make({ fontSize: "13px", lineHeight: "1.25", opacity: "0.72" });
const legends = Style.make({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "baseline",
  gap: "18px",
  marginTop: "20px",
});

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
    ) => KeyBank(h, { label: title, options, value: current, pick: message });
    const level = (model.Raised + model.Flush + model.Sunk) / 3;
    return h.div.pipe(css(page)).children(
      h.div.pipe(css(keyRow)).children(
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
        h.div.pipe(css(message)).children(
          h.div.pipe(css(titles)).children(
            h.div
              .attr("data-surfaces-line", "long")
              .pipe(css(title))
              .children(
                Ticker(h, {
                  text: "A title too long for the room it has travels to its end and back",
                }),
              ),
            h.div
              .attr("data-surfaces-line", "short")
              .pipe(css(byline))
              .children(Ticker(h, { text: "One that fits stays still" })),
          ),
          StatusLine(h, {
            text: `Mean level ${(level * 100).toFixed(1)} · ${model.finish} ${model.colourway}`,
          }),
        ),
        h.div
          .pipe(css(legends))
          .children(
            Legend(h, "Channel 1", { size: "Large", tone: "Ink" }),
            Legend(h, "Tempo"),
            Legend(h, "Engaged", { tone: "Accent" }),
            Legend(h, "This visit only", { size: "Small" }),
          ),
      ),
    );
  },
});

export const mountSurfaces = () =>
  within("[data-surfaces]", (element) => BrowserHost.mountEffect(Surfaces, {}, element));
