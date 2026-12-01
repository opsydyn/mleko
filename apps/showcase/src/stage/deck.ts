import { UiSchema } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import { Style, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Schema, Boolean as Bool, Match } from "effect";
import {
  Fader,
  JogWheel,
  Inset,
  KillSwitch,
  Lcd,
  Legend,
  Knob,
  materialAttribute,
  Pad,
  Panel,
  Section,
  type Colourway,
  type Finish,
  type Material,
} from "@opsydyn/effect-knobs";

import { sign, spelled, within } from "./decide";

const sides = ["A", "B"] as const;
type Side = (typeof sides)[number];

interface Dial {
  readonly name: string;
  readonly caption: string;
  readonly min: number;
  readonly max: number;
  readonly rest: number;
  readonly material: Material;
  readonly text: (value: number) => string;
}
const decibels = (value: number) => sign(value) + value.toFixed(1) + " dB";
// Below the centre the filter cuts the highs; above it, the lows.
const filterText = (value: number) =>
  Match.value(Math.sign(value)).pipe(
    Match.when(0, () => "Off"),
    Match.when(-1, () => `Low-pass ${Math.round(-value * 100)}%`),
    Match.orElse(() => `High-pass ${Math.round(value * 100)}%`),
  );
// The mixer strip, top to bottom, as it is laid out on a two-channel deck.
const dials: ReadonlyArray<Dial> = [
  { name: "gain", caption: "Gain", min: -12, max: 12, rest: 0, material: "Matte", text: decibels },
  { name: "high", caption: "Hi", min: -24, max: 6, rest: 0, material: "Matte", text: decibels },
  { name: "mid", caption: "Mid", min: -24, max: 6, rest: 0, material: "Matte", text: decibels },
  { name: "low", caption: "Low", min: -24, max: 6, rest: 0, material: "Matte", text: decibels },
  {
    name: "filter",
    caption: "Filter",
    min: -1,
    max: 1,
    rest: 0,
    material: "Signal",
    text: (value) => filterText(value),
  },
];
const padColors = [
  "#ff4d4d",
  "#ff9a3d",
  "#ffd84d",
  "#5ee06a",
  "#3ad6c6",
  "#3aa0ff",
  "#8a6bff",
  "#f25fd0",
];
// How much of the track one turn of the platter scrubs, in seconds.
const secondsPerTurn = 1.8;
const baseBpm = { A: 128, B: 124 };

const percent = (value: number) => Math.round(value * 100) + "%";
const tempoText = (value: number) => sign(value) + value.toFixed(1) + "%";
// Which deck the crossfader favours, and by how much.
const balance = (value: number) =>
  Match.value({ amount: Math.round(Math.abs(value) * 100), toward: Math.sign(value) }).pipe(
    Match.when({ amount: 0 }, () => "Centre"),
    Match.when({ toward: -1 }, ({ amount }) => `A ${amount}%`),
    Match.orElse(({ amount }) => `B ${amount}%`),
  );
// What a deck's display says it is doing.
const deckState = (killed: boolean, touched: boolean) =>
  Match.value({ killed, touched }).pipe(
    Match.when({ killed: true }, () => "CUt"),
    Match.when({ touched: true }, () => "HOLd"),
    Match.orElse(() => "PLAY"),
  );
const cueText = (set: boolean) => Bool.match(set, { onTrue: () => "set", onFalse: () => "empty" });
const killLegend = (killed: boolean) =>
  Bool.match(killed, { onTrue: () => "Kill · cut", onFalse: () => "Kill" });
const clock = (seconds: number) => {
  const whole = Math.max(0, seconds);
  const minutes = Math.floor(whole / 60);
  return `${minutes}:${(whole - minutes * 60).toFixed(1).padStart(4, "0")}`;
};

const ink = "#e8e5dd";
const dim = "#8d8f8a";
const finishes = ["Brushed", "Satin", "Matte"] as const satisfies ReadonlyArray<Finish>;
const colourways = [
  "Graphite",
  "Cream",
  "Teal",
  "Signal",
] as const satisfies ReadonlyArray<Colourway>;
// Only the arrangement: the panel itself, its finish and its colour come from surfaces.
const layout = Style.make({
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr)",
  gap: "20px",
}).pipe(
  Style.when(When.minWidth("980px"), {
    gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)",
    alignItems: "start",
  }),
);
const page = Style.make({ display: "grid", gap: "16px" });
const pickers = Style.make({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "8px 20px",
  fontSize: "12px",
  color: dim,
});
const pickerGroup = Style.make({ display: "flex", alignItems: "center", gap: "6px" });
const option = Style.make({
  padding: "6px 10px",
  border: "1px solid #34363b",
  borderRadius: "6px",
  background: "#1e2023",
  color: ink,
  font: "inherit",
  cursor: "pointer",
}).pipe(
  Style.when(When.focusVisible, { outline: "2px solid #3aa0ff", outlineOffset: "2px" }),
  Style.when(When.pressed, { background: "#e8e5dd", borderColor: "#e8e5dd", color: "#131416" }),
);
const column = Style.make({ display: "grid", justifyItems: "center", gap: "18px" });
const screen = Style.make({ width: "100%", maxWidth: "300px" });
const platter = Style.make({
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) 40px",
  alignItems: "center",
  gap: "20px",
  width: "100%",
  maxWidth: "300px",
});
const pads = Style.make({
  display: "grid",
  gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
  gap: "8px",
  width: "100%",
  maxWidth: "300px",
});
const mixer = Style.make({
  display: "grid",
  gridTemplateColumns: "repeat(2, 72px)",
  justifyContent: "center",
  gap: "20px 28px",
  padding: "0 4px",
});
const strip = Style.make({ display: "grid", justifyItems: "center", gap: "12px" });
const dialBox = Style.make({ display: "grid", justifyItems: "center", gap: "5px", width: "54px" });
const faderBox = Style.make({ display: "grid", justifyItems: "center", gap: "6px", width: "40px" });
const cross = Style.make({
  gridColumn: "1 / -1",
  display: "grid",
  justifyItems: "center",
  gap: "6px",
  height: "62px",
  gridTemplateRows: "40px auto",
});
const kill = Style.make({
  gridColumn: "1 / -1",
  display: "grid",
  justifyItems: "center",
  gap: "8px",
  // Room above for the cover to swing up into.
  paddingTop: "34px",
});
const killBox = Style.make({ width: "58px" });

const Message = UiSchema.TaggedEnum({
  Set: { name: Schema.String, value: Schema.Number },
  Scrubbed: { side: Schema.Literals(sides), turns: Schema.Number },
  Touched: { side: Schema.Literals(sides), held: Schema.Boolean },
  Struck: { side: Schema.Literals(sides), index: Schema.Number },
  Cleared: { side: Schema.Literals(sides), index: Schema.Number },
  Killed: { killed: Schema.Boolean },
  Finished: { finish: Schema.Literals(finishes) },
  Coloured: { colourway: Schema.Literals(colourways) },
});

const start = (side: Side) => [
  ...dials.map((dial) => [`${side}.${dial.name}`, dial.rest] as const),
  [`${side}.level`, 0.8] as const,
  [`${side}.tempo`, 0] as const,
];

const Deck = Html.component({
  name: "Deck",
  message: Message,
  model: Schema.Struct({
    // Every knob and fader, by name, e.g. "A.gain".
    values: Schema.Record(Schema.String, Schema.Number),
    position: Schema.Struct({ A: Schema.Number, B: Schema.Number }),
    touched: Schema.Struct({ A: Schema.Boolean, B: Schema.Boolean }),
    cues: Schema.Struct({ A: Schema.Array(Schema.Boolean), B: Schema.Array(Schema.Boolean) }),
    // True while the kill switch is held: both decks show their output cut.
    killed: Schema.Boolean,
    finish: Schema.Literals(finishes),
    colourway: Schema.Literals(colourways),
  }),
}).make({
  init: () => ({
    values: Object.fromEntries([...start("A"), ...start("B"), ["crossfader", 0] as const]),
    position: { A: 83.4, B: 12 },
    touched: { A: false, B: false },
    cues: {
      A: padColors.map((_, index) => index < 3),
      B: padColors.map((_, index) => index === 0 || index === 4),
    },
    killed: false,
    finish: "Brushed" as const,
    colourway: "Graphite" as const,
  }),
  update: {
    Set: ($, { name, value }) => $.evolve({ values: (values) => ({ ...values, [name]: value }) }),
    Scrubbed: ($, { side, turns }) =>
      $.evolve({
        position: (position) => ({
          ...position,
          [side]: Math.max(0, position[side] + turns * secondsPerTurn),
        }),
      }),
    Touched: ($, { side, held }) =>
      $.evolve({ touched: (touched) => ({ ...touched, [side]: held }) }),
    // A strike sets the cue; holding the pad clears it.
    Struck: ($, { side, index }) =>
      $.evolve({
        cues: (cues) => ({ ...cues, [side]: cues[side].map((set, at) => set || at === index) }),
      }),
    Killed: ($, { killed }) => $.evolve({ killed }),
    Finished: ($, { finish }) => $.evolve({ finish }),
    Coloured: ($, { colourway }) => $.evolve({ colourway }),
    Cleared: ($, { side, index }) =>
      $.evolve({
        cues: (cues) => ({ ...cues, [side]: cues[side].map((set, at) => set && at !== index) }),
      }),
  },
  view: (h, model) => {
    const valueOf = (name: string, fallback: number) => model.values[name] ?? fallback;
    const set = (name: string) => (event: { readonly value: number }) =>
      Message.Set({ name, value: event.value });

    const dial = (side: Side, spec: Dial) => {
      const name = `${side}.${spec.name}`;
      const value = valueOf(name, spec.rest);
      return h.div
        .key(name)
        .attr(materialAttribute, spec.material)
        .pipe(css(dialBox))
        .children(
          Knob(h, {
            key: name,
            props: {
              label: `Deck ${side} ${spec.caption}`,
              valueText: spec.text(value),
              value,
              min: spec.min,
              max: spec.max,
              rest: spec.rest,
              taper: "Linear",
              feedback: true,
            },
            onEmit: set(name),
          }),
          Legend(h, spec.caption),
        );
    };

    const channel = (side: Side) => {
      const name = `${side}.level`;
      const value = valueOf(name, 0.8);
      return h.div
        .key(side)
        .pipe(css(strip))
        .children(
          Legend(h, side),
          dials.map((spec) => dial(side, spec)),
          h.div.pipe(css(faderBox)).children(
            Fader(h, {
              key: name,
              props: {
                label: `Deck ${side} level`,
                valueText: percent(value),
                value,
                min: 0,
                max: 1,
                rest: 0,
                taper: "Linear",
                feedback: true,
                orientation: "Vertical",
                length: 170,
              },
              onEmit: set(name),
            }),
            Legend(h, "Level"),
          ),
        );
    };

    const deck = (side: Side) => {
      const tempo = valueOf(`${side}.tempo`, 0);
      const position = clock(model.position[side]);
      return Section(h, { title: `Deck ${side}`, depth: "Flush" })
        .key(side)
        .children(
          h.div.pipe(css(column)).children(
            h.div.pipe(css(screen)).children(
              Inset(h, { glazed: true }).children(
                Lcd(h, {
                  label: `Deck ${side} display`,
                  readouts: [
                    {
                      caption: "BPM",
                      value: (baseBpm[side] * (1 + tempo / 100)).toFixed(1),
                      digits: 4,
                      size: "Large",
                    },
                    { caption: "Time", value: position, digits: 5 },
                    {
                      caption: "Pitch",
                      value: tempoText(tempo).replace("%", ""),
                      digits: 3,
                      unit: "%",
                    },
                    {
                      caption: "Deck",
                      value: deckState(model.killed, model.touched[side]),
                      digits: 4,
                    },
                  ],
                }),
              ),
            ),
            h.div.pipe(css(platter)).children(
              JogWheel(h, {
                key: side,
                props: { label: `Deck ${side} jog`, valueText: position },
                onEmit: {
                  Turned: ({ turns }) => Message.Scrubbed({ side, turns }),
                  Held: ({ held }) => Message.Touched({ side, held }),
                },
              }),
              h.div.pipe(css(faderBox)).children(
                Fader(h, {
                  key: `${side}.tempo`,
                  props: {
                    label: `Deck ${side} tempo`,
                    valueText: tempoText(tempo),
                    value: tempo,
                    min: -8,
                    max: 8,
                    rest: 0,
                    taper: "Linear",
                    feedback: true,
                    orientation: "Vertical",
                    length: 180,
                  },
                  onEmit: set(`${side}.tempo`),
                }),
                Legend(h, "Tempo"),
              ),
            ),
            h.div.pipe(css(pads)).children(
              padColors.map((color, index) =>
                Pad(h, {
                  key: `${side}.${index}`,
                  props: {
                    label: `Deck ${side} cue ${index + 1}`,
                    status: cueText(model.cues[side][index] === true),
                    color,
                    lit: model.cues[side][index] === true,
                  },
                  onEmit: {
                    Struck: () => Message.Struck({ side, index }),
                    Held: () => Message.Cleared({ side, index }),
                    Released: () => undefined,
                  },
                }),
              ),
            ),
          ),
        );
    };

    const pick = <A extends string>(
      title: string,
      options: ReadonlyArray<A>,
      current: A,
      message: (option: A) => (typeof Message)["Type"],
    ) =>
      h.div.pipe(css(pickerGroup)).children(
        h.span(title),
        options.map((name) =>
          h.button
            .key(name)
            .attrs({ type: "button", "aria-pressed": spelled(name === current) })
            .pipe(css(option))
            .on("click", message(name))
            .children(name),
        ),
      );

    const crossfader = valueOf("crossfader", 0);
    return h.div.pipe(css(page)).children(
      h.div.pipe(css(pickers)).children(
        pick("Colourway", colourways, model.colourway, (colourway) =>
          Message.Coloured({ colourway }),
        ),
        pick("Finish", finishes, model.finish, (finish) => Message.Finished({ finish })),
      ),
      Panel(h, { label: "Full deck", finish: model.finish, colourway: model.colourway })
        .attr(materialAttribute, "Matte")
        .children(
          h.div.pipe(css(layout)).children(
            deck("A"),
            Section(h, { title: "Mixer", depth: "Sunk" }).children(
              h.div.pipe(css(mixer)).children(
                channel("A"),
                channel("B"),
                h.div.pipe(css(cross)).children(
                  Fader(h, {
                    key: "crossfader",
                    props: {
                      label: "Crossfader",
                      valueText: balance(crossfader),
                      value: crossfader,
                      min: -1,
                      max: 1,
                      rest: 0,
                      taper: "Linear",
                      feedback: true,
                      orientation: "Horizontal",
                      length: 156,
                    },
                    onEmit: set("crossfader"),
                  }),
                  Legend(h, `Crossfader · ${balance(crossfader)}`),
                ),
                h.div.pipe(css(kill)).children(
                  h.div.pipe(css(killBox)).children(
                    KillSwitch(h, {
                      props: { label: "Kill audio" },
                      onEmit: {
                        Killed: ({ killed }) => Message.Killed({ killed }),
                        Armed: () => undefined,
                      },
                    }),
                  ),
                  Legend(h, killLegend(model.killed)),
                ),
              ),
            ),
            deck("B"),
          ),
        ),
    );
  },
});

export const mountDeck = () =>
  within("[data-deck]", (element) => BrowserHost.mountEffect(Deck, {}, element));
