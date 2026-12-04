import { UiSchema } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";
import { Style } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool, Schema } from "effect";
import {
  Fader,
  JogWheel,
  Knob,
  Legend,
  Light,
  Lighting,
  Pad,
  Panel,
  schemeNames,
  schemeSwatches,
  Section,
} from "@opsydyn/effect-knobs";

import { within } from "./decide";
import { KeyBank, keyRow } from "./keys";

// The lighting page: one small deck, lit, with the scheme, its colour, its tempo and its
// brightness to choose. Picking a colour makes the scheme Custom.

const page = Style.make({ display: "grid", gap: "18px" });
const deck = Style.make({
  display: "grid",
  gridTemplateColumns: "minmax(160px, 240px) auto minmax(180px, 1fr)",
  alignItems: "center",
  gap: "28px",
  padding: "8px",
});
const platter = Style.make({ width: "100%", maxWidth: "240px", justifySelf: "center" });
const channel = Style.make({
  display: "grid",
  gridTemplateColumns: "auto auto auto",
  alignItems: "stretch",
  justifyContent: "center",
  gap: "10px",
  height: "190px",
});
const pads = Style.make({ display: "grid", gridTemplateColumns: "repeat(2, 80px)", gap: "14px" });
const crossfade = Style.make({ display: "grid", gap: "10px", marginTop: "10px" });
const dials = Style.make({ display: "flex", gap: "28px", alignItems: "end" });
const dial = Style.make({ display: "grid", justifyItems: "center", gap: "6px", width: "64px" });
const picker = Style.make({ display: "inline-flex", alignItems: "center", gap: "8px" });
const well = Style.make({
  width: "34px",
  height: "22px",
  padding: "0",
  border: "0",
  borderRadius: "3px",
  background: "#0a0b0c",
  cursor: "pointer",
});
const swatchRow = Style.make({ display: "flex", flexWrap: "wrap", gap: "14px" });
const swatch = Style.make({
  display: "inline-flex",
  alignItems: "center",
  gap: "6px",
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
  fontSize: "10px",
  letterSpacing: "0.07em",
  textTransform: "uppercase",
  color: "#9a9c96",
});
const chip = Style.make({ width: "40px", height: "8px", borderRadius: "4px" });

const padColours = ["#ff5fa2", "#3aa0ff", "#f4cf2a", "#5ee0a0"] as const;

// A pad that is on glows at the deck's level; one that is off keeps a quarter of it.
const glow = (on: boolean) => Bool.match(on, { onTrue: () => 1, onFalse: () => 0.25 });
const shown = (on: boolean) => Bool.match(on, { onTrue: () => "lit", onFalse: () => "" });

const Message = UiSchema.TaggedEnum({
  Picked: { scheme: Schema.Literals(schemeNames) },
  Coloured: { colour: Schema.String },
  Tempo: { value: Schema.Number },
  Level: { value: Schema.Number },
  Fade: { value: Schema.Number },
  Struck: { index: Schema.Number },
});

const Lights = Html.component({
  name: "Lights",
  message: Message,
  model: Schema.Struct({
    scheme: Schema.Literals(schemeNames),
    colour: Schema.String,
    tempo: Schema.Number,
    level: Schema.Number,
    fade: Schema.Number,
    lit: Schema.Array(Schema.Boolean),
  }),
}).make({
  init: () => ({
    scheme: "Disco" as const,
    colour: "#ff3bd4",
    tempo: 124,
    level: 0.9,
    fade: 0.5,
    lit: [true, false, true, false],
  }),
  update: {
    Picked: ($, { scheme }) => $.evolve({ scheme }),
    // Choosing a colour is choosing the scheme that shows it.
    Coloured: ($, { colour }) => $.evolve({ colour, scheme: "Custom" as const }),
    Tempo: ($, { value }) => $.evolve({ tempo: Math.round(value) }),
    Level: ($, { value }) => $.evolve({ level: value }),
    Fade: ($, { value }) => $.evolve({ fade: value }),
    Struck: ($, { index }) =>
      $.evolve({ lit: (lit) => lit.map((on, at) => (at === index) !== on) }),
  },
  view: (h, model) =>
    h.div.pipe(css(page)).children(
      h.div.pipe(css(keyRow)).children(
        KeyBank(h, {
          label: "Scheme",
          options: schemeNames,
          value: model.scheme,
          pick: (scheme) => Message.Picked({ scheme }),
        }),
        h.label.pipe(css(picker)).children(
          "Colour",
          h.input
            .attrs({ type: "color", "aria-label": "Custom colour" })
            .pipe(css(well))
            .value(model.colour)
            .on("input", ({ value }) => Message.Coloured({ colour: String(value) })),
        ),
      ),
      h.div.pipe(css(swatchRow)).children(
        Object.entries(schemeSwatches).map(([name, colours]) =>
          h.span
            .key(name)
            .pipe(css(swatch))
            .children(
              h.span
                .attr("aria-hidden", "true")
                .pipe(css(chip))
                .attr("style", `background: linear-gradient(90deg, ${colours.join(", ")})`),
              name,
            ),
        ),
      ),
      Lighting(h, { scheme: model.scheme, colour: model.colour, tempo: model.tempo }).children(
        Light(h, { shape: "Wash", level: model.level * 0.45, radius: "18px" }).children(
          Panel(h, { label: "Lit deck", finish: "Matte", colourway: "Graphite" }).children(
            h.div.pipe(css(deck)).children(
              h.div.pipe(css(platter)).children(
                Light(h, { shape: "Ring", level: model.level }).children(
                  JogWheel(h, {
                    key: "jog",
                    props: { label: "Jog wheel", valueText: "Centre" },
                    onEmit: { Turned: () => undefined, Held: () => undefined },
                  }),
                ),
              ),
              Section(h, { title: "Channel", depth: "Sunk" }).children(
                h.div.pipe(css(channel)).children(
                  Light(h, {
                    shape: "Strip",
                    orientation: "Vertical",
                    thickness: "4px",
                    level: model.level,
                  }),
                  Fader(h, {
                    key: "level",
                    props: {
                      label: "Light level",
                      valueText: `${Math.round(model.level * 100)}%`,
                      value: model.level,
                      min: 0,
                      max: 1,
                      rest: 1,
                      taper: "Linear",
                      orientation: "Vertical",
                      length: 170,
                    },
                    onEmit: ({ value }) => Message.Level({ value }),
                  }),
                  Light(h, {
                    shape: "Strip",
                    orientation: "Vertical",
                    thickness: "4px",
                    level: model.level,
                  }),
                ),
              ),
              h.div.children(
                h.div.pipe(css(pads)).children(
                  padColours.map((color, index) =>
                    Light(h, {
                      shape: "Frame",
                      radius: "12px",
                      level: model.level * glow(model.lit[index] === true),
                    })
                      .key(color)
                      .children(
                        Pad(h, {
                          key: `pad.${index}`,
                          props: {
                            label: `Pad ${index + 1}`,
                            status: shown(model.lit[index] === true),
                            color,
                            lit: model.lit[index] === true,
                          },
                          onEmit: {
                            Struck: () => Message.Struck({ index }),
                            Held: () => undefined,
                            Released: () => undefined,
                          },
                        }),
                      ),
                  ),
                ),
                h.div.pipe(css(crossfade)).children(
                  Fader(h, {
                    key: "fade",
                    props: {
                      label: "Crossfader",
                      valueText: `${Math.round(model.fade * 100)}%`,
                      value: model.fade,
                      min: 0,
                      max: 1,
                      rest: 0.5,
                      taper: "Linear",
                      orientation: "Horizontal",
                      length: 190,
                    },
                    onEmit: ({ value }) => Message.Fade({ value }),
                  }),
                  Light(h, { shape: "Strip", thickness: "3px", level: model.level }),
                ),
              ),
            ),
            h.div.pipe(css(dials)).children(
              h.div.pipe(css(dial)).children(
                Knob(h, {
                  key: "tempo",
                  props: {
                    label: "Light tempo",
                    valueText: `${model.tempo} BPM`,
                    value: model.tempo,
                    min: 80,
                    max: 160,
                    rest: 124,
                    taper: "Linear",
                  },
                  onEmit: ({ value }) => Message.Tempo({ value }),
                }),
                Legend(h, `${model.tempo} BPM`),
              ),
            ),
          ),
        ),
      ),
    ),
});

export const mountLighting = () =>
  within("[data-lighting-demo]", (element) => BrowserHost.mountEffect(Lights, {}, element));
