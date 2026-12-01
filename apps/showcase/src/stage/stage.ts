import { UiSchema } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import { Style, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Effect, Schema } from "effect";
import { Fader, JogWheel, KillSwitch, Knob, Lcd, materialAttribute, Pad } from "effect-knobs";

import { format, stories } from "../stories";

const materials = ["Matte", "Aluminium", "Signal", "Glass"] as const;
const tapers = ["Linear", "Log"] as const;
// The pane takes the material's accent unless given a colour of its own.
const inks = { Material: undefined, Amber: "#ffb347", Green: "#7dff9b", White: "#eef4ff" } as const;
const inkNames = ["Material", "Amber", "Green", "White"] as const;
const baseBpm = 128;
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
  Style.when(When.minWidth("760px"), { gridTemplateColumns: "minmax(0, 1fr) 260px" }),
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
  padding: "20px",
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
const log = Style.make({
  display: "grid",
  alignContent: "start",
  gap: "4px",
  margin: "0",
  padding: "0",
  listStyle: "none",
  fontVariantNumeric: "tabular-nums",
  color: ink,
  minHeight: "108px",
});
const sizes = {
  Knob: Style.make({ width: "148px" }),
  Vertical: Style.make({ width: "56px" }),
  Horizontal: Style.make({ height: "56px" }),
  Jog: Style.make({ width: "min(260px, 100%)" }),
  // Room above for the cover to swing up into.
  Kill: Style.make({ width: "120px", marginTop: "70px" }),
  Lcd: Style.make({ display: "grid", justifyItems: "center", gap: "26px" }),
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
    // Which pads hold a cue.
    pads: Schema.Array(Schema.Boolean),
    // The most recent events, newest first.
    events: Schema.Array(Schema.String),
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
      pads: padColors.map((_, index) => index === 0 || index === 5),
      events: [],
    };
  },
  update: {
    Changed: ($, { value }) =>
      $.evolve({
        value,
        events: (events) =>
          [`Changed { value: ${Number(value.toPrecision(5))} }`, ...events].slice(0, 6),
      }),
    Turned: ($, { turns }) =>
      $.evolve({
        value: (total) => total + turns,
        events: (events) =>
          [`Turned { turns: ${Number(turns.toPrecision(3))} }`, ...events].slice(0, 6),
      }),
    Held: ($, { held }) =>
      $.evolve({
        held,
        events: (events) => [`Held { held: ${held} }`, ...events].slice(0, 6),
      }),
    // A strike sets the pad's cue; holding the pad clears it.
    PadStruck: ($, { index, velocity }) =>
      $.evolve({
        value: velocity,
        pads: (pads) => pads.map((lit, at) => lit || at === index),
        events: (events) =>
          [`Pad ${index + 1}: Struck { velocity: ${velocity} }`, ...events].slice(0, 6),
      }),
    PadHeld: ($, { index }) =>
      $.evolve({
        pads: (pads) => pads.map((lit, at) => lit && at !== index),
        events: (events) => [`Pad ${index + 1}: Held`, ...events].slice(0, 6),
      }),
    PadReleased: ($, { index }) =>
      $.evolve({
        events: (events) => [`Pad ${index + 1}: Released`, ...events].slice(0, 6),
      }),
    Armed: ($, { armed }) =>
      $.evolve({
        armed,
        events: (events) => [`Armed { armed: ${armed} }`, ...events].slice(0, 6),
      }),
    Killed: ($, { killed }) =>
      $.evolve({
        held: killed,
        events: (events) => [`Killed { killed: ${killed} }`, ...events].slice(0, 6),
      }),
    PickedInk: ($, { ink }) => $.evolve({ ink }),
    PickedMaterial: ($, { material }) => $.evolve({ material }),
    PickedTaper: ($, { taper }) => $.evolve({ taper }),
    Resized: ($, { length }) => {
      const next = Number(length);
      return Number.isFinite(next)
        ? $.evolve({ length: Math.min(lengths.max, Math.max(lengths.min, next)) })
        : $.model;
    },
  },
  view: (h, model) => {
    const story = storyOf(h.props.slug);
    const valueText =
      story.control === "Kill"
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
      story.control === "Lcd"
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
            pick(
              "Taper",
              tapers,
              model.taper,
              (taper) => Message.PickedTaper({ taper }),
              // A Log taper has no meaning on a range that reaches zero.
              (taper) => taper === "Linear" || story.min > 0,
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
          h.fieldset.pipe(css(group)).children(
            h.legend.pipe(css(legend)).children("Events"),
            h.ol
              .attr("aria-live", "polite")
              .pipe(css(log))
              .children(
                model.events.length === 0
                  ? h.li.key("empty").children("Move the control")
                  : model.events.map((event, index) =>
                      h.li.key(`${model.events.length - index}`).children(event),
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
