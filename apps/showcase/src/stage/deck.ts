import { Command, Mount, UiSchema } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";
import { Style, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Effect, Layer, Schema, Boolean as Bool, Match, Option } from "effect";
import { KeyValueStore } from "effect/persistence";
import {
  arm,
  Badge,
  Bindings,
  Cabinet,
  describeSource,
  disarm,
  emptyRouter,
  Fader,
  Feet,
  Grille,
  Handle,
  JogWheel,
  Inset,
  KeepBindings,
  kitNames,
  kits,
  lampsFor,
  layerMidiMemory,
  KillSwitch,
  Lcd,
  Legend,
  Knob,
  materialAttribute,
  MidiEvent,
  MidiPort,
  Pad,
  Panel,
  parse,
  Pilot,
  RecallBindings,
  recalled,
  released,
  route,
  Router,
  Section,
  toPosition,
  toValue,
  Valve,
  type Colourway,
  type Finish,
  type Kit,
  type Material,
  type Outcome,
  type Range,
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
  "Ash",
  "Silver",
] as const satisfies ReadonlyArray<Colourway>;
// The cabinets the deck can be put in. "None" leaves the bare faceplate.
const cases = ["None", ...kitNames] as const;
type Case = (typeof cases)[number];
const caseTitles: Readonly<Record<Case, string>> = {
  None: "None",
  Stack: "Stack",
  RhythmBox: "Rhythm box",
  FlightCase: "Flight case",
  MonoSynth: "Mono synth",
  TapeEcho: "Tape echo",
  HiFi: "Hi-fi",
};
// The top of the case: a pilot lamp, the grille with its badge, and the valves.
const top = Style.make({ display: "flex", alignItems: "center", gap: "14px" });
const lampWell = Style.make({ display: "grid", placeItems: "center", width: "30px", flex: "none" });
const cloth = Style.make({ flex: "1", minWidth: "0", minHeight: "56px" });
// Room above for the handle and below for the feet, which stand outside the case.
// The case's edge is kept narrow, so the deck inside keeps the width its displays need.
const stood = Style.make({ marginTop: "22px", marginBottom: "10px", padding: "16px" });
// In a case the faceplate gives up its own margin, by as much as the case's edge takes.
const snug = Style.make({ padding: "12px" });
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

// MIDI: off until asked for, then whatever the browser and the user say.
const midiStates = ["Off", "Asking", "On", "Refused", "Unsupported"] as const;
type MidiState = (typeof midiStates)[number];
const midiText = (state: MidiState, ports: ReadonlyArray<string>, note: string) =>
  Match.value(state).pipe(
    Match.when("Off", () => "Off"),
    Match.when("Asking", () => "Asking the browser"),
    Match.when("On", () => ports.join(", ") || "No controller found · plug one in"),
    Match.when("Refused", () => `Refused · ${note}`),
    Match.when("Unsupported", () => "This browser has no Web MIDI"),
    Match.exhaustive,
  );
const askFor = (router: Router, name: string) =>
  Match.value(router.armedAs).pipe(
    Match.when("Travel", () => `Now move a knob or fader on your hardware · ${name}`),
    Match.when("Press", () => `Now press a pad or button on your hardware · ${name}`),
    Match.exhaustive,
  );
const learnHint = (router: Router) =>
  Option.match(Option.fromUndefinedOr(router.armed), {
    onNone: () => "Move a control, strike a pad or throw the kill switch on the deck",
    onSome: (name) => askFor(router, name),
  });
const midiBar = Style.make({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "8px 12px",
  fontSize: "12px",
  color: dim,
});
const boundList = Style.make({ display: "flex", flexWrap: "wrap", gap: "4px 14px", color: ink });

const Message = UiSchema.TaggedEnum({
  MidiToggled: {},
  Learning: {},
  Forgotten: {},
  Midi: { event: MidiEvent },
  Recalled: { bindings: Bindings },
  Kept: { kept: Schema.Boolean },
  Synced: {},
  Set: { name: Schema.String, value: Schema.Number },
  Scrubbed: { side: Schema.Literals(sides), turns: Schema.Number },
  Touched: { side: Schema.Literals(sides), held: Schema.Boolean },
  Struck: { side: Schema.Literals(sides), index: Schema.Number },
  Cleared: { side: Schema.Literals(sides), index: Schema.Number },
  Killed: { killed: Schema.Boolean },
  Finished: { finish: Schema.Literals(finishes) },
  Coloured: { colourway: Schema.Literals(colourways) },
  Cased: { kit: Schema.Literals(cases) },
});
type Message = (typeof Message)["Type"];

const start = (side: Side) => [
  ...dials.map((dial) => [`${side}.${dial.name}`, dial.rest] as const),
  [`${side}.level`, 0.8] as const,
  [`${side}.tempo`, 0] as const,
];

// What choosing a case changes. A case brings the panel that suits it, and the panel can
// still be changed after; taking the case off leaves the panel as it is.
const dressed = (kit: Case) =>
  Match.value(kit).pipe(
    Match.when("None", () => ({ kit })),
    Match.orElse((name) => ({
      kit,
      colourway: kits[name].colourway,
      finish: kits[name].finish,
    })),
  );

// What is drawn for a case: the bare faceplate for none, and the faceplate in it otherwise.
const housed = <A, B>(kit: Case, bare: () => A, inCase: (kit: Kit) => B) =>
  Match.value(kit).pipe(Match.when("None", bare), Match.orElse(inCase));
// The level the case's pieces follow: nothing while the kill switch is held.
const heard = (killed: boolean, level: number) =>
  Bool.match(killed, { onTrue: () => 0, onFalse: () => level });

// Every knob and fader a controller can be taught, by name, with the range it travels.
const linear = (min: number, max: number): Range => ({ min, max, taper: "Linear" });
const ranges: Readonly<Record<string, Range>> = Object.fromEntries([
  ...sides.flatMap((side) => [
    ...dials.map((spec) => [`${side}.${spec.name}`, linear(spec.min, spec.max)] as const),
    [`${side}.level`, linear(0, 1)] as const,
    [`${side}.tempo`, linear(-8, 8)] as const,
  ]),
  ["crossfader", linear(-1, 1)] as const,
]);
type Values = Readonly<Record<string, number>>;
// Where a control is in its travel on screen, for the ones a controller can move.
const travelOf = (values: Values) => (name: string) =>
  Option.getOrUndefined(
    Option.map(Option.fromUndefinedOr(ranges[name]), (range) =>
      toPosition(range, values[name] ?? range.min),
    ),
  );
type Cues = Readonly<Record<Side, ReadonlyArray<boolean>>>;
// A clock another machine is keeping, as the port last told it.
const Clock = Schema.Struct({
  bpm: Schema.UndefinedOr(Schema.Number),
  beat: Schema.Number,
  lit: Schema.Boolean,
  running: Schema.Boolean,
});
type Clock = (typeof Clock)["Type"];
interface Wired {
  readonly sync: boolean;
  readonly clock: Clock | undefined;
  readonly values: Values;
  readonly router: Router;
  readonly learning: boolean;
  readonly cues: Cues;
  readonly killed: boolean;
}
// Everything a controller's pad or button can be taught, by name.
type Press =
  | { readonly _tag: "Pad"; readonly side: Side; readonly index: number }
  | { readonly _tag: "Kill" };
const padName = (side: Side, index: number) => `${side}.pad.${index}`;
const killName = "kill";
const presses: Readonly<Record<string, Press>> = Object.fromEntries([
  ...sides.flatMap((side) =>
    padColors.map((_, index) => [padName(side, index), { _tag: "Pad", side, index }] as const),
  ),
  [killName, { _tag: "Kill" }] as const,
]);
const cueSet = (cues: Cues, side: Side, index: number): Cues => ({
  ...cues,
  [side]: cues[side].map((set, at) => set || at === index),
});
// Whether a pad or button is lit on screen, as the 1 or 0 its light on the hardware takes.
const litOf = (wired: Wired, press: Press) =>
  Match.value(press).pipe(
    Match.tag("Pad", ({ side, index }) => Number(wired.cues[side][index] === true)),
    Match.tag("Kill", () => Number(wired.killed)),
    Match.exhaustive,
  );
// What the hardware's lights should show: a knob's travel, or whether a pad is lit.
const shownOf = (wired: Wired) => (name: string) =>
  Option.match(Option.fromUndefinedOr(presses[name]), {
    onNone: () => travelOf(wired.values)(name),
    onSome: (press) => litOf(wired, press),
  });
// A pad struck or the switch thrown on screen. While learning, that picks it to teach.
const picked = (wired: Wired, name: string) =>
  Bool.match(wired.learning, {
    onTrue: () => arm(wired.router, name, "Press"),
    onFalse: () => wired.router,
  });
// The switch coming back up picks nothing.
const thrown = (wired: Wired, killed: boolean) =>
  Bool.match(killed, {
    onTrue: () => picked(wired, killName),
    onFalse: () => wired.router,
  });
// A press from the hardware does what the same press does on screen. A pad sets its
// cue; the kill switch cuts for as long as the button is held.
const pressedBy = (wired: Wired, press: Press) =>
  Match.value(press).pipe(
    Match.tag("Pad", ({ side, index }) => ({
      cues: cueSet(wired.cues, side, index),
      killed: wired.killed,
    })),
    Match.tag("Kill", () => ({ cues: wired.cues, killed: true })),
    Match.exhaustive,
  );
const liftedBy = (wired: Wired, press: Press) =>
  Match.value(press).pipe(
    Match.tag("Pad", () => ({ cues: wired.cues, killed: wired.killed })),
    Match.tag("Kill", () => ({ cues: wired.cues, killed: false })),
    Match.exhaustive,
  );
const unpressed = (wired: Wired) => ({ cues: wired.cues, killed: wired.killed });
const pressOutcome = (wired: Wired, outcome: Outcome) =>
  Match.value(outcome).pipe(
    Match.tag("Pressed", ({ name }) =>
      Option.match(Option.fromUndefinedOr(presses[name]), {
        onNone: () => unpressed(wired),
        onSome: (press) => pressedBy(wired, press),
      }),
    ),
    Match.tag("Lifted", ({ name }) =>
      Option.match(Option.fromUndefinedOr(presses[name]), {
        onNone: () => unpressed(wired),
        onSome: (press) => liftedBy(wired, press),
      }),
    ),
    Match.orElse(() => unpressed(wired)),
  );
// A control moved on screen. While learning, that is also how one is picked to teach.
const touched = (wired: Wired, name: string, value: number) => {
  const values = { ...wired.values, [name]: value };
  const let_go = released(wired.router, name, travelOf(values)(name) ?? 0);
  return {
    values,
    router: Bool.match(wired.learning && name in ranges, {
      onTrue: () => arm(let_go, name),
      onFalse: () => let_go,
    }),
  };
};
// Where the hardware put a control, as the value the deck keeps for it.
const placed = (values: Values, name: string, position: number): Values =>
  Option.match(Option.fromUndefinedOr(ranges[name]), {
    onNone: () => values,
    onSome: (range) => ({ ...values, [name]: toValue(range, position) }),
  });
const movedBy = (values: Values, outcome: Outcome): Values =>
  Match.value(outcome).pipe(
    Match.tag("Moved", ({ name, position }) => placed(values, name, position)),
    Match.orElse(() => values),
  );
// Where the deck keeps what it was taught, in whatever storage it is given.
const memoryKey = "effect-knobs/deck/midi";
const keep = (bindings: Bindings) =>
  KeepBindings.make({ key: memoryKey, bindings }).pipe(
    Command.map((kept) => Message.Kept({ kept })),
  );
const recall = RecallBindings.make({ key: memoryKey }).pipe(
  Command.map((bindings) => Message.Recalled({ bindings })),
);
// What was just taught is kept at once, so a reload does not lose it.
const keptAfter = (outcome: Outcome, router: Router) =>
  Match.value(outcome).pipe(
    Match.tag("Learned", () => [keep(router.bindings)]),
    Match.orElse(() => []),
  );
// A message from the hardware: it may teach a control, move one, or do nothing yet.
const played = (wired: Wired, bytes: ReadonlyArray<number>) => {
  const { router, outcome } = route(wired.router, parse(bytes), travelOf(wired.values));
  const values = movedBy(wired.values, outcome);
  const commands = keptAfter(outcome, router);
  const { cues, killed } = pressOutcome(wired, outcome);
  return { fields: { router, values, cues, killed }, commands };
};
// The tempo fader that brings a deck to `bpm`, as far as the fader goes.
const tempoReach = 8;
const tempoWanted = (side: Side, bpm: number) => (bpm / baseBpm[side] - 1) * 100;
const tempoFor = (side: Side, bpm: number) =>
  Math.round(Math.min(tempoReach, Math.max(-tempoReach, tempoWanted(side, bpm))) * 100) / 100;
// The decks whose tempo fader cannot bring them to `bpm`. Half a hundredth is rounding.
const beyond = (bpm: number) =>
  sides.filter((side) => Math.abs(tempoWanted(side, bpm)) > tempoReach + 0.005);
const reachText = (out: ReadonlyArray<Side>, bpm: number) =>
  `Deck ${out.join(" and ")} cannot reach ${bpm.toFixed(1)} · beyond ±${tempoReach}%`;
// Said while sync is on and the clock is too far from a deck for its fader.
const outOfReach = (sync: boolean, clock: Clock) =>
  Option.fromUndefinedOr(clock.bpm).pipe(
    Option.filter(() => sync),
    Option.map((bpm) => ({ bpm, out: beyond(bpm) })),
    Option.filter(({ out }) => out.length > 0),
    Option.map(({ bpm, out }) => reachText(out, bpm)),
  );
// Both decks brought to the clock's tempo. A hardware fader taught to a tempo no longer
// has it, and must come and catch it again.
const matched = (wired: Wired, bpm: number) => {
  const tempos = sides.map((side) => [`${side}.tempo`, tempoFor(side, bpm)] as const);
  const values: Values = { ...wired.values, ...Object.fromEntries(tempos) };
  const router = tempos.reduce(
    (next, [name]) => released(next, name, travelOf(values)(name) ?? 0),
    wired.router,
  );
  return { values, router };
};
const unmatched = (wired: Wired) => ({ values: wired.values, router: wired.router });
// While sync is on and the clock has a tempo, the decks keep it.
const following = (wired: Wired, sync: boolean, clock: Clock | undefined) =>
  Option.match(
    Option.filter(Option.fromUndefinedOr(clock?.bpm), () => sync),
    { onNone: () => unmatched(wired), onSome: (bpm) => matched(wired, bpm) },
  );
const clockedBy = (wired: Wired, clock: Clock) => {
  const { values, router } = following(wired, wired.sync, clock);
  return { fields: { clock, clockLost: false, values, router }, commands: [] };
};
const syncToggled = (wired: Wired) => {
  const sync = !wired.sync;
  const { values, router } = following(wired, sync, wired.clock);
  return { sync, values, router };
};
const clockText = (clock: Clock) => {
  const tempo = Option.match(Option.fromUndefinedOr(clock.bpm), {
    onNone: () => "listening",
    onSome: (bpm) => `${bpm.toFixed(1)} BPM`,
  });
  const state = Bool.match(clock.running, { onTrue: () => "", onFalse: () => " · stopped" });
  return `Clock · ${tempo}${state}`;
};
// The lamp keeps the clock's beat when there is one, and otherwise shows the deck is live.
const lampOn = (clock: Clock | undefined, killed: boolean) =>
  Option.match(Option.fromUndefinedOr(clock), {
    onNone: () => !killed,
    onSome: ({ lit }) => lit,
  });
const told = (fields: {
  readonly midi: MidiState;
  readonly ports?: ReadonlyArray<string>;
  readonly note?: string;
}) => ({ fields, commands: [] });
const heardFrom = (wired: Wired, event: MidiEvent) =>
  Match.value(event).pipe(
    Match.tag("Opened", ({ inputs }) => told({ midi: "On", ports: inputs })),
    Match.tag("Refused", ({ reason }) => told({ midi: "Refused", note: reason })),
    Match.tag("Unsupported", () => told({ midi: "Unsupported" })),
    Match.tag("Received", ({ bytes }) => played(wired, bytes)),
    Match.tag("Unclocked", () => ({ fields: { clock: undefined, clockLost: true }, commands: [] })),
    Match.tag("Clocked", ({ bpm, beat, lit, running }) =>
      clockedBy(wired, { bpm, beat, lit, running }),
    ),
    Match.exhaustive,
  );
const toggled = (state: MidiState) =>
  Match.value(state).pipe(
    Match.when("Off", () => ({ midi: "Asking" as MidiState })),
    Match.orElse(() => ({
      midi: "Off" as MidiState,
      ports: [],
      learning: false,
      clock: undefined,
      clockLost: false,
    })),
  );
// Leaving learn mode also stops waiting for a controller.
const learnToggled = (wired: Wired) =>
  Bool.match(wired.learning, {
    onTrue: () => ({ learning: false, router: disarm(wired.router) }),
    onFalse: () => ({ learning: true, router: wired.router }),
  });
type Wiring = Wired & {
  readonly midi: MidiState;
  readonly ports: ReadonlyArray<string>;
  readonly note: string;
  readonly unkept: boolean;
  readonly clockLost: boolean;
};
// The port is asked for, and kept, only while MIDI is wanted and not refused.
const portWanted = (state: MidiState) => state === "Asking" || state === "On";

const toggle = (h: Html.H<Message>, text: string, on: boolean, message: Message) =>
  h.button
    .key(text)
    .attrs({ type: "button", "aria-pressed": spelled(on) })
    .pipe(css(option))
    .on("click", message)
    .children(text);
// What is taught so far, and the way to forget it.
const taughtList = (h: Html.H<Message>, bindings: ReadonlyArray<readonly [string, string]>) => [
  h.span
    .key("bound")
    .attrs({ role: "list", "aria-label": "Taught controls" })
    .pipe(css(boundList))
    .children(
      bindings.map(([source, name]) =>
        h.span
          .key(source)
          .attr("role", "listitem")
          .children(`${name} ← ${describeSource(source)}`),
      ),
    ),
  h.button
    .key("forget")
    .attr("type", "button")
    .pipe(css(option))
    .on("click", Message.Forgotten())
    .children("Forget all"),
];
const taught = (h: Html.H<Message>, router: Router) => {
  const bindings = Object.entries(router.bindings);
  return Bool.match(bindings.length > 0, {
    onFalse: () => [],
    onTrue: () => taughtList(h, bindings),
  });
};
const warned = (h: Html.H<Message>, unkept: boolean) =>
  Bool.match(unkept, {
    onFalse: () => [],
    onTrue: () => [
      h.span
        .key("unkept")
        .attr("role", "alert")
        .children("Not kept · this browser's storage refused, so a reload will forget"),
    ],
  });
const learnControls = (h: Html.H<Message>, wiring: Wiring) =>
  Bool.match(wiring.midi === "On", {
    onFalse: () => [],
    onTrue: () => [
      toggle(h, "Learn", wiring.learning, Message.Learning()),
      ...Bool.match(wiring.learning, {
        onFalse: () => [],
        onTrue: () => [h.span.key("hint").children(learnHint(wiring.router))],
      }),
      ...taught(h, wiring.router),
      ...warned(h, wiring.unkept),
    ],
  });
// The port itself: an element that asks for MIDI when it appears and lets go when it goes.
const port = (h: Html.H<Message>, wiring: Wiring) =>
  Bool.match(portWanted(wiring.midi), {
    onFalse: () => [],
    onTrue: () => [
      h.span
        .key("port")
        .onMount(
          MidiPort({ lamps: lampsFor(wiring.router, shownOf(wiring)) }).pipe(
            Mount.map((event) => Message.Midi({ event })),
          ),
        ),
    ],
  });
// A clock, once one is heard: its lamp, its tempo, and the way to follow it.
const reachNote = (h: Html.H<Message>, sync: boolean, clock: Clock) =>
  Option.match(outOfReach(sync, clock), {
    onNone: () => [],
    onSome: (text) => [h.span.key("reach").attr("role", "status").children(text)],
  });
// A clock that went without saying stop: said until MIDI is turned off or one comes back.
const lostNote = (h: Html.H<Message>, lost: boolean) =>
  Bool.match(lost, {
    onFalse: () => [],
    onTrue: () => [h.span.key("lost").attr("role", "status").children("Clock lost")],
  });
const clockControls = (h: Html.H<Message>, wiring: Wiring) =>
  Option.match(Option.fromUndefinedOr(wiring.clock), {
    onNone: () => lostNote(h, wiring.clockLost),
    onSome: (clock) => [
      h.span
        .key("beat")
        .pipe(css(lampWell))
        .children(Pilot(h, { on: clock.lit })),
      h.span.key("clock").children(clockText(clock)),
      toggle(h, "Sync", wiring.sync, Message.Synced()),
      ...reachNote(h, wiring.sync, clock),
    ],
  });
const midiStrip = (h: Html.H<Message>, wiring: Wiring) =>
  h.div
    .attrs({ role: "group", "aria-label": "MIDI" })
    .pipe(css(midiBar))
    .children(
      toggle(h, "MIDI", wiring.midi !== "Off", Message.MidiToggled()),
      h.span
        .key("status")
        .attr("role", "status")
        .children(midiText(wiring.midi, wiring.ports, wiring.note)),
      ...clockControls(h, wiring),
      ...learnControls(h, wiring),
      ...port(h, wiring),
    );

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
    kit: Schema.Literals(cases),
    midi: Schema.Literals(midiStates),
    ports: Schema.Array(Schema.String),
    // Why MIDI was refused, as the browser put it.
    note: Schema.String,
    learning: Schema.Boolean,
    // Whether the decks keep the tempo of a clock from outside, and that clock.
    sync: Schema.Boolean,
    clock: Schema.UndefinedOr(Clock),
    clockLost: Schema.Boolean,
    // Storage refused what was taught, so a reload will lose it.
    unkept: Schema.Boolean,
    router: Router,
  }),
}).make({
  init: ($) =>
    $.set({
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
      kit: "None" as Case,
      midi: "Off" as MidiState,
      ports: [],
      note: "",
      learning: false,
      sync: false,
      clock: undefined,
      clockLost: false,
      unkept: false,
      router: emptyRouter,
    }).run(recall),
  update: {
    Set: ($, { name, value }) => $.evolve(touched($.model, name, value)),
    MidiToggled: ($) => $.evolve(toggled($.model.midi)),
    Synced: ($) => $.evolve(syncToggled($.model)),
    Learning: ($) => $.evolve(learnToggled($.model)),
    Forgotten: ($) => $.evolve({ router: emptyRouter }).run(keep({})),
    Midi: ($, { event }) => {
      const heard = heardFrom($.model, event);
      return $.evolve(heard.fields).run(...heard.commands);
    },
    Kept: ($, { kept }) => $.evolve({ unkept: !kept }),
    Recalled: ($, { bindings }) => $.evolve({ router: (router) => recalled(router, bindings) }),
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
        cues: (cues) => cueSet(cues, side, index),
        router: picked($.model, padName(side, index)),
      }),
    Killed: ($, { killed }) => $.evolve({ killed, router: thrown($.model, killed) }),
    Finished: ($, { finish }) => $.evolve({ finish }),
    Coloured: ($, { colourway }) => $.evolve({ colourway }),
    Cased: ($, { kit }) => $.evolve(dressed(kit)),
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
      titles?: Readonly<Record<A, string>>,
    ) =>
      h.div.pipe(css(pickerGroup)).children(
        h.span(title),
        options.map((name) =>
          h.button
            .key(name)
            .attrs({ type: "button", "aria-pressed": spelled(name === current) })
            .pipe(css(option))
            .on("click", message(name))
            .children(titles?.[name] ?? name),
        ),
      );

    const crossfader = valueOf("crossfader", 0);
    const board = () =>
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
      );
    // There is no music here, so the two channel faders stand in for it: the case's
    // grille and valves follow them, and everything goes quiet while the kill is held.
    const playing = heard(model.killed, (valueOf("A.level", 0) + valueOf("B.level", 0)) / 2);
    const faceplate = Panel(h, {
      label: "Full deck",
      finish: model.finish,
      colourway: model.colourway,
    })
      .attr(materialAttribute, "Matte")
      .children(board());
    const cased = (kit: Kit) =>
      Cabinet(h, { label: "Deck case", kit })
        .pipe(css(stood))
        .children(
          Handle(h, { kit }),
          Feet(h, { kit }),
          h.div.pipe(css(top)).children(
            h.span
              .pipe(css(lampWell))
              .children(Pilot(h, { on: lampOn(model.clock, model.killed) })),
            Grille(h, { kit, drive: playing })
              .pipe(css(cloth))
              .children(Badge(h, { text: "Widmo", kit })),
            Valve(h, { glow: playing }),
          ),
          faceplate.pipe(css(snug)),
        );
    return h.div.pipe(css(page)).children(
      midiStrip(h, model),
      h.div.pipe(css(pickers)).children(
        pick("Case", cases, model.kit, (kit) => Message.Cased({ kit }), caseTitles),
        pick("Colourway", colourways, model.colourway, (colourway) =>
          Message.Coloured({ colourway }),
        ),
        pick("Finish", finishes, model.finish, (finish) => Message.Finished({ finish })),
      ),
      housed(model.kit, () => faceplate, cased),
    );
  },
});

// What the deck was taught is kept in the browser's own storage, for this site only.
const memory = layerMidiMemory.pipe(
  Layer.provide(KeyValueStore.layerStorage(() => globalThis.localStorage)),
);
export const mountDeck = () =>
  within("[data-deck]", (element) =>
    BrowserHost.mountEffect(Deck, {}, element).pipe(Effect.provide(memory)),
  );
