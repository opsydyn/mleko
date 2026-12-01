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
  Lcd,
  materialAttribute,
  Pad,
  StepRow,
} from "effect-knobs";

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
  Knob: Style.make({ width: "148px" }),
  Vertical: Style.make({ width: "56px" }),
  Horizontal: Style.make({ height: "56px" }),
  Jog: Style.make({ width: "min(260px, 100%)" }),
  // Room above for the cover to swing up into.
  Kill: Style.make({ width: "120px", marginTop: "70px" }),
  Lcd: Style.make({ display: "grid", justifyItems: "center", gap: "26px" }),
  Steps: Style.make({ width: "min(560px, 100%)" }),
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
  PickedInk: { ink: Schema.Literals(inkNames) },
  StepToggled: { index: Schema.Number, on: Schema.Boolean },
  PickedTransport: { transport: Schema.Literals(transports) },
  Ticked: { delta: Schema.Number },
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
    ink: Schema.Literals(inkNames),
    // The step sequencer: its pattern, where playback is, and time toward the next step.
    pattern: Schema.Array(Schema.Boolean),
    playhead: Schema.Number,
    running: Schema.Boolean,
    clock: Schema.Number,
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
      ink: "Material" as const,
      pattern: Array.from({ length: 16 }, (_, index) => index % 4 === 0 || index === 10),
      playhead: 0,
      running: true,
      clock: 0,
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
    StepToggled: ($, { index, on }) =>
      $.evolve({
        pattern: (pattern) => pattern.map((step, at) => (at === index ? on : step)),
        ...logged(`Toggled { index: ${index}, on: ${on} }`),
      }),
    PickedTransport: ($, { transport }) => $.evolve({ running: transport === "Run", clock: 0 }),
    Ticked: ($, { delta }) => {
      // A tab back from the background reports one long frame; do not race to catch up.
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
      storyOf(props.slug).control === "Steps" &&
      HtmlSubscription.onAnimationFrame((delta) => Message.Ticked({ delta })),
  ],
  view: (h, model) => {
    const story = storyOf(h.props.slug);
    const valueText =
      story.control === "Steps"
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
    const control =
      story.control === "Steps"
        ? h.div.pipe(css(sizes.Steps)).children(
            StepRow(h, {
              props: { label: story.label, steps: model.pattern, playing: model.playhead },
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
                  props: { label: story.label },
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
                  ? h.div.pipe(css(sizes.Knob)).children(Knob(h, { props: range, onEmit }))
                  : h.div.pipe(css(sizes[story.orientation])).children(
                      Fader(h, {
                        props: { ...range, orientation: story.orientation, length: model.length },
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
          story.control !== "Jog" &&
            story.control !== "Pads" &&
            story.control !== "Kill" &&
            story.control !== "Lcd" &&
            story.control !== "Steps" &&
            pick(
              "Taper",
              tapers,
              model.taper,
              (taper) => Message.PickedTaper({ taper }),
              // A Log taper has no meaning on a range that reaches zero.
              (taper) => taper === "Linear" || story.min > 0,
            ),
          story.control === "Steps" &&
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
