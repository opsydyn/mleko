import { UiSchema } from "@effect/ui";
import { BrowserHost, Html, HtmlSubscription } from "@effect/ui/html";
import { Style, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Effect, Schema } from "effect";
import {
  Fader,
  JogWheel,
  KillSwitch,
  Knob,
  holdPeak,
  Lcd,
  materialAttribute,
  Meter,
  meterText,
  Pad,
  PushButton,
  scaleMarks,
  Selector,
  StepRow,
  Toggle,
  Waveform,
} from "@opsydyn/effect-knobs";

import { format, stories } from "../stories";

const materials = ["Matte", "Aluminium", "Signal", "Glass"] as const;
const tapers = ["Linear", "Log"] as const;
// The pane takes the material's accent unless given a colour of its own.
const inks = { Material: undefined, Amber: "#ffb347", Green: "#7dff9b", White: "#eef4ff" } as const;
const inkNames = ["Material", "Amber", "Green", "White"] as const;
const baseBpm = 128;
// Sixteenth notes at 120 beats a minute.
const stepMs = 125;
const transports = ["Run", "Stop"] as const;
const killModes = ["Momentary", "Latching"] as const;
const voices = ["BD", "SD", "LT", "MT", "HT", "RS", "CP", "CB", "CY", "OH", "CH"];
const variations = ["A", "AB", "B"];
const ranges = ["LO", "HI"];
const rings = {
  Orange: "#ff8a3d",
  Green: "#39e06a",
  Blue: "#3aa0ff",
  Red: "#ff4d4d",
  White: "#f2f4f8",
} as const;
const ringNames = ["Orange", "Green", "Blue", "Red", "White"] as const;
// A made-up track to draw: a beat that builds, drops out and comes back.
const trackSeconds = 40;
const demoWave = (() => {
  const columns = 240;
  const high = Array.from({ length: columns }, (_, column) => {
    const through = column / columns;
    const section = through < 0.2 ? 0.35 : through > 0.55 && through < 0.66 ? 0.15 : 0.8;
    const beat =
      column % 8 === 0 ? 1 : column % 4 === 0 ? 0.7 : 0.45 + 0.25 * Math.sin(column * 1.7);
    return Math.min(1, section * beat);
  });
  return { high, low: high.map((value) => -value * 0.92) };
})();
// How loud the made-up track is at `progress`, with a little movement between its columns.
const demoLevel = (progress: number) => {
  const at = progress * demoWave.high.length;
  const column = Math.floor(at) % demoWave.high.length;
  return demoWave.high[column]! * (0.75 + 0.25 * Math.cos((at - column) * Math.PI));
};
const lengths = { min: 140, max: 360 };
// Two rows of four, coloured the way a deck's cue pads usually are.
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

const ink = "#e8e5dd";
const dim = "#8d8f8a";
const frame = Style.make({
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr)",
  gap: "1px",
  background: "#2a2c30",
  border: "1px solid #2a2c30",
  borderRadius: "14px",
  overflow: "hidden",
});
// Room for the props panel beside the control, once the page is wide enough.
const split = Style.make({}).pipe(
  Style.when(When.minWidth("760px"), { gridTemplateColumns: "minmax(0, 1fr) 300px" }),
);
// The faceplate the control sits on: dark, lit softly from above.
const surface = Style.make({
  display: "grid",
  placeItems: "center",
  alignContent: "center",
  gap: "22px",
  minHeight: "360px",
  padding: "32px",
  background: "radial-gradient(circle at 50% 0%, #2b2d31, #121315 75%)",
});
const compact = Style.make({ minHeight: "240px" });
const readout = Style.make({
  fontVariantNumeric: "tabular-nums",
  fontSize: "13px",
  color: ink,
});
const panel = Style.make({
  display: "grid",
  alignContent: "start",
  gap: "20px",
  padding: "20px 16px",
  background: "#17181b",
  fontSize: "12px",
  color: dim,
});
const group = Style.make({ display: "grid", gap: "8px", margin: "0", padding: "0", border: "0" });
const legend = Style.make({
  padding: "0",
  textTransform: "uppercase",
  letterSpacing: "0.12em",
  fontSize: "10px",
});
const choices = Style.make({ display: "flex", flexWrap: "wrap", gap: "6px" });
const choice = Style.make({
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
  Style.when(When.disabled, { opacity: "0.4", cursor: "not-allowed" }),
);
// The event monitor: a small instrument screen, newest reading at the top.
const rows = 6;
const monitor = Style.make({
  display: "grid",
  gap: "6px",
  padding: "8px 10px 10px",
  borderRadius: "6px",
  background: "linear-gradient(180deg, #0b1211, #050908)",
  boxShadow:
    "inset 0 1px 4px rgb(0 0 0 / 0.9), inset 0 0 0 1px rgb(255 255 255 / 0.04), 0 0.5px 0 rgb(255 255 255 / 0.12)",
  fontFamily: "ui-monospace, monospace",
  fontSize: "11px",
  fontVariantNumeric: "tabular-nums",
});
const monitorHead = Style.make({
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  fontSize: "9px",
  letterSpacing: "0.14em",
  textTransform: "uppercase",
  color: "#6e7681",
});
const lamp = Style.make({
  display: "inline-block",
  width: "6px",
  height: "6px",
  marginRight: "6px",
  borderRadius: "50%",
  background: "#2a2f36",
});
const lampLit = Style.make({ background: "#7ee787", boxShadow: "0 0 6px #7ee787" });
const log = Style.make({
  display: "grid",
  alignContent: "start",
  margin: "0",
  padding: "0",
  listStyle: "none",
  // Six readings tall whether or not it is full, so the panel does not jump.
  height: `${rows * 18}px`,
  overflow: "hidden",
});
const line = Style.make({
  display: "grid",
  gridTemplateColumns: "3ch minmax(0, 1fr)",
  gap: "8px",
  height: "18px",
  lineHeight: "18px",
  paddingLeft: "6px",
  borderLeft: "2px solid transparent",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
  color: "#e6edf3",
});
// The newest reading is marked; older ones dim as they sink.
const newest = Style.make({ borderLeftColor: "#7ee787", background: "rgb(126 231 135 / 0.07)" });
const ages = ["1", "0.78", "0.6", "0.46", "0.36", "0.28"].map((opacity) => Style.make({ opacity }));
const idle = Style.make({ color: "#6e7681", paddingLeft: "8px", lineHeight: "18px" });
// The colours of the code examples, so an event reads as the code that handles it.
const tints = {
  sequence: Style.make({ color: "#6e7681", textAlign: "right" }),
  source: Style.make({ color: "#7ee787" }),
  tag: Style.make({ color: "#d2a8ff" }),
  key: Style.make({ color: "#8b949e" }),
  number: Style.make({ color: "#79c0ff" }),
  boolean: Style.make({ color: "#ffa657" }),
  mark: Style.make({ color: "#6e7681" }),
};

type Token = readonly [keyof typeof tints, string];
// Splits an event written as `Source: Tag { key: value }` into coloured parts.
function tokens(event: string): ReadonlyArray<Token> {
  const parts: Token[] = [];
  const [, source, tag = "", body] = /^(?:(.+?): )?(\w+)(?: \{ (.*) \})?$/.exec(event) ?? [];
  if (source !== undefined) parts.push(["source", source], ["mark", " \u203a "]);
  parts.push(["tag", tag]);
  if (body === undefined) return parts;
  parts.push(["mark", " { "]);
  body.split(", ").forEach((field, index) => {
    const [key = "", value = ""] = field.split(": ");
    if (index > 0) parts.push(["mark", ", "]);
    parts.push(
      ["key", key],
      ["mark", ": "],
      [value === "true" || value === "false" ? "boolean" : "number", value],
    );
  });
  parts.push(["mark", " }"]);
  return parts;
}
// An event added to the top of the log, and counted.
const logged = (event: string) => ({
  events: (events: ReadonlyArray<string>) => [event, ...events].slice(0, rows),
  count: (count: number) => count + 1,
});
const sizes = {
  // Wide enough for the knob and the scale printed round it.
  Knob: Style.make({ width: "220px" }),
  Vertical: Style.make({ width: "56px" }),
  Horizontal: Style.make({ height: "56px" }),
  Jog: Style.make({ width: "min(260px, 100%)" }),
  // Room above for the cover to swing up into.
  Kill: Style.make({ width: "120px", marginTop: "70px" }),
  Lcd: Style.make({ display: "grid", justifyItems: "center", gap: "26px" }),
  Steps: Style.make({ width: "min(560px, 100%)" }),
  Selector: Style.make({ width: "200px" }),
  Toggles: Style.make({ display: "flex", alignItems: "center", gap: "40px" }),
  ToggleWide: Style.make({ width: "96px" }),
  ToggleTall: Style.make({ height: "64px" }),
  Buttons: Style.make({ display: "flex", gap: "36px" }),
  Button: Style.make({ width: "104px" }),
  Wave: Style.make({ width: "min(520px, 100%)" }),
  Meters: Style.make({ display: "flex", alignItems: "stretch", gap: "18px", height: "180px" }),
  MeterBars: Style.make({ display: "flex", gap: "4px" }),
  MeterBar: Style.make({ width: "14px" }),
  MeterFader: Style.make({ width: "44px" }),
  LcdKnob: Style.make({ width: "72px" }),
  Pads: Style.make({
    display: "grid",
    gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
    gap: "10px",
    width: "min(340px, 100%)",
  }),
};

const Message = UiSchema.TaggedEnum({
  Changed: { value: Schema.Number },
  Turned: { turns: Schema.Number },
  Held: { held: Schema.Boolean },
  PadStruck: { index: Schema.Number, velocity: Schema.Number },
  PadHeld: { index: Schema.Number },
  PadReleased: { index: Schema.Number },
  Armed: { armed: Schema.Boolean },
  PickedKillMode: { mode: Schema.Literals(killModes) },
  PickedInk: { ink: Schema.Literals(inkNames) },
  StepToggled: { index: Schema.Number, on: Schema.Boolean },
  PickedTransport: { transport: Schema.Literals(transports) },
  Ticked: { delta: Schema.Number },
  Chose: {
    field: Schema.Literals(["choice", "variation", "range"]),
    value: Schema.String,
    index: Schema.Number,
  },
  PickedRing: { ring: Schema.Literals(ringNames) },
  Pushed: { name: Schema.String, down: Schema.Boolean },
  Sought: { position: Schema.Number },
  Killed: { killed: Schema.Boolean },
  PickedMaterial: { material: Schema.Literals(materials) },
  PickedTaper: { taper: Schema.Literals(tapers) },
  Resized: { length: Schema.String },
});

const storyOf = (slug: string) => {
  const story = stories.find((candidate) => candidate.slug === slug);
  if (!story) throw new Error(`Unknown story ${slug}`);
  return story;
};

const Stage = Html.component({
  name: "Stage",
  props: Schema.Struct({ slug: Schema.String, panel: Schema.Boolean }),
  message: Message,
  model: Schema.Struct({
    value: Schema.Number,
    material: Schema.Literals(materials),
    taper: Schema.Literals(tapers),
    length: Schema.Number,
    held: Schema.Boolean,
    armed: Schema.Boolean,
    killMode: Schema.Literals(killModes),
    ink: Schema.Literals(inkNames),
    // The step sequencer: its pattern, where playback is, and time toward the next step.
    pattern: Schema.Array(Schema.Boolean),
    playhead: Schema.Number,
    running: Schema.Boolean,
    clock: Schema.Number,
    // The selector's and the two toggles' chosen options.
    choice: Schema.String,
    variation: Schema.String,
    range: Schema.String,
    ring: Schema.Literals(ringNames),
    // How far through the made-up track playback is, from 0 to 1.
    progress: Schema.Number,
    // The meter's held peak, as an amplitude and its age.
    peak: Schema.Struct({ level: Schema.Number, age: Schema.Number }),
    // Which pads hold a cue.
    pads: Schema.Array(Schema.Boolean),
    // The most recent events, newest first, and how many there have been in all.
    events: Schema.Array(Schema.String),
    count: Schema.Number,
  }),
}).make({
  init: ({ props }) => {
    const story = storyOf(props.slug);
    return {
      value: story.rest,
      material: "Matte" as const,
      taper: story.taper,
      length: story.length,
      held: false,
      armed: false,
      killMode: "Momentary" as const,
      ink: "Material" as const,
      pattern: Array.from({ length: 16 }, (_, index) => index % 4 === 0 || index === 10),
      playhead: 0,
      running: true,
      clock: 0,
      choice: "SD",
      variation: "A",
      range: "LO",
      ring: "Orange" as const,
      progress: 0.3,
      peak: { level: 0, age: 0 },
      pads: padColors.map((_, index) => index === 0 || index === 5),
      events: [],
      count: 0,
    };
  },
  update: {
    Changed: ($, { value }) =>
      $.evolve({
        value,
        ...logged(`Changed { value: ${Number(value.toPrecision(5))} }`),
      }),
    Turned: ($, { turns }) =>
      $.evolve({
        value: (total) => total + turns,
        ...logged(`Turned { turns: ${Number(turns.toPrecision(3))} }`),
      }),
    Held: ($, { held }) =>
      $.evolve({
        held,
        ...logged(`Held { held: ${held} }`),
      }),
    // A strike sets the pad's cue; holding the pad clears it.
    PadStruck: ($, { index, velocity }) =>
      $.evolve({
        value: velocity,
        pads: (pads) => pads.map((lit, at) => lit || at === index),
        ...logged(`P${index + 1}: Struck { velocity: ${Number(velocity.toFixed(2))} }`),
      }),
    PadHeld: ($, { index }) =>
      $.evolve({
        pads: (pads) => pads.map((lit, at) => lit && at !== index),
        ...logged(`P${index + 1}: Held`),
      }),
    PadReleased: ($, { index }) =>
      $.evolve({
        ...logged(`P${index + 1}: Released`),
      }),
    Armed: ($, { armed }) =>
      $.evolve({
        armed,
        ...logged(`Armed { armed: ${armed} }`),
      }),
    Killed: ($, { killed }) =>
      $.evolve({
        held: killed,
        ...logged(`Killed { killed: ${killed} }`),
      }),
    PickedInk: ($, { ink }) => $.evolve({ ink }),
    // Changing mode starts again with nothing thrown.
    PickedKillMode: ($, { mode }) => $.evolve({ killMode: mode, held: false }),
    StepToggled: ($, { index, on }) =>
      $.evolve({
        pattern: (pattern) => pattern.map((step, at) => (at === index ? on : step)),
        ...logged(`Toggled { index: ${index}, on: ${on} }`),
      }),
    PickedTransport: ($, { transport }) => $.evolve({ running: transport === "Run", clock: 0 }),
    Chose: ($, { field, value, index }) =>
      $.evolve({ [field]: value, ...logged(`Selected { value: ${value}, index: ${index} }`) }),
    PickedRing: ($, { ring }) => $.evolve({ ring }),
    Pushed: ($, { name, down }) =>
      $.evolve({
        // Play latches on its press; Cue only shows while it is held.
        running: (running) => (name === "Play" && down ? !running : running),
        held: (held) => (name === "Cue" ? down : held),
        ...logged(`${name}: ${down ? "Pressed" : "Released"}`),
      }),
    Sought: ($, { position }) =>
      $.evolve({
        progress: position,
        ...logged(`Sought { position: ${Number(position.toFixed(3))} }`),
      }),
    Ticked: ($, { delta }) => {
      // A tab back from the background reports one long frame; do not race to catch up.
      if (storyOf($.props.slug).control !== "Steps") {
        const frame = Math.min(delta, 100);
        const progress = ($.model.progress + frame / 1000 / trackSeconds) % 1;
        return $.evolve({
          progress,
          // The meter story holds a peak over the made-up track, after its fader.
          peak: (peak) => holdPeak(peak, demoLevel(progress) * $.model.value, frame),
        });
      }
      const clock = $.model.clock + Math.min(delta, 100);
      return clock < stepMs
        ? $.evolve({ clock })
        : $.evolve({
            clock: clock - stepMs,
            playhead: (playhead) => (playhead + 1) % $.model.pattern.length,
          });
    },
    PickedMaterial: ($, { material }) => $.evolve({ material }),
    PickedTaper: ($, { taper }) => $.evolve({ taper }),
    Resized: ($, { length }) => {
      const next = Number(length);
      return Number.isFinite(next)
        ? $.evolve({ length: Math.min(lengths.max, Math.max(lengths.min, next)) })
        : $.model;
    },
  },
  subscriptions: ({ model, props }) => [
    model.running &&
      ["Steps", "Waveform", "Button", "Meter"].includes(storyOf(props.slug).control) &&
      HtmlSubscription.onAnimationFrame((delta) => Message.Ticked({ delta })),
  ],
  view: (h, model) => {
    const story = storyOf(h.props.slug);
    const seconds = model.progress * trackSeconds;
    const clockText = (value: number) =>
      `${Math.floor(value / 60)}:${Math.floor(value % 60)
        .toString()
        .padStart(2, "0")}`;
    const valueText =
      story.control === "Meter"
        ? `Level ${meterText(demoLevel(model.progress) * model.value)}`
        : story.control === "Selector"
          ? `Instrument ${model.choice}`
          : story.control === "Toggle"
            ? `Variation ${model.variation} · range ${model.range}`
            : story.control === "Button"
              ? model.held
                ? "Cueing"
                : model.running
                  ? "Playing"
                  : "Paused"
              : story.control === "Waveform"
                ? `${clockText(seconds)} of ${clockText(trackSeconds)}`
                : story.control === "Steps"
                  ? `Step ${model.playhead + 1} of ${model.pattern.length}`
                  : story.control === "Kill"
                    ? model.held
                      ? "Killing"
                      : model.armed
                        ? "Armed"
                        : "Guard closed"
                    : format(story.unit, model.value) +
                      (story.control === "Jog" && model.held ? " · held" : "");
    const range = {
      label: story.label,
      valueText,
      value: model.value,
      min: story.min,
      max: story.max,
      rest: story.rest,
      taper: model.taper,
      feedback: true,
    };
    const onEmit = ({ value }: { readonly value: number }) => Message.Changed({ value });
    const chose =
      (field: "choice" | "variation" | "range") =>
      ({ value, index }: { readonly value: string; readonly index: number }) =>
        Message.Chose({ field, value, index });
    const heard = demoLevel(model.progress) * model.value;
    // Seven marks round the dial, numbered at every other one, in the story's own units.
    const brief = (value: number) =>
      story.unit === "hertz"
        ? value < 1000
          ? String(Math.round(value))
          : Math.round(value / 1000) + "k"
        : (value > 0 ? "+" : "") + Math.round(value);
    const dialScale = scaleMarks(
      { min: story.min, max: story.max, taper: model.taper },
      story.unit === "hertz" ? 7 : 9,
    ).map((mark, index) => (index % 2 === 0 ? { ...mark, label: brief(mark.value) } : mark));
    const control =
      story.control === "Meter"
        ? h.div.pipe(css(sizes.Meters)).children(
            h.div.pipe(css(sizes.MeterBars)).children(
              ...(["Left", "Right"] as const).map((side) =>
                h.div
                  .key(side)
                  .pipe(css(sizes.MeterBar))
                  .children(
                    Meter(h, {
                      label: side,
                      // The right channel runs a touch quieter, so the two can be told apart.
                      level: heard * (side === "Left" ? 1 : 0.8),
                      peak: model.peak.level * (side === "Left" ? 1 : 0.8),
                      segments: 16,
                      orientation: "Vertical",
                    }),
                  ),
              ),
            ),
            h.div.pipe(css(sizes.MeterFader)).children(
              Fader(h, {
                props: { ...range, orientation: "Vertical", length: 180 },
                onEmit,
              }),
            ),
          )
        : story.control === "Selector"
          ? h.div.pipe(css(sizes.Selector)).children(
              Selector(h, {
                props: { label: story.label, options: voices, value: model.choice, feedback: true },
                onEmit: chose("choice"),
              }),
            )
          : story.control === "Toggle"
            ? h.div.pipe(css(sizes.Toggles)).children(
                h.div.pipe(css(sizes.ToggleWide)).children(
                  Toggle(h, {
                    key: "variation",
                    props: {
                      label: "Variation",
                      options: variations,
                      value: model.variation,
                      orientation: "Horizontal",
                      feedback: true,
                    },
                    onEmit: chose("variation"),
                  }),
                ),
                h.div.pipe(css(sizes.ToggleTall)).children(
                  Toggle(h, {
                    key: "range",
                    props: {
                      label: "Range",
                      options: ranges,
                      value: model.range,
                      orientation: "Vertical",
                      feedback: true,
                    },
                    onEmit: chose("range"),
                  }),
                ),
              )
            : story.control === "Button"
              ? h.div.pipe(css(sizes.Buttons)).children(
                  ...(["Cue", "Play"] as const).map((name) =>
                    h.div
                      .key(name)
                      .pipe(css(sizes.Button))
                      .children(
                        PushButton(h, {
                          key: name,
                          props: {
                            label: name === "Cue" ? "Cue" : "Play or pause",
                            legend: name === "Cue" ? "CUE" : "\u25b6\u2009\u275a\u275a",
                            ring: name === "Cue" ? rings[model.ring] : rings.Green,
                            // Cue lights while held; Play is lit while running and breathes while paused.
                            lit: name === "Cue" ? model.held : model.running,
                            pulse: name === "Play" && !model.running,
                          },
                          onEmit: (event) =>
                            Message.Pushed({ name, down: event._tag === "Pressed" }),
                        }),
                      ),
                  ),
                )
              : story.control === "Waveform"
                ? h.div.pipe(css(sizes.Wave)).children(
                    Waveform(h, {
                      props: {
                        label: story.label,
                        valueText: `${clockText(seconds)} of ${clockText(trackSeconds)}`,
                        low: demoWave.low,
                        high: demoWave.high,
                        progress: model.progress,
                      },
                      onEmit: ({ position }) => Message.Sought({ position }),
                    }),
                  )
                : story.control === "Steps"
                  ? h.div.pipe(css(sizes.Steps)).children(
                      StepRow(h, {
                        props: {
                          label: story.label,
                          steps: model.pattern,
                          playing: model.playhead,
                        },
                        onEmit: ({ index, on }) => Message.StepToggled({ index, on }),
                      }),
                    )
                  : story.control === "Lcd"
                    ? h.div.pipe(css(sizes.Lcd)).children(
                        Lcd(h, {
                          label: story.label,
                          ink: inks[model.ink],
                          readouts: [
                            {
                              caption: "BPM",
                              value: (baseBpm * (1 + model.value / 100)).toFixed(1),
                              digits: 4,
                              size: "Large",
                            },
                            {
                              caption: "Pitch",
                              value: (model.value > 0 ? "+" : "") + model.value.toFixed(1),
                              digits: 3,
                              unit: "%",
                            },
                            { caption: "Time", value: "1:23.4" },
                            { caption: "Deck", value: model.value === 0 ? "LOC" : "FrEE" },
                          ],
                        }),
                        h.div.pipe(css(sizes.LcdKnob)).children(Knob(h, { props: range, onEmit })),
                      )
                    : story.control === "Kill"
                      ? h.div.pipe(css(sizes.Kill)).children(
                          KillSwitch(h, {
                            props: {
                              label: story.label,
                              latching: model.killMode === "Latching",
                              killed: model.held,
                            },
                            onEmit: (event) =>
                              event._tag === "Armed"
                                ? Message.Armed({ armed: event.armed })
                                : Message.Killed({ killed: event.killed }),
                          }),
                        )
                      : story.control === "Pads"
                        ? h.div.pipe(css(sizes.Pads)).children(
                            padColors.map((color, index) =>
                              Pad(h, {
                                key: String(index),
                                props: {
                                  label: `Cue ${index + 1}`,
                                  status: model.pads[index] ? "set" : "empty",
                                  color,
                                  lit: model.pads[index] === true,
                                },
                                onEmit: (event) =>
                                  event._tag === "Struck"
                                    ? Message.PadStruck({ index, velocity: event.velocity })
                                    : event._tag === "Held"
                                      ? Message.PadHeld({ index })
                                      : Message.PadReleased({ index }),
                              }),
                            ),
                          )
                        : story.control === "Jog"
                          ? h.div.pipe(css(sizes.Jog)).children(
                              JogWheel(h, {
                                props: { label: story.label, valueText },
                                onEmit: (event) =>
                                  event._tag === "Turned"
                                    ? Message.Turned({ turns: event.turns })
                                    : Message.Held({ held: event.held }),
                              }),
                            )
                          : story.control === "Knob"
                            ? h.div
                                .pipe(css(sizes.Knob))
                                .children(
                                  Knob(h, { props: { ...range, scale: dialScale }, onEmit }),
                                )
                            : h.div.pipe(css(sizes[story.orientation])).children(
                                Fader(h, {
                                  props: {
                                    ...range,
                                    orientation: story.orientation,
                                    length: model.length,
                                  },
                                  onEmit,
                                }),
                              );
    const pick = <A extends string>(
      title: string,
      options: ReadonlyArray<A>,
      current: A,
      message: (option: A) => (typeof Message)["Type"],
      allowed: (option: A) => boolean = () => true,
    ) =>
      h.fieldset.pipe(css(group)).children(
        h.legend.pipe(css(legend)).children(title),
        h.div.pipe(css(choices)).children(
          options.map((option) =>
            h.button
              .key(option)
              .attr("type", "button")
              .attr("aria-pressed", option === current ? "true" : "false")
              .attr("disabled", allowed(option) ? undefined : "")
              .pipe(css(choice))
              .on("click", message(option))
              .children(option),
          ),
        ),
      );
    return h.div.pipe(css(frame, h.props.panel && split)).children(
      h.div
        .attr(materialAttribute, model.material)
        .pipe(css(surface, !h.props.panel && compact))
        .children(control, h.output.pipe(css(readout)).children(valueText)),
      h.props.panel &&
        h.div.pipe(css(panel)).children(
          story.control !== "Pads" &&
            pick("Material", materials, model.material, (material) =>
              Message.PickedMaterial({ material }),
            ),
          (story.control === "Knob" || story.control === "Fader") &&
            pick(
              "Taper",
              tapers,
              model.taper,
              (taper) => Message.PickedTaper({ taper }),
              // A Log taper has no meaning on a range that reaches zero.
              (taper) => taper === "Linear" || story.min > 0,
            ),
          story.control === "Kill" &&
            pick("Mode", killModes, model.killMode, (mode) => Message.PickedKillMode({ mode })),
          story.control === "Button" &&
            pick("Cue ring", ringNames, model.ring, (ring) => Message.PickedRing({ ring })),
          (story.control === "Steps" ||
            story.control === "Waveform" ||
            story.control === "Meter") &&
            pick("Transport", transports, model.running ? "Run" : "Stop", (transport) =>
              Message.PickedTransport({ transport }),
            ),
          story.control === "Lcd" &&
            pick("Ink", inkNames, model.ink, (ink) => Message.PickedInk({ ink })),
          story.control === "Fader" &&
            h.fieldset.pipe(css(group)).children(
              h.legend.pipe(css(legend)).children(`Length ${model.length} px`),
              h.input
                .attrs({
                  type: "range",
                  min: String(lengths.min),
                  max: String(lengths.max),
                  "aria-label": "Length in pixels",
                })
                .value(String(model.length))
                .on("input", ({ value }) => Message.Resized({ length: value })),
            ),
          h.div.pipe(css(monitor)).children(
            h.div
              .pipe(css(monitorHead))
              .children(
                h.span(h.span.pipe(css(lamp, model.count > 0 && lampLit)), "Events"),
                h.span(`n = ${String(model.count).padStart(3, "0")}`),
              ),
            h.ol
              .attrs({ "aria-live": "polite", "aria-label": "Events, newest first" })
              .pipe(css(log))
              .children(
                model.events.length === 0
                  ? h.li.key("empty").pipe(css(idle)).children("waiting for input")
                  : model.events.map((event, index) =>
                      h.li
                        .key(`${model.count - index}`)
                        .pipe(css(line, ages[index], index === 0 && newest))
                        .children(
                          h.span
                            .pipe(css(tints.sequence))
                            .children(String(model.count - index).padStart(3, "0")),
                          h.span(
                            tokens(event).map(([tint, text], at) =>
                              h.span.key(`${at}`).pipe(css(tints[tint])).children(text),
                            ),
                          ),
                        ),
                    ),
              ),
          ),
        ),
    );
  },
});

// Mounts a stage into every placeholder on the page, for as long as the page lives.
export function mountStages() {
  for (const element of document.querySelectorAll<HTMLElement>("[data-stage]")) {
    const slug = element.dataset.stage ?? "";
    const panel = element.dataset.panel === "true";
    Effect.runFork(
      Effect.scoped(
        Effect.gen(function* () {
          yield* BrowserHost.mountEffect(Stage, { slug, panel }, element);
          yield* Effect.never;
        }),
      ),
    );
  }
}
