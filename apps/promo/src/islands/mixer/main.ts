import { Style } from "@pleat/core";
import { css } from "@pleat/ui";
import { Fader, KillSwitch, Knob, Legend, Meter } from "@opsydyn/effect-knobs";
import { Boolean as Bool, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import {
  gains,
  heldMix,
  heldTempo,
  levelAt,
  mix,
  pattern,
  position,
  tempo,
  tempoRange,
  transport,
} from "../../state/desk.ts";
import { captioned, Module, row, Title } from "../parts.ts";

// The mixer: the tempo every island keeps, a channel fader and meter for each deck, the
// crossfader between them, and a kill switch. The tempo and the crossfader are the
// desk's; the channel levels and the kill are its own.

const channels = ["A", "B"] as const;
type Channel = (typeof channels)[number];

const Message = UiSchema.TaggedEnum({
  TempoTurned: { value: Schema.Number },
  Faded: { channel: Schema.Literals(channels), value: Schema.Number },
  Crossed: { value: Schema.Number },
  Killed: { killed: Schema.Boolean },
});

const dial = Style.make({ width: "92px" });
const strips = Style.make({
  display: "grid",
  gridTemplateColumns: "repeat(2, auto)",
  justifyContent: "center",
  gap: "26px",
});
const strip = Style.make({ display: "flex", alignItems: "stretch", gap: "10px", height: "170px" });
const faderBox = Style.make({ width: "40px" });
const meterBox = Style.make({ width: "12px" });
const cross = Style.make({ width: "100%", maxWidth: "200px", height: "40px" });
// Room above for the cover to swing up into.
const killBox = Style.make({ width: "58px", marginTop: "30px" });

const levelText = (value: number) => `${Math.round(value * 100)}%`;
const crossText = (value: number) => {
  const held = heldMix(value);
  const side = Bool.match(held < 0, { onTrue: () => "A", onFalse: () => "B" });
  return Bool.match(held === 0, {
    onTrue: () => "Centre",
    onFalse: () => `${Math.round(Math.abs(held) * 100)}% ${side}`,
  });
};
const killLegend = (killed: boolean) =>
  Bool.match(killed, { onTrue: () => "Kill · cut", onFalse: () => "Kill" });

export const Mixer = Html.component({
  name: "Mixer",
  props: Schema.Struct({}),
  model: Schema.Struct({ a: Schema.Number, b: Schema.Number, killed: Schema.Boolean }),
  message: Message,
  reads: { tempo, mix, position, transport, pattern },
}).make({
  init: () => ({ a: 0.8, b: 0.8, killed: false }),
  update: {
    TempoTurned: ($, { value }) => $.run(tempo.set(heldTempo(value))),
    Faded: ($, { channel, value }) =>
      $.evolve(
        Bool.match(channel === "A", {
          onTrue: () => ({ a: value }),
          onFalse: () => ({ b: value }),
        }),
      ),
    Crossed: ($, { value }) => $.run(mix.set(heldMix(value))),
    Killed: ($, { killed }) => $.evolve({ killed }),
  },
  view: (h, model) => {
    const running = h.reads.transport === "Run" && !model.killed;
    const played = Bool.match(running, {
      onTrue: () => levelAt(h.reads.position, h.reads.pattern),
      onFalse: () => 0,
    });
    const through = gains(h.reads.mix);
    const sent: Readonly<Record<Channel, number>> = {
      A: played * model.a * through.a,
      // Deck B plays the same loop a little quieter, so the two meters are told apart.
      B: played * model.b * through.b * 0.8,
    };
    const set: Readonly<Record<Channel, number>> = { A: model.a, B: model.b };
    const channel = (name: Channel) =>
      h.div
        .key(name)
        .pipe(css(captioned))
        .children(
          h.div.pipe(css(strip)).children(
            h.div.pipe(css(faderBox)).children(
              Fader(h, {
                key: name,
                props: {
                  label: `Deck ${name} level`,
                  valueText: levelText(set[name]),
                  value: set[name],
                  min: 0,
                  max: 1,
                  rest: 0.8,
                  taper: "Linear",
                  orientation: "Vertical",
                  length: 170,
                },
                onEmit: ({ value }) => Message.Faded({ channel: name, value }),
              }),
            ),
            h.div.pipe(css(meterBox)).children(
              Meter(h, {
                label: `Deck ${name} meter`,
                level: sent[name],
                segments: 14,
                orientation: "Vertical",
              }),
            ),
          ),
          Legend(h, name),
        );
    return Module(h, "Mixer").children(
      Title(h, "Mixer"),
      h.div.pipe(css(captioned)).children(
        h.div.pipe(css(dial)).children(
          Knob(h, {
            key: "tempo",
            props: {
              label: "Tempo",
              valueText: `${h.reads.tempo.toFixed(1)} BPM`,
              value: h.reads.tempo,
              min: tempoRange.min,
              max: tempoRange.max,
              rest: tempoRange.rest,
              taper: "Linear",
              feedback: true,
            },
            onEmit: ({ value }) => Message.TempoTurned({ value }),
          }),
        ),
        Legend(h, "Tempo"),
      ),
      h.div.pipe(css(strips)).children(channels.map(channel)),
      h.div.pipe(css(captioned)).children(
        h.div.pipe(css(cross)).children(
          Fader(h, {
            key: "cross",
            props: {
              label: "Crossfader",
              valueText: crossText(h.reads.mix),
              value: h.reads.mix,
              min: -1,
              max: 1,
              rest: 0,
              taper: "Linear",
              feedback: true,
              orientation: "Horizontal",
              length: 200,
            },
            onEmit: ({ value }) => Message.Crossed({ value }),
          }),
        ),
        Legend(h, "A · Crossfader · B"),
      ),
      h.div.pipe(css(row)).children(
        h.div.pipe(css(captioned)).children(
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
    );
  },
});
