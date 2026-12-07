import { Style } from "@pleat/core";
import { css } from "@pleat/ui";
import { JogWheel, Lcd, Legend, PushButton, Waveform } from "@opsydyn/effect-knobs";
import { Boolean as Bool, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";

import {
  advance,
  barBeats,
  counter,
  loopBars,
  mix,
  position,
  progress,
  scrubbed,
  sideOf,
  tempo,
  transport,
  type Transport,
} from "../../state/desk.ts";
import { palette } from "../../styles/tokens.ts";
import { captioned, Module, row, Title } from "../parts.ts";

// The deck: a CD player's platter, its transport and its display. It is the desk's
// clock. While it runs, every frame moves the loop on at the tempo, and the other
// islands follow the loop.

const Message = UiSchema.TaggedEnum({
  Frame: { delta: Schema.Number },
  Played: {},
  Cued: {},
  Scrubbed: { turns: Schema.Number },
  Sought: { position: Schema.Number },
  TransportChanged: { running: Schema.Boolean },
});

const screen = Style.make({ width: "100%", maxWidth: "280px" });
const wave = Style.make({ width: "100%", maxWidth: "280px" });
const platter = Style.make({ width: "100%", maxWidth: "210px" });
const button = Style.make({ width: "64px" });

// The loop as a picture: four bars, louder on each beat, with a quieter last bar.
const columns = 160;
const loopBeats = barBeats * loopBars;
const shape = Array.from({ length: columns }, (_, column) => {
  const beat = (column / columns) * loopBeats;
  const hit = (1 - (beat % 1)) ** 2;
  const bar = Bool.match(beat >= loopBeats - barBeats, { onTrue: () => 0.55, onFalse: () => 1 });
  return Math.min(1, (0.25 + 0.75 * hit) * bar);
});
const loopWave = { high: shape, low: shape.map((value) => -value * 0.9) };
const loopGrid = {
  beats: Array.from({ length: loopBeats }, (_, beat) => beat / loopBeats),
  phrase: loopBars,
};

const flipped = (now: Transport): Transport =>
  Bool.match(now === "Run", { onTrue: () => "Stop" as const, onFalse: () => "Run" as const });
const playIcon = (running: boolean) =>
  Bool.match(running, { onTrue: () => "pause" as const, onFalse: () => "play" as const });
const playLabel = (running: boolean) =>
  Bool.match(running, { onTrue: () => "Pause", onFalse: () => "Play" });
// Short, since the platter prints it on its centre glass as well as saying it.
const placeText = (at: number) => {
  const { bar, beat } = counter(at);
  return `Bar ${bar}.${beat}`;
};

export const Deck = Html.component({
  name: "Deck",
  props: Schema.Struct({}),
  model: Schema.Struct({ running: Schema.Boolean }),
  message: Message,
  reads: {
    tempo,
    position,
    mix,
    transport: {
      provider: transport,
      onChange: (value) => Message.TransportChanged({ running: value === "Run" }),
    },
  },
}).make({
  init: () => ({ running: false }),
  update: {
    Frame: ($, { delta }) => $.run(position.set(advance($.reads.position, $.reads.tempo, delta))),
    Played: ($) => $.run(transport.set(flipped($.reads.transport))),
    // Cue is a CD deck's: back to the start, and wait.
    Cued: ($) => $.run(transport.set("Stop"), position.set(0)),
    // One turn of the platter is one bar.
    Scrubbed: ($, { turns }) => $.run(position.set(scrubbed($.reads.position, turns * barBeats))),
    Sought: ($, { position: through }) => $.run(position.set(scrubbed(0, through * loopBeats))),
    TransportChanged: ($, { running }) => $.set({ running }),
  },
  subscriptions: ({ model }) => [
    model.running && HtmlSubscription.onAnimationFrame((delta) => Message.Frame({ delta })),
  ],
  view: (h) => {
    const running = h.reads.transport === "Run";
    const at = h.reads.position;
    const { bar, beat } = counter(at);
    const heard = sideOf(h.reads.mix) !== "B";
    return Module(h, "Deck A").children(
      Title(h, "Deck A"),
      h.div.pipe(css(screen)).children(
        Lcd(h, {
          label: "Deck A display",
          ink: palette.orange,
          readouts: [
            { caption: "Bar", value: String(bar), digits: 2, size: "Large" },
            { caption: "Beat", value: String(beat), digits: 1, size: "Large" },
            { caption: "BPM", value: h.reads.tempo.toFixed(1), digits: 4 },
          ],
        }),
      ),
      h.div.pipe(css(wave)).children(
        Waveform(h, {
          props: {
            label: "Deck A loop",
            valueText: placeText(at),
            low: loopWave.low,
            high: loopWave.high,
            progress: progress(at),
            grid: loopGrid,
          },
          onEmit: ({ position: through }) => Message.Sought({ position: through }),
        }),
      ),
      h.div.pipe(css(platter)).children(
        // A disc platter: decks here are CD players, so there is no arm.
        JogWheel(h, {
          props: {
            label: "Deck A platter",
            valueText: placeText(at),
            surface: "Turntable",
            ring: "Halo",
            turns: at / barBeats,
            lit: running && heard,
          },
          onEmit: {
            Turned: ({ turns }) => Message.Scrubbed({ turns }),
            Held: () => undefined,
          },
        }),
      ),
      h.div.pipe(css(row)).children(
        h.div.pipe(css(captioned)).children(
          h.div.pipe(css(button)).children(
            PushButton(h, {
              key: "cue",
              props: {
                label: "Cue",
                legend: "CUE",
                icon: "cue",
                ring: palette.orange,
                lit: !running,
              },
              onEmit: { Pressed: () => Message.Cued(), Released: () => undefined },
            }),
          ),
          Legend(h, "Cue"),
        ),
        h.div.pipe(css(captioned)).children(
          h.div.pipe(css(button)).children(
            PushButton(h, {
              key: "play",
              props: {
                label: playLabel(running),
                legend: "PLAY",
                icon: playIcon(running),
                ring: "#39e06a",
                lit: running,
                pulse: !running,
                on: running,
              },
              onEmit: { Pressed: () => Message.Played(), Released: () => undefined },
            }),
          ),
          Legend(h, "Play"),
        ),
      ),
    );
  },
});
