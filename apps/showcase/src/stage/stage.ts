import { UiSchema } from "effect/ui";
import { BrowserHost, Html, HtmlSubscription } from "effect/ui/html";
import { Style, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Array as Arr, Boolean as Bool, Match, Option, Schema } from "effect";
import {
  Fader,
  gridBeats,
  Jack,
  JogWheel,
  KillSwitch,
  Knob,
  holdOver,
  holdPeak,
  Lcd,
  materialAttribute,
  levelFigures,
  Meter,
  MeterScale,
  meterText,
  notOver,
  Pad,
  PushButton,
  scaleMarks,
  Selector,
  Entry,
  Slot,
  SlotStatus,
  StepRow,
  ProgramMemory,
  ProgramSkip,
  Toggle,
  TrackList,
  Waveform,
} from "@opsydyn/effect-knobs";

import { format, stories, type Story } from "../stories";
import { kept, replaced, sign } from "./decide";
import { KeyBank } from "./keys";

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
const jackStates = ["Empty", "Waiting", "Connected"] as const;
// How long the made-up permission prompt takes to be answered.
const grantMs = 900;
// The slot story's made-up loads: what each slot takes, and how long it reads for.
const slotMedia = ["Disc", "Cartridge"] as const;
type SlotMedium = (typeof slotMedia)[number];
const slotStates = ["Empty", "Reading", "Loaded", "Failed"] as const;
const readMs = { Disc: 1600, Cartridge: 500 } as const;
const takes = { Disc: /\.(mp3|wav|flac|ogg|m4a|aiff?)$/i, Cartridge: /\.milk$/i } as const;
const refusals = { Disc: "Not an audio file", Cartridge: "Not a .milk preset" } as const;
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
// The jog story's tonearm, as its pickers set it.
const armShapeNames = ["None", "S", "Straight"] as const;
const armFinishNames = ["Silver", "Black", "Gold"] as const;
const armPlaces = ["Parked", "On record"] as const;
const lampStates = ["Off", "On"] as const;
const ArmSettings = Schema.Struct({
  shape: Schema.Literals(armShapeNames),
  finish: Schema.Literals(armFinishNames),
  place: Schema.Literals(armPlaces),
  lamp: Schema.Literals(lampStates),
});
type ArmSettings = (typeof ArmSettings)["Type"];
// The jog story's record lasts this many turns, so a hand on the wheel carries the arm across it.
const recordTurns = 12;
// How loud each part of the made-up track is: a quiet start, a drop-out, and the rest.
const sectionAt = (through: number) =>
  Match.value(through).pipe(
    Match.when(
      (at) => at < 0.2,
      () => 0.35,
    ),
    Match.when(
      (at) => at > 0.55 && at < 0.66,
      () => 0.15,
    ),
    Match.orElse(() => 0.8),
  );
// The kick lands every eighth column and a lighter hit between; the rest wavers.
const beatAt = (column: number) =>
  Match.value({ bar: column % 8, half: column % 4 }).pipe(
    Match.when({ bar: 0 }, () => 1),
    Match.when({ half: 0 }, () => 0.7),
    Match.orElse(() => 0.45 + 0.25 * Math.sin(column * 1.7)),
  );
// A made-up track to draw: a beat that builds, drops out and comes back.
const trackSeconds = 40;
const demoWave = (() => {
  const columns = 240;
  const high = Array.from({ length: columns }, (_, column) => {
    return Math.min(1, sectionAt(column / columns) * beatAt(column));
  });
  return { high, low: high.map((value) => -value * 0.92) };
})();
// Its beat grid: 96 beats a minute from a little after the start, counted in phrases of
// eight bars so that two of them open within the track.
const demoGrid = { beats: gridBeats([{ from: 0, bpm: 96, beat: 0.3 }], trackSeconds), phrase: 8 };
// Five places kept in the track, as five hot-cue pads would hold them: three of them
// within a second of each other, closer on the bar than their tabs are wide.
const demoMarks = [
  { at: 0.12, color: "#ff6265" },
  { at: 0.46, color: "#f4cc56" },
  { at: 0.468, color: "#8ac887" },
  { at: 0.476, color: "#50c9bb" },
  { at: 0.81, color: "#7fa9e4" },
];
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
// Room for the props panel beside the control, once the page is wide enough. The page's
// own list of links takes 220px from 760px up, so the control needs more than that.
const split = Style.make({}).pipe(
  Style.when(When.minWidth("980px"), { gridTemplateColumns: "minmax(0, 1fr) 300px" }),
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
// A native slider, given the height a finger needs.
const slide = Style.make({ width: "100%", minHeight: "28px", margin: "0" });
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
const fieldTokens = (field: string): ReadonlyArray<Token> => {
  const [key = "", value = ""] = field.split(": ");
  const tint = Match.value(value).pipe(
    Match.whenOr("true", "false", () => "boolean" as const),
    Match.orElse(() => "number" as const),
  );
  return [
    ["key", key],
    ["mark", ": "],
    [tint, value],
  ];
};
const comma: ReadonlyArray<Token> = [["mark", ", "]];
const bodyTokens = (body: string): ReadonlyArray<Token> => [
  ["mark", " { "],
  ...Arr.intersperse(body.split(", ").map(fieldTokens), comma).flat(),
  ["mark", " }"],
];
const tokens = (event: string): ReadonlyArray<Token> => {
  const [, source, tag = "", body] = /^(?:(.+?): )?(\w+)(?: \{ (.*) \})?$/.exec(event) ?? [];
  const from = Option.match(Option.fromUndefinedOr(source), {
    onNone: (): ReadonlyArray<Token> => [],
    onSome: (name): ReadonlyArray<Token> => [
      ["source", name],
      ["mark", " \u203a "],
    ],
  });
  const fields = Option.match(Option.fromUndefinedOr(body), {
    onNone: (): ReadonlyArray<Token> => [],
    onSome: bodyTokens,
  });
  return [...from, ["tag", tag], ...fields];
};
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
  // Four wheels abreast where there is room, each with its name beneath.
  Jog: Style.make({
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
    gap: "28px 24px",
    width: "min(760px, 100%)",
  }),
  JogLook: Style.make({
    display: "grid",
    justifyItems: "center",
    gap: "12px",
    margin: "0",
    fontSize: "12px",
    color: dim,
  }),
  // Room above for the cover to swing up into.
  Kill: Style.make({ width: "120px", marginTop: "70px" }),
  Jack: Style.make({ width: "96px" }),
  Slots: Style.make({ display: "grid", gap: "26px", justifyItems: "center" }),
  Disc: Style.make({ width: "250px", height: "48px" }),
  Cartridge: Style.make({ width: "210px", height: "30px" }),
  Library: Style.make({ display: "grid", gap: "14px", width: "min(320px, 100%)" }),
  Lcd: Style.make({ display: "grid", justifyItems: "center", gap: "26px" }),
  Steps: Style.make({ width: "min(560px, 100%)" }),
  Program: Style.make({ display: "grid", gap: "18px", width: "min(420px, 100%)" }),
  ProgramSkip: Style.make({ width: "84px", justifySelf: "center" }),
  Selector: Style.make({ width: "200px" }),
  Toggles: Style.make({ display: "flex", alignItems: "center", gap: "40px" }),
  ToggleWide: Style.make({ width: "96px" }),
  ToggleTall: Style.make({ height: "64px" }),
  ButtonStage: Style.make({ display: "grid", gap: "28px", justifyItems: "center" }),
  Buttons: Style.make({ display: "flex", gap: "36px" }),
  Button: Style.make({ width: "104px" }),
  Keys: Style.make({ display: "flex", gap: "20px" }),
  Key: Style.make({ width: "92px", height: "36px" }),
  Wave: Style.make({ width: "min(520px, 100%)" }),
  Meters: Style.make({ display: "flex", alignItems: "stretch", gap: "18px", height: "180px" }),
  MeterBars: Style.make({ display: "flex", gap: "4px", fontSize: "13px" }),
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
  ProgramChosen: { index: Schema.Number },
  PickedTransport: { transport: Schema.Literals(transports) },
  Ticked: { delta: Schema.Number },
  Chose: {
    field: Schema.Literals(["choice", "variation", "range"]),
    value: Schema.String,
    index: Schema.Number,
  },
  PickedRing: { ring: Schema.Literals(ringNames) },
  ArmSet: { arm: ArmSettings },
  Pushed: { name: Schema.String, down: Schema.Boolean },
  Sought: { position: Schema.Number },
  Killed: { killed: Schema.Boolean },
  Plugged: { plugged: Schema.Boolean },
  Inserted: { media: Schema.Literals(slotMedia), name: Schema.String },
  Searched: { query: Schema.String },
  Picked: { id: Schema.String },
  PickedMaterial: { material: Schema.Literals(materials) },
  PickedTaper: { taper: Schema.Literals(tapers) },
  Resized: { length: Schema.String },
});

const storyOf = (slug: string) =>
  Option.getOrThrowWith(
    Option.fromUndefinedOr(stories.find((candidate) => candidate.slug === slug)),
    () => new Error(`Unknown story ${slug}`),
  );

const SlotState = Schema.Struct({
  state: Schema.Literals(slotStates),
  name: Schema.String,
  clock: Schema.Number,
  // What a slot that refused a file still holds from before, or "" for nothing.
  held: Schema.String,
});
type SlotState = (typeof SlotState)["Type"];
const emptySlot: SlotState = { state: "Empty", name: "", clock: 0, held: "" };

const Model = Schema.Struct({
  value: Schema.Number,
  material: Schema.Literals(materials),
  taper: Schema.Literals(tapers),
  length: Schema.Number,
  held: Schema.Boolean,
  armed: Schema.Boolean,
  killMode: Schema.Literals(killModes),
  // The jack story's made-up connection: asked for, then granted a moment later.
  jack: Schema.Literals(jackStates),
  // The slot story's disc slot and cartridge port.
  disc: SlotState,
  cartridge: SlotState,
  // The library story: what is typed in its search, and the track last asked for.
  search: Schema.String,
  picked: Schema.String,
  ink: Schema.Literals(inkNames),
  // The step sequencer: its pattern, where playback is, and time toward the next step.
  pattern: Schema.Array(Schema.Boolean),
  playhead: Schema.Number,
  running: Schema.Boolean,
  // Whether the button story's Sync key is latched on.
  synced: Schema.Boolean,
  clock: Schema.Number,
  // The selector's and the two toggles' chosen options.
  choice: Schema.String,
  program: Schema.Number,
  variation: Schema.String,
  range: Schema.String,
  ring: Schema.Literals(ringNames),
  arm: ArmSettings,
  // How far through the made-up track playback is, from 0 to 1.
  progress: Schema.Number,
  // The meter's held peak, as an amplitude and its age.
  peak: Schema.Struct({ level: Schema.Number, age: Schema.Number }),
  // The meter's over lamp: whether it is lit, and how long since the level was last over.
  over: Schema.Struct({ lit: Schema.Boolean, age: Schema.Number }),
  // Which pads hold a cue.
  pads: Schema.Array(Schema.Boolean),
  // The most recent events, newest first, and how many there have been in all.
  events: Schema.Array(Schema.String),
  count: Schema.Number,
});
type Model = (typeof Model)["Type"];
type Message = (typeof Message)["Type"];
type H = Html.H<Message>;

// Cue only shows while it is held; any other button leaves that alone.
const pushedHeld = (name: string, down: boolean, held: boolean) =>
  Match.value(name).pipe(
    Match.when("Cue", () => down),
    Match.orElse(() => held),
  );
// Asking for the plug starts the wait; asking for it back empties the socket at once.
const pluggedState = (plugged: boolean) =>
  Bool.match(plugged, { onTrue: () => "Waiting" as const, onFalse: () => "Empty" as const });
const pushWord = (down: boolean) =>
  Bool.match(down, { onTrue: () => "Pressed", onFalse: () => "Released" });

// The sequencer steps on once its clock has run a step's length.
const stepped = (model: Model, frame: number) => {
  const clock = model.clock + frame;
  return Bool.match(clock < stepMs, {
    onTrue: () => ({ clock, playhead: model.playhead }),
    onFalse: () => ({
      clock: clock - stepMs,
      playhead: (model.playhead + 1) % model.pattern.length,
    }),
  });
};
// The made-up track plays on, and the meter story holds a peak over it, after its fader.
const played = (model: Model, frame: number) => {
  const progress = (model.progress + frame / 1000 / trackSeconds) % 1;
  const level = demoLevel(progress) * model.value;
  return {
    progress,
    peak: holdPeak(model.peak, level, frame),
    over: holdOver(model.over, level, frame),
  };
};
// A jack that is waiting is let in once the wait is over.
const granted = (model: Model, frame: number) =>
  Match.value({ state: model.jack, due: model.clock + frame >= grantMs }).pipe(
    Match.when({ state: "Waiting", due: true }, () => ({ jack: "Connected" as const, clock: 0 })),
    Match.when({ state: "Waiting" }, () => ({ jack: model.jack, clock: model.clock + frame })),
    Match.orElse(() => ({ jack: model.jack, clock: 0 })),
  );
// What a slot holds: what it loaded, or what it kept from before a file it refused.
const keeps = (slot: SlotState) =>
  Match.value(slot.state).pipe(
    Match.when("Loaded", () => slot.name),
    Match.when("Failed", () => slot.held),
    Match.orElse(() => ""),
  );
// A file the slot takes is read for a moment; one it does not is refused at once, and
// what the slot held stays in it.
const inserted = (media: SlotMedium, name: string, slot: SlotState): SlotState =>
  Bool.match(takes[media].test(name), {
    onTrue: () => ({ state: "Reading", name, clock: 0, held: "" }),
    onFalse: () => ({ state: "Failed", name, clock: 0, held: keeps(slot) }),
  });
const read = (slot: SlotState, media: SlotMedium, frame: number): SlotState =>
  Match.value({ state: slot.state, due: slot.clock + frame >= readMs[media] }).pipe(
    Match.when({ state: "Reading", due: true }, () => ({ ...slot, state: "Loaded" as const })),
    Match.when({ state: "Reading" }, () => ({ ...slot, clock: slot.clock + frame })),
    Match.orElse(() => slot),
  );
const ticked = (model: Model, story: Story, frame: number): Partial<Model> =>
  Match.value(story.control).pipe(
    Match.when("Slot", () => ({
      disc: read(model.disc, "Disc", frame),
      cartridge: read(model.cartridge, "Cartridge", frame),
    })),
    Match.when("Steps", () => stepped(model, frame)),
    Match.when("Jack", () => ({ ...played(model, frame), ...granted(model, frame) })),
    Match.orElse(() => played(model, frame)),
  );

// A length typed or dragged to, kept within what the stage has room for.
const resized = (current: number, next: number) =>
  Bool.match(Number.isFinite(next), {
    onTrue: () => Math.min(lengths.max, Math.max(lengths.min, next)),
    onFalse: () => current,
  });

const clockText = (value: number) =>
  `${Math.floor(value / 60)}:${Math.floor(value % 60)
    .toString()
    .padStart(2, "0")}`;
const trackText = (model: Model) =>
  `${clockText(model.progress * trackSeconds)} of ${clockText(trackSeconds)}`;
const transportText = (model: Model) =>
  Match.value(model).pipe(
    Match.when({ held: true }, () => "Cueing"),
    Match.when({ running: true }, () => "Playing"),
    Match.orElse(() => "Paused"),
  );
const buttonText = (model: Model) =>
  transportText(model) +
  Bool.match(model.synced, { onTrue: () => " · sync on", onFalse: () => "" });
const killText = (model: Model) =>
  Match.value(model).pipe(
    Match.when({ held: true }, () => "Killing"),
    Match.when({ armed: true }, () => "Armed"),
    Match.orElse(() => "Guard closed"),
  );
const jackText = (model: Model) =>
  Match.value(model.jack).pipe(
    Match.when("Empty", () => "Nothing connected"),
    Match.when("Waiting", () => "Asking to listen"),
    Match.when("Connected", () => "Listening to Demo interface"),
    Match.exhaustive,
  );
const slotWord = (slot: SlotState) =>
  Match.value(slot.state).pipe(
    Match.when("Empty", () => "empty"),
    Match.when("Reading", () => `reading ${slot.name}`),
    Match.when("Loaded", () => `holds ${slot.name}`),
    Match.when("Failed", () => `refused ${slot.name}`),
    Match.exhaustive,
  );
const slotText = (model: Model) =>
  `Disc slot ${slotWord(model.disc)} · port ${slotWord(model.cartridge)}`;
const heldText = (model: Model) =>
  Bool.match(model.held, { onTrue: () => " · held", onFalse: () => "" });
// What the stage says under its control, in the story's own terms.
const valueTextOf = (story: Story, model: Model) =>
  Match.value(story.control).pipe(
    Match.when("Meter", () => `Level ${meterText(demoLevel(model.progress) * model.value)}`),
    Match.when("Selector", () => `Instrument ${model.choice}`),
    Match.when("Toggle", () => `Variation ${model.variation} · range ${model.range}`),
    Match.when("Button", () => buttonText(model)),
    Match.when("Waveform", () => trackText(model)),
    Match.when("Steps", () => `Step ${model.playhead + 1} of ${model.pattern.length}`),
    Match.when("Program", () => `Program ${model.program}, ${programNames[model.program]}`),
    Match.when("Kill", () => killText(model)),
    Match.when("Jack", () => jackText(model)),
    Match.when("Slot", () => slotText(model)),
    Match.when("Library", () => libraryText(model)),
    Match.when("Jog", () => format(story.unit, model.value) + heldText(model)),
    Match.orElse(() => format(story.unit, model.value)),
  );

// Everything a stage's control is drawn from.
interface Scene {
  readonly story: Story;
  readonly model: Model;
  readonly valueText: string;
  /** On the control's own page, beside its props; not on the overview's grid. */
  readonly panel: boolean;
}
const rangeOf = ({ story, model, valueText }: Scene) => ({
  label: story.label,
  valueText,
  value: model.value,
  min: story.min,
  max: story.max,
  rest: story.rest,
  taper: model.taper,
  feedback: true,
});
const onEmit = ({ value }: { readonly value: number }) => Message.Changed({ value });
const chose =
  (field: "choice" | "variation" | "range") =>
  ({ value, index }: { readonly value: string; readonly index: number }) =>
    Message.Chose({ field, value, index });

const thousands = (value: number) =>
  Bool.match(value < 1000, {
    onTrue: () => String(Math.round(value)),
    onFalse: () => Math.round(value / 1000) + "k",
  });
// A mark's number, in the story's own units and as short as it can be.
const brief = (story: Story, value: number) =>
  Match.value(story.unit).pipe(
    Match.when("hertz", () => thousands(value)),
    Match.orElse(() => sign(value) + Math.round(value)),
  );
const markCount = (story: Story) =>
  Match.value(story.unit).pipe(
    Match.when("hertz", () => 7),
    Match.orElse(() => 9),
  );
// Marks round the dial, numbered at every other one.
const dialScale = ({ story, model }: Scene) =>
  scaleMarks({ min: story.min, max: story.max, taper: model.taper }, markCount(story)).map(
    (mark, index) =>
      Match.value(index % 2).pipe(
        Match.when(0, () => ({ ...mark, label: brief(story, mark.value) })),
        Match.orElse(() => mark),
      ),
  );

// The right channel runs a touch quieter, so the two can be told apart.
const sideGain = (side: "Left" | "Right") =>
  Match.value(side).pipe(
    Match.when("Left", () => 1),
    Match.when("Right", () => 0.8),
    Match.exhaustive,
  );
const meterStage = (h: H, scene: Scene) => {
  const heard = demoLevel(scene.model.progress) * scene.model.value;
  const meterBar = (side: "Left" | "Right") =>
    h.div
      .key(side)
      .pipe(css(sizes.MeterBar))
      .children(
        Meter(h, {
          label: side,
          level: heard * sideGain(side),
          peak: scene.model.peak.level * sideGain(side),
          // The left side is the louder: only it is ever over.
          over: scene.model.over.lit && sideGain(side) === 1,
          segments: 16,
          orientation: "Vertical",
        }),
      );
  return h.div.pipe(css(sizes.Meters)).children(
    h.div.pipe(css(sizes.MeterBars)).children(
      meterBar("Left"),
      // Its scale, printed once between the two sides.
      MeterScale(h, { orientation: "Vertical" }).key("scale"),
      meterBar("Right"),
    ),
    h.div.pipe(css(sizes.MeterFader)).children(
      Fader(h, {
        props: {
          ...rangeOf(scene),
          orientation: "Vertical",
          length: 180,
          // Its level in decibels below full, printed on the side away from the meters.
          figures: levelFigures([0, 6, 12, 20]),
          figureSide: "After",
        },
        onEmit,
      }),
    ),
  );
};

const selectorStage = (h: H, { story, model }: Scene) =>
  h.div.pipe(css(sizes.Selector)).children(
    Selector(h, {
      props: { label: story.label, options: voices, value: model.choice, feedback: true },
      onEmit: chose("choice"),
    }),
  );

const toggleStage = (h: H, { model }: Scene) =>
  h.div.pipe(css(sizes.Toggles)).children(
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
  );

// Cue lights while held; Play is lit while running and breathes while paused.
const pushProps = (name: "Cue" | "Play", model: Model) =>
  Match.value(name).pipe(
    Match.when("Cue", () => ({
      label: "Cue",
      legend: "CUE",
      icon: "cue" as const,
      ring: rings[model.ring],
      lit: model.held,
      pulse: false,
    })),
    Match.when("Play", () => ({
      label: "Play or pause",
      legend: "PLAY",
      icon: "play" as const,
      ring: rings.Green,
      lit: model.running,
      pulse: !model.running,
    })),
    Match.exhaustive,
  );
// Two function keys: Sync latches, its lamp lit while it is on; Eject is out of use.
const keyProps = (name: "Sync" | "Eject", model: Model) =>
  Match.value(name).pipe(
    Match.when("Sync", () => ({
      label: "Sync",
      legend: "SYNC",
      shape: "Key" as const,
      ring: rings.Blue,
      lit: model.synced,
      on: model.synced,
    })),
    Match.when("Eject", () => ({
      label: "Eject",
      legend: "EJECT",
      icon: "eject" as const,
      shape: "Key" as const,
      ring: rings.Red,
      lit: false,
      disabled: true,
      hint: "Nothing is loaded",
    })),
    Match.exhaustive,
  );
const buttonStage = (h: H, { model }: Scene) =>
  h.div.pipe(css(sizes.ButtonStage)).children(
    h.div.pipe(css(sizes.Buttons)).children(
      ...(["Cue", "Play"] as const).map((name) =>
        h.div
          .key(name)
          .pipe(css(sizes.Button))
          .children(
            PushButton(h, {
              key: name,
              props: pushProps(name, model),
              onEmit: (event) => Message.Pushed({ name, down: event._tag === "Pressed" }),
            }),
          ),
      ),
    ),
    h.div.pipe(css(sizes.Keys)).children(
      ...(["Sync", "Eject"] as const).map((name) =>
        h.div
          .key(name)
          .pipe(css(sizes.Key))
          .children(
            PushButton(h, {
              key: name,
              props: keyProps(name, model),
              onEmit: (event) => Message.Pushed({ name, down: event._tag === "Pressed" }),
            }),
          ),
      ),
    ),
  );

const waveformStage = (h: H, { story, model }: Scene) =>
  h.div.pipe(css(sizes.Wave)).children(
    Waveform(h, {
      props: {
        label: story.label,
        valueText: trackText(model),
        low: demoWave.low,
        high: demoWave.high,
        progress: model.progress,
        grid: demoGrid,
        marks: demoMarks,
      },
      onEmit: ({ position }) => Message.Sought({ position }),
    }),
  );

// Ten programs, named as the playground's built-in presets are.
const programNames = [
  "Afterglow",
  "Mleko",
  "First Light",
  "Green Orb",
  "Deep Blue",
  "Magenta Coil",
  "Silk Lines",
  "Smoke",
  "Spokes",
  "Bubbles",
];
// The memory's ten keys, and under them the pair that steps through the same ten where
// a panel has no room for a key to each.
const programStage = (h: H, { story, model }: Scene) =>
  h.div.pipe(css(sizes.Program)).children(
    ProgramMemory(h, {
      props: { label: story.label, names: programNames, selected: model.program, columns: 10 },
      onEmit: ({ index }) => Message.ProgramChosen({ index }),
    }),
    h.div.pipe(css(sizes.ProgramSkip)).children(
      ProgramSkip(h, {
        props: {
          label: `${story.label}, by skipping`,
          names: programNames,
          selected: model.program,
          // As on a panel too narrow to name the program: its number, over the keys.
          figure: true,
        },
        onEmit: ({ index }) => Message.ProgramChosen({ index }),
      }),
    ),
  );
const stepsStage = (h: H, { story, model }: Scene) =>
  h.div.pipe(css(sizes.Steps)).children(
    StepRow(h, {
      props: { label: story.label, steps: model.pattern, playing: model.playhead },
      onEmit: ({ index, on }) => Message.StepToggled({ index, on }),
    }),
  );

// A deck locked to tempo says so; one that has been moved runs free.
const deckText = (pitch: number) =>
  Match.value(pitch).pipe(
    Match.when(0, () => "LOC"),
    Match.orElse(() => "FrEE"),
  );
const lcdStage = (h: H, scene: Scene) => {
  const { story, model } = scene;
  return h.div.pipe(css(sizes.Lcd)).children(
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
          value: sign(model.value) + model.value.toFixed(1),
          digits: 3,
          unit: "%",
        },
        { caption: "Time", value: "1:23.4" },
        { caption: "Deck", value: deckText(model.value) },
      ],
    }),
    h.div.pipe(css(sizes.LcdKnob)).children(Knob(h, { props: rangeOf(scene), onEmit })),
  );
};

const killStage = (h: H, { story, model }: Scene) =>
  h.div.pipe(css(sizes.Kill)).children(
    KillSwitch(h, {
      props: {
        label: story.label,
        latching: model.killMode === "Latching",
        killed: model.held,
      },
      onEmit: {
        Armed: ({ armed }) => Message.Armed({ armed }),
        Killed: ({ killed }) => Message.Killed({ killed }),
      },
    }),
  );

const jackStage = (h: H, { story, model }: Scene) =>
  h.div.pipe(css(sizes.Jack)).children(
    Jack(h, {
      props: {
        label: story.label,
        connected: model.jack === "Connected",
        pending: model.jack === "Waiting",
        device: "Demo interface",
        // The made-up track stands in for whatever is on the other end of the cable.
        signal: demoLevel(model.progress),
        feedback: true,
      },
      onEmit: ({ plugged }) => Message.Plugged({ plugged }),
    }),
  );

// The disc reads in two steps; the cartridge in one.
const stepAt = (media: SlotMedium, clock: number) =>
  Match.value({ media, late: clock >= 900 }).pipe(
    Match.when({ media: "Cartridge" }, () => "reading"),
    Match.when({ late: true }, () => "analysing"),
    Match.orElse(() => "decoding"),
  );
const refused = (slot: SlotState, media: SlotMedium) =>
  Bool.match(slot.held === "", {
    onTrue: () => SlotStatus.Failed({ reason: refusals[media] }),
    onFalse: () => SlotStatus.Failed({ reason: refusals[media], held: slot.held }),
  });
const statusOf = (slot: SlotState, media: SlotMedium) =>
  Match.value(slot.state).pipe(
    Match.when("Empty", () => SlotStatus.Empty()),
    Match.when("Reading", () =>
      SlotStatus.Reading({ step: stepAt(media, slot.clock), name: slot.name }),
    ),
    Match.when("Loaded", () => SlotStatus.Loaded({ name: slot.name })),
    Match.when("Failed", () => refused(slot, media)),
    Match.exhaustive,
  );
const slotProps = (media: SlotMedium, model: Model) =>
  Match.value(media).pipe(
    Match.when("Disc", () => ({
      label: "Load track",
      legend: "LOAD TRACK",
      media,
      accept: ["audio/*"],
      status: statusOf(model.disc, media),
      accent: rings.Blue,
    })),
    Match.when("Cartridge", () => ({
      label: "Load preset",
      legend: "LOAD PRESET",
      media,
      accept: [".milk"],
      status: statusOf(model.cartridge, media),
      accent: rings.Orange,
    })),
    Match.exhaustive,
  );
const slotStage = (h: H, { model }: Scene) =>
  h.div.pipe(css(sizes.Slots)).children(
    ...slotMedia.map((media) =>
      h.div
        .key(media)
        .pipe(css(sizes[media]))
        .children(
          Slot(h, {
            key: media,
            props: slotProps(media, model),
            onEmit: ({ files }) => Message.Inserted({ media, name: files[0]?.name ?? "" }),
          }),
        ),
    ),
  );

// A small library of made-up tracks for the library story to search.
const library = [
  { id: "t1", title: "Night Signal", detail: "Kites · Low Orbit" },
  { id: "t2", title: "Slipstream", detail: "Kites · Low Orbit" },
  { id: "t3", title: "Paper Moons", detail: "Halden · Small Hours" },
  { id: "t4", title: "Afterglow", detail: "Halden · Small Hours" },
  { id: "t5", title: "Signal Fires", detail: "Marrow Bay · Coastline" },
  { id: "t6", title: "Undertow", detail: "Marrow Bay · Coastline" },
];
// The tracks whose title or detail has what is typed in it, ignoring case.
const found = (query: string) =>
  library.filter((track) =>
    `${track.title} ${track.detail}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
const titleOf = (id: string) => library.find((track) => track.id === id)?.title ?? "nothing";
const libraryText = (model: Model) =>
  `${found(model.search).length} of ${library.length} tracks · asked for ${titleOf(model.picked)}`;
const libraryStage = (h: H, { model }: Scene) =>
  h.div.pipe(css(sizes.Library)).children(
    Entry(h, {
      key: "search",
      props: {
        label: "Search the library",
        legend: "SEARCH",
        value: model.search,
        kind: "Search",
        placeholder: "Title, artist or album",
      },
      onEmit: ({ value }) => Message.Searched({ query: value }),
    }),
    TrackList(h, {
      key: "results",
      props: {
        label: "Search results",
        rows: found(model.search),
        empty: "No matches",
        current: model.picked,
      },
      onEmit: ({ id }) => Message.Picked({ id }),
    }),
  );

const cueText = (set: boolean) => Bool.match(set, { onTrue: () => "set", onFalse: () => "empty" });
const padsStage = (h: H, { model }: Scene) =>
  h.div.pipe(css(sizes.Pads)).children(
    padColors.map((color, index) =>
      Pad(h, {
        key: String(index),
        props: {
          label: `Cue ${index + 1}`,
          status: cueText(model.pads[index] === true),
          color,
          lit: model.pads[index] === true,
        },
        onEmit: {
          Struck: ({ velocity }) => Message.PadStruck({ index, velocity }),
          Held: () => Message.PadHeld({ index }),
          Released: () => Message.PadReleased({ index }),
        },
      }),
    ),
  );

// The wheel's looks. All four turn as one, so the rim's light and the turntable's platter
// can be seen following the same position the classic wheel reports.
const jogLooks = [
  { name: "Segment", ring: "Segment", surface: "Machined", follows: false },
  { name: "Needle", ring: "Needle", surface: "Machined", follows: true },
  { name: "Halo", ring: "Halo", surface: "Machined", follows: true },
  { name: "Turntable", ring: "Halo", surface: "Turntable", follows: true },
] as const;
const readingOf = (surface: "Machined" | "Turntable", valueText: string) =>
  Match.value(surface).pipe(
    Match.when("Turntable", () => valueText.replace(/ .*$/, "")),
    Match.orElse(() => valueText),
  );
// The tonearm as set, its stylus as far across the record as the wheel has been turned.
const placed = (settings: ArmSettings, turns: number) =>
  Bool.match(settings.place === "On record", {
    onTrue: () => ({ progress: turns / recordTurns }),
    onFalse: () => ({}),
  });
const armOf = (settings: ArmSettings, turns: number) =>
  Match.value(settings.shape).pipe(
    Match.when("None", () => ({})),
    Match.orElse((shape) => ({
      arm: {
        shape,
        finish: settings.finish,
        lamp: settings.lamp === "On",
        ...placed(settings, turns),
      },
    })),
  );
// The classic wheel is its hand's alone. The others are told where the track is.
const followed = (follows: boolean, turns: number) =>
  Bool.match(follows, { onTrue: () => ({ turns }), onFalse: () => ({}) });
// The overview's grid has room for one wheel; the control's own page shows all four.
const looksOn = (panel: boolean) =>
  Bool.match(panel, { onTrue: () => jogLooks, onFalse: () => jogLooks.slice(0, 1) });
const jogStage = (h: H, { story, model, valueText, panel }: Scene) =>
  h.div.pipe(css(sizes.Jog)).children(
    looksOn(panel).map((look) =>
      h.figure
        .key(look.name)
        .pipe(css(sizes.JogLook))
        .children(
          JogWheel(h, {
            key: look.name,
            props: {
              label: `${story.label}, ${look.name.toLowerCase()}`,
              // The turntable shows its reading under glass, where only the number fits.
              valueText: readingOf(look.surface, valueText),
              ring: look.ring,
              surface: look.surface,
              // A halo is alight while a hand is on any of the wheels.
              lit: model.held,
              ...followed(look.follows, model.value),
              ...armOf(model.arm, model.value),
            },
            onEmit: {
              Turned: ({ turns }) => Message.Turned({ turns }),
              Held: ({ held }) => Message.Held({ held }),
            },
          }),
          h.figcaption(look.name),
        ),
    ),
  );

const knobStage = (h: H, scene: Scene) =>
  h.div
    .pipe(css(sizes.Knob))
    .children(Knob(h, { props: { ...rangeOf(scene), scale: dialScale(scene) }, onEmit }));

const faderStage = (h: H, scene: Scene) =>
  h.div.pipe(css(sizes[scene.story.orientation])).children(
    Fader(h, {
      props: {
        ...rangeOf(scene),
        orientation: scene.story.orientation,
        length: scene.model.length,
      },
      onEmit,
    }),
  );

// The control a story is about, drawn with the stage's state.
const controlOf = (h: H, scene: Scene) =>
  Match.value(scene.story.control).pipe(
    Match.when("Meter", () => meterStage(h, scene)),
    Match.when("Selector", () => selectorStage(h, scene)),
    Match.when("Toggle", () => toggleStage(h, scene)),
    Match.when("Button", () => buttonStage(h, scene)),
    Match.when("Waveform", () => waveformStage(h, scene)),
    Match.when("Steps", () => stepsStage(h, scene)),
    Match.when("Program", () => programStage(h, scene)),
    Match.when("Lcd", () => lcdStage(h, scene)),
    Match.when("Kill", () => killStage(h, scene)),
    Match.when("Jack", () => jackStage(h, scene)),
    Match.when("Slot", () => slotStage(h, scene)),
    Match.when("Library", () => libraryStage(h, scene)),
    Match.when("Pads", () => padsStage(h, scene)),
    Match.when("Jog", () => jogStage(h, scene)),
    Match.when("Knob", () => knobStage(h, scene)),
    Match.when("Fader", () => faderStage(h, scene)),
    Match.exhaustive,
  );

const transportOf = (model: Model) =>
  Bool.match(model.running, { onTrue: () => "Run" as const, onFalse: () => "Stop" as const });

// The log's rows, or a line to say that nothing has happened yet.
const logRows = (h: H, model: Model) =>
  Arr.match(model.events, {
    onEmpty: () => [h.li.key("empty").pipe(css(idle)).children("waiting for input")],
    onNonEmpty: (events) =>
      events.map((event, index) =>
        h.li
          .key(`${model.count - index}`)
          .pipe(css(line, ages[index], index === 0 && newest))
          .children(
            h.span.pipe(css(tints.sequence)).children(String(model.count - index).padStart(3, "0")),
            h.span(
              tokens(event).map(([tint, text], at) =>
                h.span.key(`${at}`).pipe(css(tints[tint])).children(text),
              ),
            ),
          ),
      ),
  });
const Stage = Html.component({
  name: "Stage",
  props: Schema.Struct({ slug: Schema.String, panel: Schema.Boolean }),
  message: Message,
  model: Model,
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
      jack: "Empty" as const,
      disc: emptySlot,
      cartridge: emptySlot,
      search: "",
      picked: "",
      ink: "Material" as const,
      pattern: Array.from({ length: 16 }, (_, index) => index % 4 === 0 || index === 10),
      playhead: 0,
      running: true,
      synced: false,
      clock: 0,
      choice: "SD",
      program: 0,
      variation: "A",
      range: "LO",
      ring: "Orange" as const,
      arm: { shape: "S", finish: "Silver", place: "On record", lamp: "On" } as const,
      progress: 0.3,
      peak: { level: 0, age: 0 },
      over: notOver,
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
    Plugged: ($, { plugged }) =>
      $.evolve({
        jack: pluggedState(plugged),
        clock: 0,
        ...logged(`Plugged { plugged: ${plugged} }`),
      }),
    Searched: ($, { query }) =>
      $.evolve({ search: query, ...logged(`Changed { value: ${JSON.stringify(query)} }`) }),
    Picked: ($, { id }) =>
      $.evolve({ picked: id, ...logged(`Chosen { id: ${JSON.stringify(id)} }`) }),
    Inserted: ($, { media, name }) =>
      $.evolve({
        disc: (slot) =>
          Bool.match(media === "Disc", {
            onTrue: () => inserted(media, name, slot),
            onFalse: () => slot,
          }),
        cartridge: (slot) =>
          Bool.match(media === "Cartridge", {
            onTrue: () => inserted(media, name, slot),
            onFalse: () => slot,
          }),
        ...logged(`${media}: Chosen { files: [${name}] }`),
      }),
    Killed: ($, { killed }) =>
      $.evolve({
        held: killed,
        ...logged(`Killed { killed: ${killed} }`),
      }),
    PickedInk: ($, { ink }) => $.evolve({ ink }),
    // Changing mode starts again with nothing thrown.
    PickedKillMode: ($, { mode }) => $.evolve({ killMode: mode, held: false }),
    ProgramChosen: ($, { index }) =>
      $.evolve({ program: () => index, ...logged(`Chosen { index: ${index} }`) }),
    StepToggled: ($, { index, on }) =>
      $.evolve({
        pattern: (pattern) => replaced(pattern, index, on),
        ...logged(`Toggled { index: ${index}, on: ${on} }`),
      }),
    PickedTransport: ($, { transport }) => $.evolve({ running: transport === "Run", clock: 0 }),
    Chose: ($, { field, value, index }) =>
      $.evolve({ [field]: value, ...logged(`Selected { value: ${value}, index: ${index} }`) }),
    PickedRing: ($, { ring }) => $.evolve({ ring }),
    ArmSet: ($, { arm }) => $.evolve({ arm }),
    Pushed: ($, { name, down }) =>
      $.evolve({
        // Play latches on its press; Cue only shows while it is held.
        running: (running) => running !== (name === "Play" && down),
        synced: (synced) => synced !== (name === "Sync" && down),
        held: (held) => pushedHeld(name, down, held),
        ...logged(`${name}: ${pushWord(down)}`),
      }),
    Sought: ($, { position }) =>
      $.evolve({
        progress: position,
        ...logged(`Sought { position: ${Number(position.toFixed(3))} }`),
      }),
    // A tab back from the background reports one long frame; do not race to catch up.
    Ticked: ($, { delta }) =>
      $.evolve(ticked($.model, storyOf($.props.slug), Math.min(delta, 100))),
    PickedMaterial: ($, { material }) => $.evolve({ material }),
    PickedTaper: ($, { taper }) => $.evolve({ taper }),
    Resized: ($, { length }) => $.evolve({ length: resized($.model.length, Number(length)) }),
  },
  subscriptions: ({ model, props }) => [
    model.running &&
      ["Steps", "Waveform", "Button", "Meter", "Jack", "Slot"].includes(
        storyOf(props.slug).control,
      ) &&
      HtmlSubscription.onAnimationFrame((delta) => Message.Ticked({ delta })),
  ],
  view: (h, model) => {
    const story = storyOf(h.props.slug);
    const valueText = valueTextOf(story, model);
    const control = controlOf(h, { story, model, valueText, panel: h.props.panel });
    const pick = <A extends string>(
      title: string,
      options: ReadonlyArray<A>,
      current: A,
      message: (option: A) => (typeof Message)["Type"],
      allowed: (option: A) => boolean = () => true,
    ) =>
      KeyBank(h, {
        label: title,
        options,
        value: current,
        pick: message,
        allowed,
        legend: "Above",
      });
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
          story.control === "Jog" && [
            pick("Tonearm", armShapeNames, model.arm.shape, (shape) =>
              Message.ArmSet({ arm: { ...model.arm, shape } }),
            ),
            pick("Finish", armFinishNames, model.arm.finish, (finish) =>
              Message.ArmSet({ arm: { ...model.arm, finish } }),
            ),
            pick("Stylus", armPlaces, model.arm.place, (place) =>
              Message.ArmSet({ arm: { ...model.arm, place } }),
            ),
            pick("Lamp", lampStates, model.arm.lamp, (lamp) =>
              Message.ArmSet({ arm: { ...model.arm, lamp } }),
            ),
          ],
          (story.control === "Steps" ||
            story.control === "Waveform" ||
            story.control === "Meter") &&
            pick("Transport", transports, transportOf(model), (transport) =>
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
                .pipe(css(slide))
                .value(String(model.length))
                .on("input", ({ value }) => Message.Resized({ length: value })),
            ),
          h.div
            .pipe(css(monitor))
            .children(
              h.div
                .pipe(css(monitorHead))
                .children(
                  h.span(h.span.pipe(css(lamp, model.count > 0 && lampLit)), "Events"),
                  h.span(`n = ${String(model.count).padStart(3, "0")}`),
                ),
              h.ol
                .attrs({ "aria-live": "polite", "aria-label": "Events, newest first" })
                .pipe(css(log))
                .children(logRows(h, model)),
            ),
        ),
    );
  },
});

// Mounts a stage into every placeholder on the page, for as long as the page lives.
export const mountStages = () =>
  document
    .querySelectorAll<HTMLElement>("[data-stage]")
    .forEach((element) =>
      kept(
        BrowserHost.mountEffect(
          Stage,
          { slug: element.dataset.stage ?? "", panel: element.dataset.panel === "true" },
          element,
        ),
      ),
    );
