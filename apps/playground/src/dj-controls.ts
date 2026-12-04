import {
  Fader,
  Icon,
  JogWheel,
  Knob,
  materialAttribute,
  Meter,
  PushButton,
  Pad,
  Waveform,
} from "@opsydyn/effect-knobs";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { colours } from "@widmo/audio";
import "./dj-controls.css";
import { brandName, wordmark } from "./brand/brand";
import { KeepChoice, oneOf, RecallChoice } from "./choices";

const Side = Schema.Literals(["A", "B"]);
export type DjSide = typeof Side.Type;

const Control = Schema.Literals(["gain", "high", "mid", "low", "filter", "level", "pitch"]);
/** What both filter knobs add as they turn: nothing more, an echo or a gate. */
const Colour = Schema.Literals(colours);
const side = { side: Side };
const files = { ...side, files: Schema.Array(Schema.instanceOf(File)) };
const cue = { ...side, index: Schema.Number };
const actions = {
  Audio: files,
  Preset: files,
  Play: side,
  Cue: side,
  Pfl: side,
  Scrub: { ...side, seconds: Schema.Number },
  Hold: { ...side, held: Schema.Boolean },
  Nudge: { ...side, bend: Schema.Number },
  Seek: { ...side, position: Schema.Number },
  HotCue: cue,
  ClearCue: cue,
  MatchBpm: side,
  BeatCount: { ...side, count: Schema.Literals([0.5, 1, 2]) },
  Adjust: { ...side, control: Control, value: Schema.Number },
  Colour: { colour: Colour },
  Crossfade: { value: Schema.Number },
  Headphones: {},
  CueMix: { value: Schema.Number },
  CueLevel: { value: Schema.Number },
  Fullscreen: {},
  EnterDisco: {},
  ExitDisco: {},
  ToggleDiscoControls: {},
};
const Events = UiSchema.TaggedEnum(actions);
export type DjAction = typeof Events.Type;

const Platter = Schema.Literals(["Classic", "Needle", "Halo", "Turntable"]);
type Platter = typeof Platter.Type;
// How each choice dresses the jog wheels. Classic is the hand's alone; the rest follow the track.
const platters: Record<
  Platter,
  {
    readonly ring: "Segment" | "Needle" | "Halo";
    readonly surface: "Machined" | "Turntable";
    readonly follows: boolean;
  }
> = {
  Classic: { ring: "Segment", surface: "Machined", follows: false },
  Needle: { ring: "Needle", surface: "Machined", follows: true },
  Halo: { ring: "Halo", surface: "Machined", follows: true },
  Turntable: { ring: "Halo", surface: "Turntable", follows: true },
};
// The platter look is kept between visits under this key.
const platterKey = "widmo/dj/platter";
// One turn of the wheel scrubs this many seconds, which is also a record's turn at 33⅓ rpm.
const secondsPerTurn = 1.8;
const Message = UiSchema.TaggedEnum({
  ...actions,
  ArmClear: side,
  ChoosePlatter: { platter: Platter },
  PlatterRecalled: { platter: Platter },
  PlatterKept: { kept: Schema.Boolean },
});
type UiMessage = typeof Message.Type;
type View = Html.H<UiMessage>;

const Deck = Schema.Struct({
  track: Schema.String,
  preset: Schema.String,
  playing: Schema.Boolean,
  duration: Schema.Number,
  position: Schema.Number,
  bpm: Schema.Number,
  beatCount: Schema.Literals([0.5, 1, 2]),
  pitch: Schema.Number,
  lowWave: Schema.Array(Schema.Number),
  highWave: Schema.Array(Schema.Number),
  gain: Schema.Number,
  high: Schema.Number,
  mid: Schema.Number,
  low: Schema.Number,
  filter: Schema.Number,
  level: Schema.Number,
  pfl: Schema.Boolean,
  cues: Schema.Array(Schema.NullOr(Schema.Number)),
});
export type DjDeckProps = typeof Deck.Type;
const Desk = Schema.Struct({
  disco: Schema.Literals(["off", "shown", "hidden"]),
  A: Deck,
  B: Deck,
  crossfader: Schema.Number,
  colour: Colour,
  cueOutput: Schema.Boolean,
  canCueOutput: Schema.Boolean,
  cueMix: Schema.Number,
  cueLevel: Schema.Number,
  /** The desk's arrangement and the size of its unit in pixels, from the space it is given. */
  layout: Schema.Literals(["Wide", "Square", "Tall", "Low"]),
  unit: Schema.Number,
  masterLeft: Schema.optionalKey(Schema.Number),
  masterRight: Schema.optionalKey(Schema.Number),
});
export type DjDeskProps = typeof Desk.Type;
const emptyDeck: DjDeckProps = {
  track: "",
  preset: "",
  playing: false,
  duration: 0,
  position: 0,
  bpm: 0,
  beatCount: 1,
  pitch: 0,
  lowWave: [],
  highWave: [],
  gain: 0,
  high: 0,
  mid: 0,
  low: 0,
  filter: 0,
  level: 1,
  pfl: false,
  cues: [],
};
export const initialDjDesk: DjDeskProps = {
  disco: "off",
  A: emptyDeck,
  B: emptyDeck,
  crossfader: 0,
  colour: "Filter",
  cueOutput: false,
  canCueOutput: false,
  cueMix: 0,
  cueLevel: 1,
  layout: "Wide",
  unit: 8,
};
// Fader travel in units, by arrangement. A fader's length is a number of pixels.
const travel = {
  Wide: { tempo: 17, level: 19, crossfader: 17 },
  Square: { tempo: 21, level: 19, crossfader: 44 },
  Tall: { tempo: 21, level: 19, crossfader: 44 },
  Low: { tempo: 17, level: 19, crossfader: 22 },
} as const;
const faderLength = (
  desk: Pick<DjDeskProps, "layout" | "unit">,
  fader: "tempo" | "level" | "crossfader",
) => Math.round(travel[desk.layout][fader] * desk.unit);

const padColors = [
  "#ff6265",
  "#ffa650",
  "#f4cc56",
  "#8ac887",
  "#50c9bb",
  "#7fa9e4",
  "#ac90d5",
  "#dd94be",
];
const dials = [
  { control: "gain", caption: "Gain", min: -12, max: 12 },
  { control: "high", caption: "High", min: -24, max: 6 },
  { control: "mid", caption: "Mid", min: -24, max: 6 },
  { control: "low", caption: "Low", min: -24, max: 6 },
  { control: "filter", caption: "Filter", min: -1, max: 1 },
] as const;

function clock(seconds: number, tenths = false) {
  const ticks = Math.max(0, Math.floor(seconds * 10));
  const minutes = String(Math.floor(ticks / 600)).padStart(2, "0");
  const remaining = String(Math.floor(ticks / 10) % 60).padStart(2, "0");
  return minutes + ":" + remaining + (tenths ? "." + String(ticks % 10) : "");
}
const signed = (value: number, digits = 1) => (value >= 0 ? "+" : "") + value.toFixed(digits);
const percent = (value: number) => String(Math.round(value * 100)) + "%";
const badge = (h: View, deck: DjSide) =>
  h.span.class("dj-badge").attr("aria-hidden", "true").children(deck);

function filePicker(h: View, deck: DjSide, kind: "track" | "preset", caption: string) {
  return h.label.class("dj-picker dj-button").children(
    caption,
    h.input
      .attr("type", "file")
      .attr("accept", kind === "track" ? ".mp3,audio/mpeg" : ".milk")
      .attr("aria-label", "Load " + kind + " for deck " + deck)
      .value("")
      .on("change", ({ files }) =>
        kind === "track"
          ? Message.Audio({ side: deck, files })
          : Message.Preset({ side: deck, files }),
      ),
  );
}

function summary(h: View, side: DjSide, deck: DjDeckProps) {
  const title = deck.track.replace(/\.[^.]+$/, "") || deck.track;
  const status = !deck.track ? "Empty" : deck.playing ? "Playing" : "Paused";
  const fact = (label: string, value: string) => h.div.children(h.dt(label), h.dd(value));
  return h.section
    .class("dj-summary dj-card")
    .attr("data-side", side)
    .attr("aria-label", "Deck " + side + " track")
    .children(
      h.div
        .class("dj-heading")
        .children(
          badge(h, side),
          h.h2("Deck " + side),
          h.span.class("dj-state").attr("data-playing", String(deck.playing)).children(status),
        ),
      h.div
        .class("dj-track-name")
        .attr("title", deck.track)
        .children(title || "No track loaded"),
      h.div.class("dj-filename").children(deck.track),
      h.div
        .class("dj-wave")
        .attr("inert", deck.duration > 0 ? undefined : "")
        .children(
          Waveform(h, {
            key: "wave-" + side,
            props: {
              label: "Deck " + side + " position",
              valueText: clock(deck.position, true) + " of " + clock(deck.duration),
              low: deck.lowWave,
              high: deck.highWave,
              progress: deck.duration > 0 ? deck.position / deck.duration : 0,
            },
            onEmit: ({ position }) => Message.Seek({ side, position }),
          }),
          h.div
            .class("dj-clock")
            .children(
              h.span("00:00"),
              h.strong(clock(deck.position, true)),
              h.span(clock(deck.duration)),
            ),
        ),
      h.dl.class("dj-facts").children(
        fact("BPM", deck.bpm > 0 ? deck.bpm.toFixed(1) : "—"),
        fact("Pitch", signed(deck.pitch, 2) + "%"),
        deck.bpm > 0 &&
          h.div.children(
            h.dt("Beat count"),
            h.dd.children(
              h.select
                .attr("aria-label", "Beat count for deck " + side)
                .attr("title", "Correct the displayed BPM without changing playback speed")
                .on("change", ({ value }) =>
                  Message.BeatCount({ side, count: value === "2" ? 2 : value === "0.5" ? 0.5 : 1 }),
                )
                .children(
                  ([0.5, 1, 2] as const).map((count) =>
                    h.option
                      .key(String(count))
                      .attr("value", String(count))
                      .attr("selected", count === deck.beatCount ? "" : undefined)
                      .children(count === 0.5 ? "½×" : count + "×"),
                  ),
                ),
            ),
          ),
      ),
      h.div
        .class("dj-preset")
        .children(
          h.strong("Preset"),
          h.span.attr("title", deck.preset).children(deck.preset || "None loaded"),
          filePicker(h, side, "preset", "Load"),
        ),
    );
}

function crossfader(h: View, value: number, length: number, key = "crossfader") {
  return Fader(h, {
    key,
    props: {
      label: "Crossfader",
      valueText: "A " + percent(1 - value) + " · B " + percent(value),
      value,
      min: 0,
      max: 1,
      rest: 0.5,
      taper: "Linear",
      orientation: "Horizontal",
      length,
    },
    onEmit: ({ value }) => Message.Crossfade({ value }),
  });
}

function discoDeck(h: View, side: DjSide, deck: DjDeckProps) {
  return h.div
    .class("disco-deck")
    .attr("data-side", side)
    .children(
      h.button
        .class("disco-play")
        .attr("disabled", deck.track ? undefined : "")
        .attr("aria-label", (deck.playing ? "Pause" : "Play") + " deck " + side)
        .on("click", Message.Play({ side }))
        .children(side, Icon(h, deck.playing ? "pause" : "play")),
      h.div
        .class("disco-track")
        .children(
          h.strong(deck.track.replace(/\.[^.]+$/, "") || deck.track || "No track loaded"),
          h.small(
            (deck.bpm > 0 ? deck.bpm.toFixed(1) + " BPM" : "— BPM") + " · " + clock(deck.position),
          ),
        ),
    );
}
function discoOverlay(h: View, desk: DjDeskProps) {
  const shown = desk.disco === "shown";
  const percentB = Math.round(100 * desk.crossfader);
  return h.div.class("disco-overlay").children(
    h.div.class("disco-bar").children(
      h.div
        .class("disco-brand")
        .children(h.img.attr("src", wordmark).attr("alt", brandName), h.span("Disco mode")),
      h.button.class("disco-back").on("click", Message.ExitDisco()).children("DJ desk"),
      h.button
        .id("disco-toggle")
        .attr("aria-controls", "disco-dock")
        .attr("aria-expanded", shown ? "true" : "false")
        .attr("aria-keyshortcuts", "H")
        .attr("title", "Toggle controls (H)")
        .on("click", Message.ToggleDiscoControls())
        .children(shown ? "Hide controls" : "Show controls"),
    ),
    h.section
      .id("disco-dock")
      .attr("aria-label", "Disco controls")
      .children(
        discoDeck(h, "A", desk.A),
        h.div
          .class("disco-mix")
          .children(
            h.div
              .class("disco-balance")
              .children(h.span("Crossfader"), h.span(100 - percentB + " / " + percentB)),
            h.div
              .class("dj-cross-row")
              .children(
                h.b.attr("data-side", "A").children("A"),
                crossfader(h, desk.crossfader, 126, "disco-crossfader"),
                h.b.attr("data-side", "B").children("B"),
              ),
          ),
        discoDeck(h, "B", desk.B),
      ),
  );
}
function program(h: View, desk: DjDeskProps) {
  return h.section
    .class("dj-program dj-card")
    .attr("aria-label", "Program output")
    .children(
      h.div
        .class("dj-heading")
        .children(
          h.h2("Program"),
          h.span.class("dj-audience").children("Audience output"),
          h.button
            .id("disco-enter")
            .class("dj-button")
            .attr("aria-label", "Disco mode")
            .attr("title", "Disco mode")
            .on("click", Message.EnterDisco())
            .children(Icon(h, "disco")),
          h.button
            .class("dj-fullscreen")
            .attr("aria-label", "Fullscreen program")
            .attr("title", "Fullscreen program")
            .on("click", Message.Fullscreen())
            .children("⛶"),
        ),
      h.div.id("dj-program-slot").children(),
      desk.disco !== "off" && discoOverlay(h, desk),
    );
}

function transport(
  h: View,
  side: DjSide,
  deck: DjDeckProps,
  clear: boolean,
  cueOutput: boolean,
  platter: Platter,
  desk: Pick<DjDeskProps, "layout" | "unit">,
) {
  const look = platters[platter];
  const loaded = Boolean(deck.track);
  const disabled = loaded ? undefined : "";
  const lit = cueOutput && deck.pfl;
  const other = side === "A" ? "B" : "A";
  return h.section
    .class("dj-transport dj-card")
    .attr("data-side", side)
    .attr("aria-label", "Deck " + side + " transport")
    .children(
      h.div
        .class("dj-heading")
        .children(
          badge(h, side),
          h.h2("Transport"),
          h.span.class("dj-channel-name").children("Deck " + side),
        ),
      h.div.class("dj-deck-tools").children(
        h.div
          .class("dj-jog")
          .attr("inert", disabled)
          .children(
            JogWheel(h, {
              key: "jog-" + side,
              props: {
                label: "Deck " + side + " jog",
                valueText: clock(deck.position, true),
                ring: look.ring,
                surface: look.surface,
                lit: deck.playing,
                ...(look.follows ? { turns: deck.position / secondsPerTurn } : {}),
              },
              onEmit: {
                Turned: ({ turns }) => Message.Scrub({ side, seconds: turns * secondsPerTurn }),
                Held: ({ held }) => Message.Hold({ side, held }),
              },
            }),
          ),
        h.div.class("dj-tempo").children(
          Fader(h, {
            key: "pitch-" + side,
            props: {
              label: "Deck " + side + " tempo",
              valueText: signed(deck.pitch, 2) + "%",
              min: -8,
              max: 8,
              value: deck.pitch,
              rest: 0,
              taper: "Linear",
              orientation: "Vertical",
              length: faderLength(desk, "tempo"),
            },
            onEmit: ({ value }) => Message.Adjust({ side, control: "pitch", value }),
          }),
          h.span("Tempo"),
          h.div
            .class("dj-nudges")
            .attr("inert", disabled)
            .children(
              [-0.02, 0.02].map((bend) =>
                PushButton(h, {
                  key: side + bend,
                  props: {
                    label: "Nudge deck " + side + (bend < 0 ? " slower" : " faster"),
                    legend: bend < 0 ? "−" : "+",
                    ring: "var(--dj-nudge, #79c4e3)",
                    lit: false,
                  },
                  onEmit: {
                    Pressed: () => Message.Nudge({ side, bend }),
                    Released: () => Message.Nudge({ side, bend: 0 }),
                  },
                }),
              ),
            ),
        ),
        h.div.class("dj-cues").children(
          h.div.class("dj-pad-heading").children(
            h.span("Hot cues"),
            h.button
              .class("dj-clear")
              .attr("disabled", disabled)
              .attr("aria-label", "Clear a hot cue on deck " + side)
              .attr("aria-pressed", clear ? "true" : "false")
              .on("click", Message.ArmClear({ side }))
              .children(clear ? "Cancel" : "Clear"),
          ),
          h.div
            .class("dj-pads")
            .attr("inert", disabled)
            .children(
              padColors.map((color, index) => {
                const position = deck.cues[index];
                const set = position != null;
                return h.div
                  .class("dj-pad")
                  .key(String(index))
                  .children(
                    Pad(h, {
                      key: side + index,
                      props: {
                        label: "Deck " + side + " hot cue " + (index + 1),
                        status: set ? clock(position, true) : "empty",
                        color,
                        lit: set,
                      },
                      onEmit: {
                        Struck: () =>
                          clear
                            ? Message.ClearCue({ side, index })
                            : Message.HotCue({ side, index }),
                        Held: () => undefined,
                        Released: () => undefined,
                      },
                    }),
                    h.span.attr("aria-hidden", "true").children(String(index + 1)),
                  );
              }),
            ),
          h.button
            .class("dj-pfl")
            .attr("aria-label", "Headphone cue deck " + side)
            .attr("aria-pressed", lit ? "true" : "false")
            .attr("disabled", cueOutput ? undefined : "")
            .attr(
              "title",
              cueOutput ? "Pre-fader headphone cue" : "Requires a separate headphone output",
            )
            .on("click", Message.Pfl({ side }))
            .children(Icon(h, "headphones"), lit ? "Cue on" : "Cue off"),
        ),
      ),
      h.div.class("dj-transport-actions").children(
        h.button
          .class("dj-button")
          .attr("aria-label", "Cue deck " + side)
          .attr("disabled", disabled)
          .on("click", Message.Cue({ side }))
          .children("Cue"),
        h.button
          .class("dj-button dj-play")
          .attr("aria-label", (deck.playing ? "Pause" : "Play") + " deck " + side)
          .attr("disabled", disabled)
          .attr("data-playing", String(deck.playing))
          .on("click", Message.Play({ side }))
          .children(Icon(h, deck.playing ? "pause" : "play"), deck.playing ? "Pause" : "Play"),
        h.button
          .class("dj-button")
          .attr("aria-label", "Match deck " + side + " BPM to deck " + other)
          .attr("title", "Set this deck’s tempo to deck " + other + " once")
          .on("click", Message.MatchBpm({ side }))
          .children("Match " + other),
        // Two decks abreast on a tall desk leave no room for the longer caption.
        filePicker(h, side, "track", desk.layout === "Tall" ? "Load" : "Load track"),
      ),
    );
}

// The filter row's caption is the choice of what both its knobs add as they turn.
function colourChoice(h: View, colour: DjDeskProps["colour"]) {
  return (
    h.select
      .class("dj-colour")
      .attr("aria-label", "Filter knob effect")
      .attr("title", "What both filter knobs add as they turn: filter only, echo or gate")
      // Shows the colour in force, even after a pick the session did not take.
      .value(colour)
      .on("change", ({ value }) =>
        Message.Colour({ colour: colours.find((name) => name === value) ?? "Filter" }),
      )
      .children(
        colours.map((name) =>
          h.option
            .key(name)
            .attr("value", name)
            .attr("selected", name === colour ? "" : undefined)
            .children(name),
        ),
      )
  );
}

function mixer(h: View, desk: DjDeskProps) {
  const level = (side: DjSide) =>
    h.div
      .class("dj-level")
      .attr("data-side", side)
      .children(
        h.strong(side),
        Fader(h, {
          key: "level-" + side,
          props: {
            label: "Deck " + side + " level",
            valueText: percent(desk[side].level),
            min: 0,
            max: 1,
            rest: 1,
            value: desk[side].level,
            taper: "Linear",
            orientation: "Vertical",
            length: faderLength(desk, "level"),
          },
          onEmit: ({ value }) => Message.Adjust({ side, control: "level", value }),
        }),
        h.span("Level"),
      );
  const dial = (side: DjSide, spec: (typeof dials)[number]) => {
    const value = desk[side][spec.control];
    const sweep = (value < 0 ? "low pass " : "high pass ") + percent(Math.abs(value));
    const formatted =
      spec.control !== "filter"
        ? signed(value) + " dB"
        : value === 0
          ? "Off"
          : desk.colour === "Filter"
            ? sweep[0]!.toUpperCase() + sweep.slice(1)
            : desk.colour + " · " + sweep;
    return h.div
      .class("dj-knob")
      .attr(materialAttribute, spec.control === "filter" ? "Signal" : "Matte")
      .children(
        Knob(h, {
          key: side + spec.control,
          props: {
            label: "Deck " + side + " " + spec.caption.toLowerCase(),
            valueText: formatted,
            min: spec.min,
            max: spec.max,
            rest: 0,
            taper: "Linear",
            value,
          },
          onEmit: ({ value }) => Message.Adjust({ side, control: spec.control, value }),
        }),
      );
  };
  return h.section
    .class("dj-mixer dj-card")
    .attr("aria-label", "Mixer")
    .children(
      h.div
        .class("dj-heading")
        .children(h.h2("Mixer"), h.span.class("dj-channel-name").children("2 channels")),
      h.div.class("dj-mix-strips").children(
        level("A"),
        h.div.class("dj-dials").children(
          dials.map((spec) =>
            h.div
              .class("dj-dial-row")
              .key(spec.control)
              .children(
                dial("A", spec),
                spec.control === "filter" ? colourChoice(h, desk.colour) : h.span(spec.caption),
                dial("B", spec),
              ),
          ),
        ),
        level("B"),
      ),
      h.div
        .class("dj-cross")
        .children(
          h.div
            .class("dj-cross-row")
            .children(
              h.b.attr("data-side", "A").children("A"),
              crossfader(h, desk.crossfader, faderLength(desk, "crossfader")),
              h.b.attr("data-side", "B").children("B"),
            ),
          h.span("Audio + visuals linked"),
        ),
    );
}

function headphoneControls(h: View, desk: DjDeskProps) {
  if (!desk.cueOutput)
    return desk.canCueOutput
      ? h.button
          .class("dj-button")
          .attr("aria-label", "Enable headphone output")
          .on("click", Message.Headphones())
          .children("Enable headphones 3–4")
      : h.span("Headphones unavailable · stereo output");
  const dial = (label: string, value: number, role: "mix" | "level") =>
    h.div.class("dj-cue-setting").children(
      h.div.class("dj-knob").children(
        Knob(h, {
          key: label,
          props: {
            label,
            value,
            valueText:
              role === "mix"
                ? "Cue " + percent(1 - value) + ", master " + percent(value)
                : percent(value),
            min: 0,
            max: 1,
            rest: role === "mix" ? 0 : 1,
            taper: "Linear",
          },
          onEmit: ({ value }) =>
            role === "mix" ? Message.CueMix({ value }) : Message.CueLevel({ value }),
        }),
      ),
      h.span(label),
    );
  return h.div
    .class("dj-headphone-settings")
    .children(
      dial("Cue / master", desk.cueMix, "mix"),
      dial("Headphone level", desk.cueLevel, "level"),
      h.button
        .class("dj-button")
        .attr("aria-label", "Disable headphone output")
        .on("click", Message.Headphones())
        .children("Headphones 3–4 · On"),
    );
}

export const DjControls = Html.component({
  name: "DjControls",
  props: Desk,
  // `kept` is false once storage has refused a choice: it then lasts this visit only.
  model: Schema.Struct({ clear: Schema.NullOr(Side), platter: Platter, kept: Schema.Boolean }),
  message: Message,
  events: Events,
}).make({
  init: ($) =>
    $.set({ clear: null, platter: "Classic", kept: true }).run(
      RecallChoice.make({ key: platterKey }).pipe(
        Command.map((value) =>
          Message.PlatterRecalled({ platter: oneOf(Platter.literals, value, "Classic") }),
        ),
      ),
    ),
  update: ($, action) => {
    if (action._tag === "ArmClear")
      return $.set({ ...$.model, clear: $.model.clear === action.side ? null : action.side });
    if (action._tag === "ChoosePlatter")
      return $.set({ ...$.model, platter: action.platter }).run(
        KeepChoice.make({ key: platterKey, value: action.platter }).pipe(
          Command.map((kept) => Message.PlatterKept({ kept })),
        ),
      );
    if (action._tag === "PlatterKept") return $.set({ ...$.model, kept: action.kept });
    if (action._tag === "PlatterRecalled") return $.set({ ...$.model, platter: action.platter });
    if (action._tag === "ClearCue") return $.set({ ...$.model, clear: null }).emit(action);
    return $.emit(action);
  },
  view: (h, { clear: clearSide, platter, kept }) =>
    h.div
      .class("dj-desk")
      .attr("data-platter", platter)
      .attr("data-layout", h.props.layout)
      .children(
        h.div
          .class("dj-monitors")
          .children(summary(h, "A", h.props.A), program(h, h.props), summary(h, "B", h.props.B)),
        h.div
          .class("dj-console")
          .children(
            transport(h, "A", h.props.A, clearSide === "A", h.props.cueOutput, platter, h.props),
            mixer(h, h.props),
            transport(h, "B", h.props.B, clearSide === "B", h.props.cueOutput, platter, h.props),
          ),
        h.div.class("dj-routing").children(
          h.div.class("dj-master").children(
            h.span("Master out 1–2"),
            h.div.class("dj-master-meters").children(
              Meter(h, {
                label: "Master left",
                level: h.props.masterLeft ?? 0,
                segments: 14,
                orientation: "Horizontal",
              }),
              Meter(h, {
                label: "Master right",
                level: h.props.masterRight ?? 0,
                segments: 14,
                orientation: "Horizontal",
              }),
            ),
          ),
          h.label.class("dj-platter-choice").children(
            "Platters",
            kept ? null : h.span.class("dj-platter-unkept").children("This visit only"),
            h.select
              .attr("aria-label", "Platter style")
              .on("change", ({ value }) =>
                Message.ChoosePlatter({
                  platter: Platter.literals.find((name) => name === value) ?? "Classic",
                }),
              )
              .children(
                Platter.literals.map((name) =>
                  h.option
                    .key(name)
                    .attr("value", name)
                    .attr("selected", name === platter ? "" : undefined)
                    .children(name),
                ),
              ),
          ),
          headphoneControls(h, h.props),
        ),
      ),
});
