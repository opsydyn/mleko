import { Array as Arr, Schema, Match, Option, Boolean as Bool } from "effect";
import { Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import {
  addModule,
  Arrangement,
  Bay,
  Bezel,
  Drawer,
  Cables,
  type CablesEvent,
  capLength,
  Fader,
  Knob,
  Lamp,
  lampPaint,
  Lcd,
  Legend,
  ListAction,
  ModuleList,
  ModuleListEvent,
  Measure,
  Meter,
  MeterScale,
  moveModule,
  Normal,
  normalsInForce,
  normalTowards,
  NoSignal,
  PatchHold,
  PatchList,
  PatchMove,
  Plate,
  Port,
  PushButton,
  Rack,
  removeModule,
  rackUnit,
  Selector,
  signalColours,
  Sleeve,
  SleeveStatus,
  Slot,
  ProgramMemory,
  ProgramSkip,
  programSkipSize,
  SlotStatus,
  StatusLine,
  SynthPanel,
  Ticker,
  Waveform,
  type DropState,
  type IconName,
  type PortInfo,
  type RackModule,
  type RackPlace,
} from "@opsydyn/effect-knobs";
import {
  milks,
  rackGraph,
  rackPorts,
  rackStep,
  screens,
  type Milk,
  type Screen,
} from "./rack-graph";
import { beatRates, beatShapes } from "./rack-beat";
import {
  freshRack,
  milkId,
  normalsIn,
  portsIn,
  socketsIn,
  rackRoom,
  rackShelf,
  specs,
  isTv,
  tvChoices,
  type Jack,
  type TvChoice,
} from "./rack-shelf";
import { programFile, programIndex, programNames } from "./programs";
import { blends } from "@mleko/webgpu";

// The Rack view: three screens over a rack of modules, a Track, three Milks, a Mix and the
// Outputs, patched with cables. It keeps the patch and the layout; the session owns the
// track, the presets and the pictures, and hears what the user asks of them as events.

const portNamed = (id: string) => rackPorts.find((port) => port.id === id);
const labelOf = (id: string) => portNamed(id)?.label ?? id;
const moduleOf = (port: string) =>
  specs.find((spec) => spec.jacks.some((jack) => jack.port === port));
const milkOfModule = (id: string) => Option.fromUndefinedOr(milks.find((m) => milkId(m) === id));

// MODEL

const ModuleSchema = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  width: Schema.Number,
});
const CableSchema = Schema.Struct({ from: Schema.String, to: Schema.String });
const isFile = (value: unknown): value is File => value instanceof File;
const Files = Schema.Array(Schema.declare(isFile, { expected: "File" }));
const Model = Schema.Struct({
  rows: Schema.Array(Schema.Array(ModuleSchema)),
  cables: Schema.Array(CableSchema),
  /** The port the held cable's fixed end is in. */
  holding: Schema.NullOr(Schema.String),
  said: Schema.String,
  /** How many times the rack has spoken, a word or none: saying the same again is news. */
  spoke: Schema.Number,
  /** The page's turn as the rack last spoke: what the page says after that is newer. */
  heard: Schema.Number,
  mix: Schema.Number,
  blend: Schema.Literals(blends),
  /** How far the Mix's fade input may move the fade from the fader, from 0 to 1. */
  depth: Schema.Number,
  rate: Schema.Literals(beatRates),
  shape: Schema.Literals(beatShapes),
  tv: Schema.Literals(tvChoices),
  // Where a dragged file is: over the rack, over one module by its id, or nowhere.
  fileOver: Schema.NullOr(Schema.String),
  // Bumped when the modules move, so the cables measure their ports again.
  layout: Schema.Number,
  /** Whether the drawer with the patch and module lists is open. Never kept. */
  lists: Schema.Boolean,
  /** How wide the rack stands, in pixels, as the page last measured it. 0 until it has. */
  width: Schema.Number,
});
export type RackModel = typeof Model.Type;

const transportActions = ["Reset", "Pause", "Resume", "Step"] as const;
// Disco: Main on the whole screen, with the Mix's controls over it, or hidden.
const discoMoves = ["Enter", "Leave", "Toggle"] as const;
const discoStates = ["Off", "Shown", "Hidden"] as const;
export type DiscoState = (typeof discoStates)[number];
type DiscoMove = (typeof discoMoves)[number];
/** Where Disco goes on a move: in, shown; out, off; toggled, its controls shown or hidden. */
const discoSteps: Record<DiscoMove, Record<DiscoState, DiscoState>> = {
  Enter: { Off: "Shown", Shown: "Shown", Hidden: "Hidden" },
  Leave: { Off: "Off", Shown: "Off", Hidden: "Off" },
  Toggle: { Off: "Off", Shown: "Hidden", Hidden: "Shown" },
};
export const discoAfter = (state: DiscoState, move: DiscoMove): DiscoState =>
  discoSteps[move][state];
type TransportAction = (typeof transportActions)[number];

export const RackMessage = UiSchema.TaggedEnum({
  Plugged: { port: Schema.String, move: Schema.Literals(["Pressed", "Cancelled", "Unpatched"]) },
  Dropped: {},
  Moved: { id: Schema.String, row: Schema.Number, index: Schema.Number },
  ModuleAdded: { id: Schema.String },
  ModuleRemoved: { id: Schema.String },
  Unpatched: { from: Schema.String, to: Schema.String },
  Mixed: { value: Schema.Number },
  Blended: { value: Schema.String },
  Tuned: { value: Schema.String },
  /** The lists' drawer opened or shut by its key, or shut by Escape. */
  ListsToggled: {},
  ListsShut: {},
  Deepened: { value: Schema.Number },
  Rated: { value: Schema.String },
  Shaped: { value: Schema.String },
  FileEntered: { target: Schema.String },
  FileLeft: { target: Schema.String },
  Sized: { width: Schema.Number },
  FileDropped: { module: Schema.String, files: Files },
  Transport: { action: Schema.Literals(transportActions) },
  /** Play pressed with no track loaded: the pictures resume, and the rack says why it is quiet. */
  NothingToPlay: {},
  Seek: { position: Schema.Number },
  ResetRack: {},
  Disco: { move: Schema.Literals(discoMoves) },
  TrackChosen: { files: Files },
  PresetChosen: { milk: Schema.Literals(milks), files: Files },
  /** A program from memory, chosen on a Milk's keys. */
  ProgramChosen: { milk: Schema.Literals(milks), index: Schema.Number },
});
type Message = typeof RackMessage.Type;

/** What the Rack view asks of the session. */
export const RackEvent = UiSchema.TaggedEnum({
  Patch: { cables: Schema.Array(CableSchema) },
  Mix: { value: Schema.Number },
  Blend: { mode: Schema.Literals(blends) },
  /** Which screens look like an old television. */
  Tv: { choice: Schema.Literals(tvChoices) },
  Depth: { value: Schema.Number },
  Beat: { rate: Schema.Literals(beatRates), shape: Schema.Literals(beatShapes) },
  /** The modules have moved: their places now. */
  Arranged: { rows: Schema.Array(Schema.Array(ModuleSchema)) },
  /** Back to a fresh rack: every module in its first place, nothing patched. */
  Reset: {},
  /** The lists' drawer has opened or shut: the session moves the focus to match. */
  Lists: { open: Schema.Boolean },
  /** Into Disco, out of it, or its controls shown or hidden: the session decides. */
  Disco: { move: Schema.Literals(discoMoves) },
  Transport: {
    action: Schema.Literals(transportActions),
    /** The rack has said what came of the press itself: the Player's answer is not news. */
    answered: Schema.optionalKey(Schema.Boolean),
  },
  Seek: { position: Schema.Number },
  Track: { files: Files },
  Preset: { milk: Schema.Literals(milks), files: Files },
});
type RackEvent = typeof RackEvent.Type;

/** A rack to open on, as it was kept. */
const Opening = Schema.Struct({
  /** What the Rack's status line says as it opens: what was restored, and what was not. */
  said: Schema.optionalKey(Schema.String),
  rows: Model.fields.rows,
  cables: Model.fields.cables,
  mix: Model.fields.mix,
  blend: Model.fields.blend,
  depth: Model.fields.depth,
  rate: Model.fields.rate,
  shape: Model.fields.shape,
  tv: Model.fields.tv,
});

const lineStates = ["Off", "Asking", "Live", "Refused"] as const;
const LineShownSchema = Schema.Struct({
  state: Schema.Literals(lineStates),
  said: Schema.String,
});
export type LineShown = typeof LineShownSchema.Type;

/** What the page last said, and its turn: a count that goes up each time the page speaks. */
const Told = Schema.Struct({ text: Schema.String, turn: Schema.Number });
type Told = typeof Told.Type;

const Props = Schema.Struct({
  /** The rack to open on, read once as the view mounts; a fresh rack if not given. */
  opening: Schema.optionalKey(Opening),
  /** What the page has said while the Rack is shown: the rack's status line says it too. */
  told: Schema.optionalKey(Told),
  /** The track, as the Player shows it. */
  title: Schema.String,
  sleeve: SleeveStatus,
  disc: SlotStatus,
  playing: Schema.Boolean,
  /** Where the track is, in words, e.g. "0:30 of 2:00". */
  position: Schema.String,
  progress: Schema.Number,
  low: Schema.Array(Schema.Number),
  high: Schema.Array(Schema.Number),
  left: Schema.Number,
  right: Schema.Number,
  /** The track's tempo as the Player reads it, e.g. "124.0"; no figures where none was found. */
  bpm: Schema.String,
  /** Each Milk's preset, as its cartridge slot shows it. */
  presets: Schema.Struct({ A: SlotStatus, B: SlotStatus, C: SlotStatus }),
  /** Whether the pictures are running, so a Milk's lamp can say it is. */
  running: Schema.Boolean,
  /** Whether a beat was found in the track, for the Beat to follow. */
  beatFound: Schema.Boolean,
  /** Whether the heard time is in the first quarter of a beat: the Beat's lamp. */
  onBeat: Schema.Boolean,
  /** The Beat's output, from -1 to 1, for its socket's lamp. */
  beatLevel: Schema.Number,
  /** The Line in: off, asking for the input, listening, or refused, and in words. */
  line: LineShownSchema,
  /** Disco, as the session has it: off, or Main on the whole screen with or without controls. */
  disco: Schema.Literals(discoStates),
});
export type RackProps = typeof Props.Type;

/** A Rack view with nothing loaded, as it opens before the session has told it anything. */
export const emptyRackProps: RackProps = {
  title: "",
  sleeve: SleeveStatus.Empty(),
  disc: SlotStatus.Empty(),
  playing: false,
  position: "No track loaded",
  progress: 0,
  low: [],
  high: [],
  left: 0,
  right: 0,
  bpm: "",
  presets: { A: SlotStatus.Empty(), B: SlotStatus.Empty(), C: SlotStatus.Empty() },
  running: false,
  beatFound: false,
  onBeat: false,
  beatLevel: 0,
  line: { state: "Off", said: "Line in is not patched" },
  disco: "Off",
};

export const firstRack: RackModel = {
  ...freshRack,
  holding: null,
  said: "",
  spoke: 0,
  heard: 0,
  fileOver: null,
  layout: 0,
  lists: false,
  width: 0,
};

// STEP

const openingOn = (opening: typeof Opening.Type | undefined): RackModel =>
  Option.match(Option.fromUndefinedOr(opening), {
    onNone: () => firstRack,
    onSome: (rack) => ({ ...firstRack, ...rack }),
  });

const moveOf = (port: string, move: "Pressed" | "Cancelled" | "Unpatched") =>
  Match.value(move).pipe(
    Match.when("Pressed", () => PatchMove.Press({ port })),
    Match.when("Cancelled", () => PatchMove.Cancel()),
    Match.when("Unpatched", () => PatchMove.Unpatch({ port })),
    Match.exhaustive,
  );

const holdOf = (model: RackModel) =>
  Option.match(Option.fromNullOr(model.holding), {
    onNone: () => PatchHold.Idle(),
    onSome: (end) => PatchHold.Holding({ end }),
  });

const patchedBy = (model: RackModel, move: PatchMove): RackModel => {
  const outcome = rackStep(
    holdOf(model),
    move,
    model.cables,
    normalsIn(model.rows),
    socketsIn(model.rows),
  );
  const gone = outcome.events.filter((event) => event._tag === "Unpatched");
  const made = outcome.events.filter((event) => event._tag === "Patched");
  return {
    ...model,
    cables: [
      ...model.cables.filter(
        (cable) => !gone.some((event) => event.from === cable.from && event.to === cable.to),
      ),
      ...made.map(({ from, to }) => ({ from, to })),
    ],
    holding: PatchHold.$match(outcome.hold, { Idle: () => null, Holding: ({ end }) => end }),
    said: outcome.say,
    spoke: model.spoke + 1,
  };
};

// The file a module takes, by its name's ending: an MP3 for the Track, a preset for a Milk.
const takes = (module: string): { readonly ending: string; readonly what: string } =>
  Bool.match(module === "track", {
    onTrue: () => ({ ending: ".mp3", what: "an MP3" }),
    onFalse: () => ({ ending: ".milk", what: "a .milk preset" }),
  });
const fits = (module: string, file: File) => file.name.toLowerCase().endsWith(takes(module).ending);

const sameCables = (a: RackModel["cables"], b: RackModel["cables"]) =>
  a.length === b.length &&
  a.every((cable, i) => cable.from === b[i]!.from && cable.to === b[i]!.to);

interface Update {
  readonly model: RackModel;
  readonly events: ReadonlyArray<RackEvent>;
}

// What the status line says while neither the rack nor the page has anything to say: a
// display with nothing on it, beside the word that names it, reads as one that is broken.
const idle = "Ready";

/**
 * What a message does to the view's own model, and what it asks of the session. `told`
 * is what the page last said: when the rack speaks, that is as much as it has heard, so
 * the rack's words stand on its line until the page speaks again.
 */
export const rackUpdate = (model: RackModel, message: Message, told?: Told): Update => {
  const next = stepped(model, message);
  return next.model.spoke === model.spoke
    ? next
    : { ...next, model: { ...next.model, heard: told?.turn ?? 0 } };
};

/**
 * What the rack's one status line says: the page's words if the page spoke last, the
 * rack's own if it did, and that it is ready when neither has anything to say.
 */
export const rackLine = (model: RackModel, told: Told | undefined): string =>
  told !== undefined && told.turn > model.heard ? told.text : model.said || idle;

const stepped = (model: RackModel, message: Message): Update => {
  const only = (next: RackModel): Update => ({ model: next, events: [] });
  // The session hears the patch only when its cables change.
  const patched = (next: RackModel): Update => ({
    model: next,
    events: Bool.match(sameCables(next.cables, model.cables), {
      onTrue: (): ReadonlyArray<RackEvent> => [],
      onFalse: () => [RackEvent.Patch({ cables: next.cables })],
    }),
  });
  return RackMessage.match(message, {
    Plugged: ({ port, move }) => patched(patchedBy(model, moveOf(port, move))),
    Dropped: () => patched(patchedBy(model, PatchMove.Cancel())),
    Moved: ({ id, row, index }) =>
      Arrangement.$match(moveModule(model.rows, rackRoom, id, row, index), {
        Moved: ({ rows }) => ({
          model: { ...model, rows, layout: model.layout + 1 },
          events: [RackEvent.Arranged({ rows })],
        }),
        Refused: () => only(model),
      }),
    ModuleAdded: ({ id }) => added(model, id),
    ModuleRemoved: ({ id }) => removed(model, id),
    // The session puts back its own half: the pictures, the knobs and the presets.
    Disco: ({ move }) => ({ model, events: [RackEvent.Disco({ move })] }),
    ResetRack: () => ({
      model: {
        ...firstRack,
        fileOver: model.fileOver,
        lists: model.lists,
        layout: model.layout + 1,
        said: "Reset the rack: every module in its first place, nothing patched.",
        spoke: model.spoke + 1,
      },
      events: [RackEvent.Reset()],
    }),
    Unpatched: ({ from, to }) =>
      patched({
        ...model,
        cables: model.cables.filter((cable) => cable.from !== from || cable.to !== to),
        said: `Unpatched ${labelOf(from)} from ${labelOf(to)}.`,
        spoke: model.spoke + 1,
      }),
    Mixed: ({ value }) => ({
      model: { ...model, mix: value },
      events: [RackEvent.Mix({ value })],
    }),
    Blended: ({ value }) => blendChosen(model, value),
    Tuned: ({ value }) => tvChosen(model, value),
    ListsToggled: () => listsTo(model, !model.lists),
    ListsShut: () => listsTo(model, false),
    Deepened: ({ value }) => ({
      model: { ...model, depth: value },
      events: [RackEvent.Depth({ value })],
    }),
    Rated: ({ value }) => rateChosen(model, value),
    Shaped: ({ value }) => shapeChosen(model, value),
    FileEntered: ({ target }) => only({ ...model, fileOver: target }),
    // A leave from somewhere the file has already left changes nothing.
    FileLeft: ({ target }) =>
      only(
        Bool.match(model.fileOver === target, {
          onTrue: () => ({ ...model, fileOver: null }),
          onFalse: () => model,
        }),
      ),
    FileDropped: ({ module, files }) => dropped({ ...model, fileOver: null }, module, files),
    Sized: ({ width }) => only({ ...model, width }),
    Transport: ({ action }) => ({ model, events: [RackEvent.Transport({ action })] }),
    NothingToPlay: () => ({
      model: { ...model, said: nothingToPlay, spoke: model.spoke + 1 },
      events: [RackEvent.Transport({ action: "Resume", answered: true })],
    }),
    Seek: ({ position }) => ({ model, events: [RackEvent.Seek({ position })] }),
    // A file chosen at a module's slot is taken or refused as one dropped there is.
    TrackChosen: ({ files }) => dropped(model, "track", files),
    PresetChosen: ({ milk, files }) => dropped(model, milkId(milk), files),
    ProgramChosen: ({ milk, index }) => dropped(model, milkId(milk), programFile(index)),
  });
};

// A module taken out takes its cables with it, and any held from it; its defaults give
// nothing. One put back comes in unpatched, wherever there is room, or says why not.
const arranged = (
  model: RackModel,
  made: Arrangement,
  said: (rows: RackModel["rows"]) => string,
): Update =>
  Arrangement.$match(made, {
    Refused: ({ reason }): Update => ({
      model: { ...model, said: reason, spoke: model.spoke + 1 },
      events: [],
    }),
    Moved: ({ rows }): Update => {
      const there = portsIn(rows);
      const cables = model.cables.filter((cable) => there(cable.from) && there(cable.to));
      const holding = Option.getOrNull(Option.filter(Option.fromNullOr(model.holding), there));
      const next = {
        ...model,
        rows,
        cables,
        holding,
        layout: model.layout + 1,
        said: said(rows),
        spoke: model.spoke + 1,
      };
      const patch = Arr.filter(
        [RackEvent.Patch({ cables })],
        () => !sameCables(cables, model.cables),
      );
      return { model: next, events: [RackEvent.Arranged({ rows }), ...patch] };
    },
  });
const nameOf = (id: string) => rackShelf.find((spec) => spec.id === id)?.label ?? id;
const cableCount = (count: number) =>
  Bool.match(count === 0, {
    onTrue: () => "",
    onFalse: () =>
      `, and its ${count} ${Bool.match(count === 1, { onTrue: () => "cable", onFalse: () => "cables" })}`,
  });
// The modules the rack cannot do without: the Track, the Mix and the Outputs stay in.
const stays = (id: string) => rackShelf.some((spec) => spec.id === id && spec.fixed === true);
const removed = (model: RackModel, id: string): Update =>
  Bool.match(stays(id), {
    onTrue: (): Update => ({
      model: { ...model, said: `${nameOf(id)} stays in the rack.`, spoke: model.spoke + 1 },
      events: [],
    }),
    onFalse: () => removedFree(model, id),
  });
const removedFree = (model: RackModel, id: string): Update => {
  const ports = rackShelf.find((spec) => spec.id === id)?.ports ?? [];
  const lost = model.cables.filter(
    (cable) => ports.includes(cable.from) || ports.includes(cable.to),
  );
  return arranged(
    model,
    removeModule(model.rows, id),
    () => `Removed ${nameOf(id)}${cableCount(lost.length)}.`,
  );
};
const added = (model: RackModel, id: string): Update =>
  Option.match(
    Arr.findFirst(rackShelf, (spec) => spec.id === id),
    {
      onNone: () => ({ model, events: [] }),
      onSome: (spec) =>
        arranged(
          model,
          addModule(model.rows, rackRoom, { id: spec.id, label: spec.label, width: spec.width }),
          () => `Added ${spec.label}.`,
        ),
    },
  );

// The Beat's rate and shape go to the session together, as the program takes them.
const beaten = (model: RackModel): Update => ({
  model,
  events: [RackEvent.Beat({ rate: model.rate, shape: model.shape })],
});
// A selector only offers its own options; anything else changes nothing.
const among = <A extends string>(options: ReadonlyArray<A>, value: string) =>
  Option.fromUndefinedOr(options.find((option) => option === value));
const listsTo = (model: RackModel, open: boolean): Update =>
  Bool.match(open === model.lists, {
    onTrue: () => ({ model, events: [] }),
    onFalse: () => ({ model: { ...model, lists: open }, events: [RackEvent.Lists({ open })] }),
  });
const tvChosen = (model: RackModel, value: string): Update =>
  Option.match(among(tvChoices, value), {
    onNone: () => ({ model, events: [] }),
    onSome: (choice) => ({ model: { ...model, tv: choice }, events: [RackEvent.Tv({ choice })] }),
  });
const blendChosen = (model: RackModel, value: string): Update =>
  Option.match(among(blends, value), {
    onNone: () => ({ model, events: [] }),
    onSome: (mode) => ({ model: { ...model, blend: mode }, events: [RackEvent.Blend({ mode })] }),
  });
const rateChosen = (model: RackModel, value: string): Update =>
  Option.match(among(beatRates, value), {
    onNone: () => ({ model, events: [] }),
    onSome: (rate) => beaten({ ...model, rate }),
  });
const shapeChosen = (model: RackModel, value: string): Update =>
  Option.match(among(beatShapes, value), {
    onNone: () => ({ model, events: [] }),
    onSome: (shape) => beaten({ ...model, shape }),
  });

// A file let go over a module goes to it if it is the kind it takes; any other is refused
// there, in words, and nothing is loaded.
const dropped = (model: RackModel, module: string, files: ReadonlyArray<File>): Update => {
  const spec = specs.find((each) => each.id === module);
  const file = files.find((each) => fits(module, each));
  const taken = Option.fromUndefinedOr(file).pipe(
    Option.flatMap((it) =>
      Bool.match(module === "track", {
        onTrue: () => Option.some<RackEvent>(RackEvent.Track({ files: [it] })),
        onFalse: () =>
          Option.map(milkOfModule(module), (milk): RackEvent =>
            RackEvent.Preset({ milk, files: [it] }),
          ),
      }),
    ),
  );
  return Option.match(
    Option.filter(taken, () => spec !== undefined),
    {
      onNone: () => ({
        model: {
          ...model,
          said: `${spec?.label ?? "That module"} takes ${takes(module).what}. ${
            files.map((each) => each.name).join(", ") || "That"
          } is not one.`,
          spoke: model.spoke + 1,
        },
        events: [],
      }),
      onSome: (event) => ({ model, events: [event] }),
    },
  );
};

// LAYOUT

const unit = (count: number) => `calc(${count} * ${rackUnit})`;
// On a desktop the view is one pane of glass: the rack down the left, as tall as the room
// allows, and the screens beside it, over a bar with the rack's status line and the key to
// its lists' drawer. The rack's unit is its width over its room, so its width is set from
// the height it may have: two rows of 3U, 26.25 units each. Both columns take their sizes
// from containers: the view's host, sized by the page, and the screens' own column.
const wide = When.media("(min-width: 1100px) and (min-height: 640px)");
const rackTall = (2 * 133.35) / 5.08;
// A phone held upright: the rack is its narrowest, and its panels their shortest.
const phone = When.media("(max-width: 520px)");
// The narrowest phones. A rack is hardware, and below the width it has on a phone 360
// wide its keys, sockets and legends, which have sizes a finger and an eye need, no longer
// fit their panels. So there the view gives its own margin up to the rack, as far as it
// has to: the rack is no narrower than that for as long as the view has the room.
const narrow = When.media("(max-width: 360px)");
const rackLeast = "312px";
// A share of the view's own width, which is what a padding's percentage is taken of.
const spare = `clamp(0px, calc((100% - ${rackLeast}) / 2), 12px)`;
// One column the window's width, which a long status line never holds open.
const page = Style.make({
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr)",
  gap: "18px",
  padding: "12px",
}).pipe(
  Style.when(narrow, { paddingLeft: spare, paddingRight: spare }),
  // On a desktop, one case: the rack, scaled to the height, and the screens' bays beside
  // it, touching, so each row's rails run on from the modules across the screens.
  Style.when(wide, {
    height: "100cqh",
    padding: "0",
    gap: "0",
    gridTemplateColumns: `min(calc(100cqh * ${rackRoom} / ${rackTall}), 56cqw) minmax(0, 1fr)`,
    gridTemplateRows: "auto",
    alignContent: "start",
  }),
);
// Two bays in the rack's case, Main's over the monitors'. On a desktop they are the rack's
// height together, half each, beside its two rows; the wall gives the row no height of its
// own, so the rack sets it.
const wall = Style.make({ display: "grid", gridTemplateColumns: "minmax(0, 1fr)" }).pipe(
  Style.when(wide, {
    gridColumn: "2",
    gridRow: "1",
    alignSelf: "stretch",
    // Sized by its row and not its contents; unlike a container it holds nothing fixed.
    contain: "size",
    gridTemplateRows: "minmax(0, 1fr) minmax(0, 1fr)",
  }),
);
// What a bay holds fills its plate, and on a desktop is what its screens are measured by.
const holder = Style.make({
  display: "grid",
  // One column the plate's width, which a long status line never holds open.
  gridTemplateColumns: "minmax(0, 1fr)",
  justifyItems: "center",
  alignContent: "center",
  gap: "10px",
  width: "100%",
  padding: "8px 0",
}).pipe(Style.when(wide, { height: "100%", padding: "0", containerType: "size", minHeight: "0" }));
// On a desktop each screen fills its bay, edge to edge within the plate, as a monitor built
// into the rack: the pictures draw at whatever shape their glass is. Main over its plate;
// the monitors side by side over the status line.
const holdsMain = Style.make({}).pipe(
  Style.when(wide, {
    gridTemplateRows: "minmax(0, 1fr)",
    alignContent: "stretch",
    justifyItems: "stretch",
  }),
);
const holdsMonitors = Style.make({}).pipe(
  Style.when(wide, {
    gridTemplateRows: "minmax(0, 1fr) auto",
    alignContent: "stretch",
    justifyItems: "stretch",
  }),
);
const filling = Style.make({}).pipe(
  Style.when(wide, {
    width: "100%",
    height: "100%",
    minHeight: "0",
    gridTemplateRows: "minmax(0, 1fr) auto",
  }),
);
const fillingGlass = Style.make({}).pipe(Style.when(wide, { aspectRatio: "auto", height: "100%" }));
// In Disco a holder holds no size of its own, so Main's glass can fill the window.
const unmeasured = Style.make({}).pipe(Style.when(wide, { containerType: "normal" }));
const mainCell = Style.make({ width: "100%" });
const monitorCell = Style.make({});
const monitorColumn = Style.make({
  display: "grid",
  gap: "12px",
  width: "100%",
  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
}).pipe(Style.when(wide, { height: "100%", minHeight: "0", gap: "14px" }));
// Under the monitors: what the rack just did, and the key to its lists.
const bar = Style.make({ display: "flex", alignItems: "center", gap: "14px", width: "100%" });
const barStatus = Style.make({ flex: "1", minWidth: "0" });
const listsKey = Style.make({ display: "block", width: "52px", height: "38px" });
const drawerHead = Style.make({ display: "flex", alignItems: "center", gap: "12px" });
const drawerTitle = Style.make({ margin: "0", flex: "1", fontSize: "15px", fontWeight: "600" });
const screenCell = Style.make({ display: "grid", gap: "6px" });
const plateBox = Style.make({ justifySelf: "center" });
const glass = Style.make({
  position: "relative",
  aspectRatio: "16 / 9",
  width: "100%",
  overflow: "hidden",
  borderRadius: "8px",
  background: "#000",
});
const fill = Style.make({ position: "absolute", inset: "0" });
const away = Style.make({ display: "none" });
const discoGlass = Style.make({
  position: "fixed",
  inset: "0",
  zIndex: "20",
  width: "100%",
  height: "100%",
  aspectRatio: "auto",
  borderRadius: "0",
});
// Above the canvas, which is lifted to 1 as it is attached.
const overlay = Style.make({
  position: "absolute",
  inset: "0",
  zIndex: "2",
  display: "grid",
  gridTemplateRows: "auto 1fr auto",
  pointerEvents: "none",
});
const discoBar = Style.make({
  display: "flex",
  justifyContent: "flex-end",
  gap: "8px",
  padding: "16px",
  background: "linear-gradient(#050706ab, transparent)",
});
const bareBar = Style.make({ background: "transparent" });
// Hidden, the bar keeps only its key, with no shade behind it.
const barIn = (disco: DiscoState) =>
  Bool.match(disco === "Hidden", { onTrue: () => [discoBar, bareBar], onFalse: () => [discoBar] });
// On a phone's small rack the key is smaller, so the sockets under it stay above the rail.
const discoKey = Style.make({ display: "block", width: "56px", height: "40px" }).pipe(
  Style.when(phone, { width: "38px", height: "20px" }),
);
const discoKeyWide = Style.make({
  display: "block",
  width: "96px",
  height: "44px",
  pointerEvents: "auto",
});
const dock = Style.make({
  gridRow: "3",
  justifySelf: "center",
  display: "flex",
  alignItems: "end",
  gap: "32px",
  margin: "0 0 24px",
  padding: "14px 24px",
  borderRadius: "14px",
  border: "1px solid #ffffff38",
  background: "linear-gradient(115deg, #202625f2, #111514f2 55%, #211f1cf5)",
  boxShadow: "0 8px 32px #0009",
  pointerEvents: "auto",
});
// The stage is the rack, which takes a dragged file to know one is over it. On a desktop
// the rack takes its place in the page's grid.
// Its one column is the stage's width, never the rack's: the rack's width sets its unit,
// so the rack must not hold its column open at the width the unit last gave it.
const stage = Style.make({
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr)",
  minWidth: "0",
}).pipe(Style.when(wide, { gridColumn: "1", gridRow: "1", alignSelf: "start" }));
const heading = Style.make({ margin: "0", fontSize: "14px", fontWeight: "600" });
// A module's face: its controls from the top, its sockets at the foot. What room a tall
// panel has to spare is shared out between them, not left in one bare stretch.
const face = Style.make({
  display: "flex",
  flexDirection: "column",
  justifyContent: "space-between",
  gap: unit(0.8),
  flex: "1",
  // Held to the panel, so a short panel squeezes what can give rather than spilling over.
  minHeight: "0",
}).pipe(Style.when(phone, { gap: unit(0.4) }));
// The waveform gives way first where a panel is short, and grows a little where it is tall.
// It gives way no further than the bar's own least height, which a finger needs: a box
// shorter than that would leave the bar lying over the keys under it.
const waveBox = Style.make({ flex: "1 1 64px", minHeight: "24px", maxHeight: "96px" });
const row = Style.make({
  display: "flex",
  flexWrap: "wrap",
  justifyContent: "center",
  alignItems: "center",
  gap: unit(0.5),
});
// A socket that wraps to a line of its own keeps room above it for the mark of its default.
const jacks = row.pipe(
  Style.merge(Style.make({ gap: `${unit(1.2)} ${unit(0.5)}` })),
  // A phone's face packs its controls close: the first line of sockets keeps the room its
  // marks are printed in, clear of the legend over them.
  Style.when(phone, { paddingTop: unit(0.4) }),
);
// Four sockets abreast, as the Mix has them, are more than a phone's panel can space as
// the others are: each takes a press 24px across, however small it is drawn, and so they
// stand there on an even pitch of no less, which no two presses share. The row is centred
// on the panel and may reach past the face's margin to keep it.
const jacksAbreast = jacks.pipe(
  Style.when(phone, {
    display: "grid",
    gridAutoFlow: "column",
    gridAutoColumns: "minmax(24px, 1fr)",
    columnGap: "0",
    justifyContent: "center",
  }),
);
// A line of sockets with stacked marks over it keeps the room the second line of a mark
// takes, so the mark stands clear of the legend above it.
const stackedRoom = Style.make({ paddingTop: unit(0.8) }).pipe(
  Style.when(phone, { paddingTop: unit(1.5) }),
);
const jackRows = (sockets: ReadonlyArray<Jack>) => [
  sockets.length >= 4 ? jacksAbreast : jacks,
  ...(sockets.some((socket) => socket.mark === "Stacked") ? [stackedRoom] : []),
];
const control = Style.make({ display: "grid", justifyItems: "center", gap: unit(0.25) });
const jackBox = Style.make({ width: unit(2.2), position: "relative" });
// A phone's short panel pays for the waveform's height with a smaller sleeve, and with
// slimmer meters below.
const sleeveBox = Style.make({ width: unit(3.6), flex: "none" }).pipe(
  Style.when(phone, { width: unit(2.9) }),
);
// What is playing: the track's sleeve, and its title on the line beside it. The title's
// line measures itself, so it has no width but what it is given: all the sleeve leaves.
const nowRow = Style.make({ display: "flex", alignItems: "center", gap: unit(0.6) });
// It is printed at the panel's scale, and no smaller than can be read.
const titleBox = Style.make({
  flex: "1 1 0",
  minWidth: "0",
  fontFamily: "system-ui, sans-serif",
  fontSize: `max(10px, ${unit(0.95)})`,
  fontWeight: "600",
  lineHeight: "1.25",
});
const keyBox = Style.make({ width: unit(3) });
const slotBox = Style.make({ width: "100%" });
// A container, so the memory can tell a panel too narrow for its display.
const programBox = Style.make({
  width: "100%",
  marginTop: unit(0.6),
  containerType: "inline-size",
});
// With two skip keys and their number in place of ten: the keys are as tall as a finger
// needs and no taller, to leave the Milk's sockets their room below.
const skipBox = Style.make({ marginTop: "0", marginBottom: unit(0.5) });
const skipTall = "24px";
const programDress = (keys: "Ten" | "Skip") =>
  keys === "Skip" ? [programBox, skipBox, Var.bind(programSkipSize, skipTall)] : [programBox];
// The name a slot holds, as loaded or going in, if it says.
const heldName = (status: SlotStatus) =>
  status._tag === "Loaded" ? status.name : status._tag === "Reading" ? status.name : undefined;
// Never narrower than its lamp, which a small rack would otherwise let sit on its legend.
const lampBox = Style.make({ width: unit(0.8), minWidth: "max-content", flex: "none" });
const selectorBox = Style.make({ width: unit(4.6) });
// A phone's short panel has a slightly smaller knob, set closer under the selector, so
// the selector's highest position is printed clear of the legend over it.
const knobBox = Style.make({ width: unit(2.4) }).pipe(Style.when(phone, { width: unit(2.1) }));
const stacked = Style.make({ display: "grid", justifyItems: "center", gap: unit(0.5) }).pipe(
  Style.when(phone, { gap: unit(0.35) }),
);
// Each meter is given its height, so its lamps fill it; in forced colours, where each lamp
// gains an edge, the meter stays the same size and moves nothing below it.
const meterRow = `clamp(5px, ${unit(1.2)}, 12px)`;
const meterRowPhone = `clamp(5px, ${unit(0.9)}, 12px)`;
const meters = Style.make({
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr)",
  gridTemplateRows: `${meterRow} auto ${meterRow}`,
  gap: unit(0.2),
  width: "100%",
}).pipe(Style.when(phone, { gridTemplateRows: `repeat(2, ${meterRowPhone})` }));
// The meters' scale, printed between them. A phone's panel has no room for it.
const meterScale = Style.make({ fontSize: unit(1.1), minWidth: "0", paddingRight: "6px" }).pipe(
  Style.when(phone, { display: "none" }),
);
// The Beat's tempo, on a display the width of its two selectors.
const tempoBox = Style.make({ width: unit(9), maxWidth: "100%", alignSelf: "center" });
// Printed just above the socket, so it moves nothing on the panel.
const normalRow = Style.make({
  position: "absolute",
  bottom: "100%",
  left: "50%",
  translate: "-50% 0",
  display: "flex",
  alignItems: "center",
  gap: unit(0.15),
  whiteSpace: "nowrap",
  pointerEvents: "none",
});
// Set closer on a phone, where two sockets side by side leave their marks no room to spare.
const normalCode = Style.make({ fontSize: unit(0.55), letterSpacing: "0.1em" }).pipe(
  Style.when(phone, { letterSpacing: "0" }),
);
// The code over its arrow, the arrow next to the socket: no wider than the code alone.
const normalStacked = Style.make({ flexDirection: "column-reverse", gap: unit(0.1) });
const normalDress = (mark: Jack["mark"]) =>
  mark === "Stacked" ? [normalRow, normalStacked] : [normalRow];
const normalAcross = Style.make({ width: unit(0.8), height: unit(0.45) });
const normalDown = Style.make({ width: unit(0.45), height: unit(0.8) });
const normalBoxes = { Right: normalAcross, Left: normalAcross, Down: normalDown, Up: normalDown };

// VIEW

type View = Html.H<Message>;

const transportFaces: Readonly<
  Record<TransportAction, { readonly icon: IconName; readonly ring: string }>
> = {
  Reset: { icon: "return", ring: "#8fa3ad" },
  Pause: { icon: "pause", ring: "#f4cc56" },
  Resume: { icon: "play", ring: "#8fe08a" },
  Step: { icon: "step", ring: "#8fa3ad" },
};
/** What the rack says when Play is pressed with no track to play. */
export const nothingToPlay =
  "No track to play: load an MP3 with the Track module's Load track, or drop one on it.";
// With a track loaded the key plays it. With none it resumes the pictures alone, and the
// rack says why nothing is heard.
const pressed = (action: TransportAction, title: string) =>
  Bool.match(action === "Resume" && title === "", {
    onTrue: () => RackMessage.NothingToPlay(),
    onFalse: () => RackMessage.Transport({ action }),
  });
const keyLabel = (action: TransportAction, title: string) =>
  Bool.match(action === "Resume" && title !== "", {
    onTrue: () => "Play",
    onFalse: () => action,
  });
const keyLit = (action: TransportAction, playing: boolean) =>
  Match.value(action).pipe(
    Match.when("Resume", () => playing),
    Match.when("Pause", () => !playing),
    Match.orElse(() => false),
  );

// The screens: Main large, the monitors beside it. Each holds a slot the session puts its
// canvas in, and shows NoSignal over it while nothing reaches it.
// In Disco, Main's glass fills the window (and the screen, if fullscreen is allowed), with
// its controls over it; the rest of the Rack is put away. The glass keeps its place in the
// page, so the canvas in its slot is never moved.
const discoOn = (disco: DiscoState) => disco !== "Off";
const glassIn = (screen: Screen, disco: DiscoState) =>
  Bool.match(screen === "Main" && discoOn(disco), {
    onTrue: () => [glass, fillingGlass, discoGlass],
    onFalse: () => [glass, fillingGlass],
  });
const putAway = (disco: DiscoState) =>
  Bool.match(discoOn(disco), { onTrue: () => [away], onFalse: () => [] });
const overMain = (h: View, screen: Screen, model: RackModel, disco: DiscoState) =>
  screen === "Main" && discoOn(disco) && discoOverlay(h, model, disco);
// A screen switched to a television sits in its cabinet; the others behind glass.
const kindOf = (tv: TvChoice, screen: Screen) =>
  Bool.match(isTv(tv, screen), {
    onTrue: () => "Cathode" as const,
    onFalse: () => "Glazed" as const,
  });
// Escape shuts the drawer from anywhere in it.
const shutOn = (key: string) =>
  Match.value(key).pipe(
    Match.when("Escape", () => RackMessage.ListsShut()),
    Match.orElse(() => undefined),
  );
const cellOf = (screen: Screen) =>
  Bool.match(screen === "Main", { onTrue: () => [mainCell], onFalse: () => [monitorCell] });
const measuredIn = (disco: DiscoState) =>
  Bool.match(discoOn(disco), { onTrue: () => [unmeasured], onFalse: () => [] });
const screenOf = (h: View, screen: Screen, shown: boolean, model: RackModel, disco: DiscoState) =>
  h.div
    .key(screen)
    .pipe(css(screenCell, ...cellOf(screen), filling))
    .children(
      Bezel(h, { kind: kindOf(model.tv, screen), lit: shown }).children(
        h.div
          .pipe(css(...glassIn(screen, disco)))
          .attr("data-screen", screen)
          .attr("data-disco", screen === "Main" ? disco : "Off")
          .children(
            h.div.key("slot").pipe(css(fill)).attr("data-screen-slot", screen).children(),
            !shown &&
              h.div
                .key("none")
                .pipe(css(fill))
                .children(NoSignal(h, { name: screen })),
            overMain(h, screen, model, disco),
          ),
      ),
      h.div
        .key("plate")
        .pipe(css(plateBox, ...putAway(disco)))
        .children(Plate(h, { text: screen })),
    );

// What the rack or the page just did, and the key to its lists' drawer.
const barOf = (h: View, model: RackModel, disco: DiscoState, told: Told | undefined) =>
  h.div
    .key("bar")
    .pipe(css(bar, ...putAway(disco)))
    .children(
      // Printed beside it, so the display reads as one while it has nothing to say.
      Legend(h, "Status", { size: "Small" }),
      h.div
        .key("status")
        .pipe(css(barStatus))
        .attr("data-rack-status", "")
        .children(StatusLine(h, { text: rackLine(model, told) })),
      h.span
        .key("lists-key")
        .pipe(css(listsKey))
        .attr("data-lists-key", "")
        .children(
          PushButton(h, {
            key: "lists-key",
            props: {
              label: "Patch and modules",
              legend: "",
              icon: "lists",
              shape: "Key",
              ring: "#a4d89e",
              lit: model.lists,
              hint: "Patch and modules",
            },
            onEmit: {
              Pressed: () => undefined,
              Released: () => RackMessage.ListsToggled(),
            },
          }),
        ),
    );

const dropStateOf = (model: RackModel, module: string): DropState =>
  Match.value(model.fileOver).pipe(
    Match.when(module, () => "Over" as const),
    Match.when(null, () => "Hidden" as const),
    Match.orElse(() => "Ready" as const),
  );

const placeIn = (rows: RackModel["rows"], id: string): RackPlace => {
  const at = rows.findIndex((each) => each.some((module) => module.id === id));
  return { row: at, index: rows[at]?.findIndex((module) => module.id === id) ?? 0 };
};

// The default a socket takes, if its source is in the rack and no cable is in it.
const normalInto = (port: string, model: RackModel) =>
  normalsInForce(normalsIn(model.rows), model.cables).find((normal) => normal.to === port);

// Printed above a socket taking its default: a short line pointing in from the module the
// default comes from, and that module's code. It turns as the modules are moved.
const normalMark = (h: View, model: RackModel, from: string, to: string, mark: Jack["mark"]) => {
  const source = moduleOf(from)!;
  const socket = moduleOf(to)!;
  const direction = normalTowards(placeIn(model.rows, source.id), placeIn(model.rows, socket.id));
  return h.div
    .key("normal")
    .attr("data-normal-from", source.id)
    .attr("data-normal-mark", mark)
    .pipe(css(...normalDress(mark)))
    .children(
      Normal(h, { direction }).pipe(css(normalBoxes[direction])),
      Legend(h, source.code, { size: "Small" }).pipe(css(normalCode)),
    );
};

// The Beat's socket shows what it puts out, as a control socket's lamp does.
const levelOf = (port: string, props: RackProps) =>
  Bool.match(port === "beat-out", {
    onTrue: () => ({ level: props.beatLevel }),
    onFalse: () => ({}),
  });

const joinedTo = (id: string, cables: RackModel["cables"]) =>
  cables.flatMap((cable) =>
    [
      [cable.from, cable.to],
      [cable.to, cable.from],
    ]
      .filter(([here]) => here === id)
      .map(([, there]) => labelOf(there!)),
  );

const heldProps = (model: RackModel) =>
  Option.match(
    Option.flatMap(Option.fromNullOr(model.holding), (id) => Option.fromUndefinedOr(portNamed(id))),
    {
      onNone: () => ({}),
      onSome: (port: PortInfo) => ({
        held: { id: port.id, direction: port.direction, kind: port.kind ?? "Audio" },
      }),
    },
  );

const jackOf = (h: View, model: RackModel, props: RackProps, jack: Jack) => {
  const port = portNamed(jack.port)!;
  const kind = port.kind ?? "Audio";
  const normal = normalInto(jack.port, model);
  const plugs = model.cables
    .filter((cable) => cable.from === jack.port || cable.to === jack.port)
    .map(() => signalColours[kind]);
  return h.div
    .key(jack.port)
    .pipe(css(control))
    .children(
      h.div.pipe(css(jackBox)).children(
        Port(h, {
          key: jack.port,
          props: {
            id: jack.port,
            label: port.label,
            direction: port.direction,
            kind,
            joined: joinedTo(jack.port, model.cables),
            plugs: [...plugs, ...[signalColours[kind]].filter(() => model.holding === jack.port)],
            ...(normal ? { normal: labelOf(normal.from) } : {}),
            ...levelOf(jack.port, props),
            ...heldProps(model),
          },
          onEmit: (event) => RackMessage.Plugged({ port: jack.port, move: event._tag }),
        }),
        normal && normalMark(h, model, normal.from, normal.to, jack.mark),
      ),
      Legend(h, jack.legend, { size: "Small" }),
    );
};

const trackFace = (h: View, props: RackProps) => [
  h.div
    .key("now")
    .pipe(css(nowRow))
    .children(
      h.div.pipe(css(sleeveBox)).children(
        Sleeve(h, {
          key: "sleeve",
          props: { label: "Track artwork", layout: "Cover", status: props.sleeve },
          onEmit: () => undefined,
        }),
      ),
      h.div
        .attr("data-track-title", "")
        .pipe(css(titleBox))
        .children(Ticker(h, { text: props.title || "No track loaded" })),
    ),
  h.div
    .key("disc")
    .pipe(css(slotBox))
    .children(
      Slot(h, {
        key: "disc",
        props: {
          label: "Load an MP3 into the Track",
          legend: "LOAD TRACK",
          media: "Disc",
          accept: [".mp3", "audio/mpeg"],
          status: props.disc,
          accent: "currentColor",
        },
        onEmit: ({ files }) => RackMessage.TrackChosen({ files }),
      }),
    ),
  h.div
    .key("wave")
    .pipe(css(waveBox))
    .children(
      Waveform(h, {
        key: "wave",
        props: {
          label: props.title ? "Track position" : "Track position, no track loaded",
          valueText: props.position,
          low: props.low,
          high: props.high,
          progress: props.progress,
          fill: true,
        },
        onEmit: ({ position }) => RackMessage.Seek({ position }),
      }),
    ),
  h.div
    .key("keys")
    .pipe(css(row))
    .attr("role", "group")
    .attr("aria-label", "Playback")
    .children(
      transportActions.map((action) =>
        h.div
          .key(action)
          .pipe(css(keyBox))
          .children(
            PushButton(h, {
              key: action,
              props: {
                label: keyLabel(action, props.title),
                legend: action,
                icon: transportFaces[action].icon,
                ring: transportFaces[action].ring,
                lit: keyLit(action, props.playing),
              },
              onEmit: {
                Pressed: () => pressed(action, props.title),
                Released: () => undefined,
              },
            }),
          ),
      ),
    ),
  h.div
    .key("meters")
    .pipe(css(meters))
    .children(
      Meter(h, { label: "Left", level: props.left, segments: 14, orientation: "Horizontal" }),
      h.div
        .key("scale")
        .pipe(css(meterScale))
        .children(MeterScale(h, { orientation: "Horizontal", marks: [-40, -20, -10, -6, 0] })),
      Meter(h, { label: "Right", level: props.right, segments: 14, orientation: "Horizontal" }),
    ),
];

// A Milk's panel is eight of the rack's units wide. Where that is too narrow for five
// program keys a finger can find, as on a phone, it has two keys that step through the
// memory and the number of the program in play over them. Unmeasured, it has its ten.
const milkUnits = 8;
const tenKeysFrom = 100;
export const milkKeys = (rackWidth: number): "Ten" | "Skip" =>
  rackWidth > 0 && (rackWidth / rackRoom) * milkUnits < tenKeysFrom ? "Skip" : "Ten";

const milkPrograms = (h: View, props: RackProps, milk: Milk, keys: "Ten" | "Skip") =>
  keys === "Skip"
    ? ProgramSkip(h, {
        key: `skip-${milk}`,
        props: {
          label: `Milk ${milk} programs`,
          names: programNames,
          selected: programIndex(heldName(props.presets[milk])),
          elsewhere: heldName(props.presets[milk]),
          figure: true,
        },
        onEmit: ({ index }) => RackMessage.ProgramChosen({ milk, index }),
      })
    : ProgramMemory(h, {
        key: `programs-${milk}`,
        props: {
          label: `Milk ${milk} programs`,
          names: programNames,
          selected: programIndex(heldName(props.presets[milk])),
          elsewhere: heldName(props.presets[milk]),
          columns: 5,
          // Small keys, lit when chosen, to leave the Milk's sockets their room.
          compact: true,
        },
        onEmit: ({ index }) => RackMessage.ProgramChosen({ milk, index }),
      });

const milkFace = (h: View, props: RackProps, milk: Milk, awake: boolean, rackWidth: number) => {
  const running = awake && props.running;
  return [
    h.div
      .key("state")
      .pipe(css(row))
      .children(
        h.span.pipe(css(lampBox)).children(
          Lamp(h, {
            kind: "Round",
            colour: "Green",
            level: Number(running),
            label: `Milk ${milk} ${running ? "running" : "asleep"}`,
          }),
        ),
        Legend(h, running ? "Running" : "Asleep", { size: "Small" }),
      ),
    h.div
      .key("cart")
      .pipe(css(slotBox))
      .children(
        // Keys are unique across the whole view, not per module: one cart for each Milk.
        Slot(h, {
          key: `cart-${milk}`,
          props: {
            label: `Load a preset into Milk ${milk}`,
            legend: "LOAD PRESET",
            media: "Cartridge",
            accept: [".milk"],
            status: props.presets[milk],
            accent: "currentColor",
          },
          onEmit: ({ files }) => RackMessage.PresetChosen({ milk, files }),
        }),
      ),
    h.div
      .key("programs")
      .pipe(css(...programDress(milkKeys(rackWidth))))
      .attr("data-keys", milkKeys(rackWidth))
      .children(milkPrograms(h, props, milk, milkKeys(rackWidth))),
  ];
};

// The Mix's fader is 130px long where its panel has the room. A fader's length is in
// pixels and the panel's width in units, so on a small rack, where the panel is narrower
// than that, the fader is as long as the panel's twelve units leave it: most of eleven,
// and never so short that its cap has no travel.
const mixLongest = 130;
const mixShortest = capLength + 40;
const mixUnits = 10.4;
export const mixLength = (rackWidth: number) =>
  rackWidth > 0
    ? Math.max(mixShortest, Math.min(mixLongest, Math.floor((rackWidth / rackRoom) * mixUnits)))
    : mixLongest;

const mixFace = (h: View, model: RackModel) => [
  h.div
    .key("fader")
    .pipe(css(control))
    .children(
      Fader(h, {
        key: "mix",
        props: {
          label: "Mix",
          valueText: `${Math.round((1 - model.mix) * 100)}% A, ${Math.round(model.mix * 100)}% B`,
          value: model.mix,
          min: 0,
          max: 1,
          rest: 0,
          taper: "Linear",
          orientation: "Horizontal",
          length: mixLength(model.width),
        },
        onEmit: ({ value }) => RackMessage.Mixed({ value }),
      }),
      Legend(h, "A · B", { size: "Small" }),
    ),
  // The blend above the depth, so the blend's longest name has the width of the panel.
  h.div
    .key("ways")
    .pipe(css(stacked))
    .children(
      h.div
        .key("blend")
        .pipe(css(control))
        .children(
          h.div.pipe(css(selectorBox)).children(
            Selector(h, {
              key: "blend",
              props: { label: "Blend", options: blends, value: model.blend, stagger: true },
              onEmit: ({ value }) => RackMessage.Blended({ value }),
            }),
          ),
          Legend(h, "Blend", { size: "Small" }),
        ),
      h.div
        .key("depth")
        .pipe(css(control))
        .children(
          h.div.pipe(css(knobBox)).children(
            Knob(h, {
              key: "depth",
              props: {
                label: "Fade depth",
                valueText: `${Math.round(model.depth * 100)}%`,
                value: model.depth,
                min: 0,
                max: 1,
                rest: 0,
                taper: "Linear",
              },
              onEmit: ({ value }) => RackMessage.Deepened({ value }),
            }),
          ),
          Legend(h, "Depth", { size: "Small" }),
        ),
    ),
];

// The width at which the Beat's one readout is full size.
const tempoFit = 132;
// Only a tempo's figures light the display: where the Player has dashes, it stays dark.
const tempoShown = (props: RackProps) =>
  Bool.match(props.beatFound && /^\d/.test(props.bpm), {
    onTrue: () => props.bpm,
    onFalse: () => "",
  });
// The Beat: a lamp on each beat, or why there is none, and how its output swings.
const beatFace = (h: View, model: RackModel, props: RackProps) => [
  h.div
    .key("state")
    .pipe(css(row))
    .children(
      h.span.pipe(css(lampBox)).children(
        Lamp(h, {
          kind: "Round",
          colour: "Amber",
          level: Number(props.beatFound && props.onBeat),
          label: props.beatFound ? "On the beat" : "No beat",
        }),
      ),
      Legend(h, props.beatFound ? "Tempo" : "No beat", { size: "Small" }),
    ),
  h.div
    .key("ways")
    .pipe(css(row))
    .children(
      h.div
        .key("rate")
        .pipe(css(control))
        .children(
          h.div.pipe(css(selectorBox)).children(
            Selector(h, {
              key: "rate",
              props: { label: "Rate", options: beatRates, value: model.rate, spread: 48 },
              onEmit: ({ value }) => RackMessage.Rated({ value }),
            }),
          ),
          Legend(h, "Rate", { size: "Small" }),
        ),
      h.div
        .key("shape")
        .pipe(css(control))
        .children(
          h.div.pipe(css(selectorBox)).children(
            Selector(h, {
              key: "shape",
              props: { label: "Shape", options: beatShapes, value: model.shape, spread: 45 },
              onEmit: ({ value }) => RackMessage.Shaped({ value }),
            }),
          ),
          Legend(h, "Shape", { size: "Small" }),
        ),
    ),
  // The tempo it follows, in the amber of its lamp; unlit where no beat was found.
  h.div
    .key("tempo")
    .pipe(css(tempoBox))
    .children(
      Lcd(h, {
        label: "Beat tempo",
        ink: lampPaint("Amber"),
        fit: tempoFit,
        readouts: [{ caption: "BPM", value: tempoShown(props), digits: 4 }],
      }),
    ),
];

// The Line in: a lamp lit while it listens, and a word for where it stands. The lamp's
// name, and the Rack's status line, say it in full.
const lineWord: Record<LineShown["state"], string> = {
  Off: "Off",
  Asking: "Asking",
  Live: "Live",
  Refused: "No input",
};
const lineFace = (h: View, props: RackProps) => [
  h.div
    .key("state")
    .pipe(css(row))
    .children(
      h.span.pipe(css(lampBox)).children(
        Lamp(h, {
          kind: "Round",
          colour: "Green",
          level: Number(props.line.state === "Live"),
          label: props.line.said,
        }),
      ),
      Legend(h, lineWord[props.line.state], { size: "Small" }),
    ),
];

// The Outputs: the key into Disco, which puts Main on the whole screen.
const outputsFace = (h: View, model: RackModel) => [
  h.div
    .key("tv")
    .pipe(css(control))
    .children(
      h.div.pipe(css(selectorBox)).children(
        Selector(h, {
          key: "tv",
          // Wider than the Blend: the two middle names both sit on the outer arc.
          props: { label: "TV", options: tvChoices, value: model.tv, stagger: true, spread: 60 },
          onEmit: ({ value }) => RackMessage.Tuned({ value }),
        }),
      ),
      Legend(h, "TV", { size: "Small" }),
    ),
  h.div
    .key("disco")
    .pipe(css(control))
    .children(
      h.span
        .pipe(css(discoKey))
        .attr("data-disco-enter", "")
        .children(
          PushButton(h, {
            key: "disco-enter",
            props: {
              label: "Disco: Main on the whole screen",
              legend: "",
              icon: "disco",
              shape: "Key",
              ring: "#a4d89e",
              lit: false,
              hint: "Disco",
            },
            onEmit: {
              Pressed: () => undefined,
              Released: () => RackMessage.Disco({ move: "Enter" }),
            },
          }),
        ),
      Legend(h, "Disco", { size: "Small" }),
    ),
];

// Over Main in Disco: the way back, a key to hide all this (H), and the Mix's fader and
// blend. Hidden, only the key stays.
const discoOverlay = (h: View, model: RackModel, disco: DiscoState) =>
  h.div
    .key("disco")
    .pipe(css(overlay))
    .children(
      h.div
        .key("bar")
        .pipe(css(...barIn(disco)))
        .children(
          disco === "Shown" &&
            h.span
              .key("leave")
              .pipe(css(discoKeyWide))
              .children(
                PushButton(h, {
                  key: "disco-leave",
                  props: {
                    label: "Leave Disco",
                    legend: "RACK",
                    shape: "Key",
                    ring: "#f2f4f8",
                    ink: "#ecefea",
                    lit: false,
                    hint: "Back to the rack (Escape)",
                  },
                  onEmit: {
                    Pressed: () => RackMessage.Disco({ move: "Leave" }),
                    Released: () => undefined,
                  },
                }),
              ),
          h.span
            .key("toggle")
            .attr("data-disco-toggle", "")
            .pipe(css(discoKeyWide))
            .children(
              PushButton(h, {
                key: "disco-toggle",
                props: {
                  label: disco === "Shown" ? "Hide controls" : "Show controls",
                  legend: disco === "Shown" ? "HIDE" : "SHOW",
                  shape: "Key",
                  ring: "#f2f4f8",
                  ink: "#ecefea",
                  lit: disco === "Shown",
                  discloses: { panel: "rack-disco-dock", open: disco === "Shown" },
                  hint: "Show or hide the controls (H)",
                  shortcut: "H",
                },
                onEmit: {
                  Pressed: () => RackMessage.Disco({ move: "Toggle" }),
                  Released: () => undefined,
                },
              }),
            ),
        ),
      disco === "Shown" &&
        h.section
          .key("dock")
          .attr("id", "rack-disco-dock")
          .attr("aria-label", "Disco controls")
          .pipe(css(dock))
          .children(
            h.div
              .key("fader")
              .pipe(css(control))
              .children(
                Fader(h, {
                  key: "disco-mix",
                  props: {
                    label: "Mix",
                    valueText: `${Math.round((1 - model.mix) * 100)}% A, ${Math.round(model.mix * 100)}% B`,
                    value: model.mix,
                    min: 0,
                    max: 1,
                    rest: 0,
                    taper: "Linear",
                    orientation: "Horizontal",
                    length: 160,
                  },
                  onEmit: ({ value }) => RackMessage.Mixed({ value }),
                }),
                Legend(h, "A · B", { size: "Small" }),
              ),
            h.div
              .key("blend")
              .pipe(css(control))
              .children(
                h.div.pipe(css(selectorBox)).children(
                  Selector(h, {
                    key: "disco-blend",
                    props: { label: "Blend", options: blends, value: model.blend, stagger: true },
                    onEmit: ({ value }) => RackMessage.Blended({ value }),
                  }),
                ),
                Legend(h, "Blend", { size: "Small" }),
              ),
          ),
    );

const faceOf =
  (h: View, model: RackModel, props: RackProps, awake: ReadonlyArray<Milk>) =>
  (module: RackModule, grip: Parameters<typeof SynthPanel<Message>>[1]["grip"]) => {
    const spec = specs.find((each) => each.id === module.id)!;
    const content = Match.value(spec.id).pipe(
      Match.when("track", () => trackFace(h, props)),
      Match.when("mix", () => mixFace(h, model)),
      Match.when("outputs", () => outputsFace(h, model)),
      Match.when("beat", () => beatFace(h, model, props)),
      Match.when("line", () => lineFace(h, props)),
      Match.orElse((id) =>
        Option.match(milkOfModule(id), {
          onNone: () => [],
          onSome: (milk) => milkFace(h, props, milk, awake.includes(milk), model.width),
        }),
      ),
    );
    const drop = Bool.match(spec.id === "track" || Option.isSome(milkOfModule(spec.id)), {
      onTrue: () => ({
        drop: {
          label: `Drop ${takes(spec.id).what}`,
          state: dropStateOf(model, spec.id),
          entered: RackMessage.FileEntered({ target: spec.id }),
          left: RackMessage.FileLeft({ target: spec.id }),
          dropped: (files: ReadonlyArray<File>) =>
            RackMessage.FileDropped({ module: spec.id, files }),
        },
      }),
      onFalse: () => ({}),
    });
    return SynthPanel(h, {
      title: spec.label,
      subtitle: spec.subtitle,
      width: module.width,
      colourway: spec.colourway,
      grip,
      ...drop,
    }).children(
      h.div
        .key("face")
        .pipe(css(face))
        .children(
          ...content,
          h.div
            .key("jacks")
            .pipe(css(...jackRows(spec.jacks)))
            .children(spec.jacks.map((jack) => jackOf(h, model, props, jack))),
        ),
    );
  };

// A cable dragged and let go over a port lands as a press on it would.
const fromCables = (event: CablesEvent): Message =>
  Match.value(event).pipe(
    Match.tag("Pressed", ({ port }) => RackMessage.Plugged({ port, move: "Pressed" })),
    Match.tag("Cancelled", () => RackMessage.Dropped()),
    Match.exhaustive,
  );

const overRack = "rack";

// The cable in hand, for the cables to draw from its port to the pointer.
const inHand = (model: RackModel) =>
  Option.match(Option.fromNullOr(model.holding), {
    onNone: () => ({}),
    onSome: (port) => ({ held: { port } }),
  });

export const RackView = Html.component({
  name: "Rack view",
  props: Props,
  model: Model,
  message: RackMessage,
  events: RackEvent,
}).make({
  init: ({ props }) => openingOn(props.opening),
  update: ($, message) => {
    const next = rackUpdate($.model, message, $.props.told);
    return $.set(next.model).emit(...next.events);
  },
  view: (h, model) => {
    const graph = rackGraph(model.cables, normalsIn(model.rows));
    const shown = (screen: Screen) => graph.screens[screen]._tag !== "Nothing";
    const disco = h.props.disco;
    return h.div.pipe(css(page)).children(
      h.div
        .key("screens")
        .pipe(css(wall))
        .attr("role", "group")
        .attr("aria-label", "Screens")
        .children(
          Bay(h, {
            label: "Main screen",
            finish: "Matte",
            contents: [
              h.div
                .key("holder")
                .pipe(css(holder, holdsMain, ...measuredIn(disco)))
                .children(screenOf(h, "Main", shown("Main"), model, disco)),
            ],
          }).key("main-bay"),
          Bay(h, {
            label: "Monitors",
            finish: "Matte",
            contents: [
              h.div
                .key("holder")
                .pipe(css(holder, holdsMonitors, ...measuredIn(disco)))
                .children(
                  h.div
                    .key("monitors")
                    .pipe(css(monitorColumn, ...putAway(disco)))
                    .children(
                      screens
                        .filter((screen) => screen !== "Main")
                        .map((screen) => screenOf(h, screen, shown(screen), model, disco)),
                    ),
                  barOf(h, model, disco, h.props.told),
                ),
            ],
          }).key("monitor-bay"),
        ),
      // The stage takes a dragged file only to know one is over the rack, so every module
      // that takes files shows where it could go.
      h.div
        .key("stage")
        .pipe(css(stage, ...putAway(h.props.disco)))
        // The stage is as wide as the rack: what is measured in pixels on a panel, a
        // fader's length, is fitted to it.
        .onMount(Measure().pipe(Mount.map((width) => RackMessage.Sized({ width }))))
        .dropTarget({ accepts: ["Files"], dropEffect: "copy" })
        .on("drop", () => RackMessage.FileLeft({ target: overRack }))
        .on("dragenter", () => RackMessage.FileEntered({ target: overRack }))
        .on("dragleave", () => RackMessage.FileLeft({ target: overRack }))
        .children(
          Rack(
            h,
            {
              rows: model.rows,
              room: rackRoom,
              label: "Rack",
              onMoved: (moved) => RackMessage.Moved(moved),
            },
            faceOf(h, model, h.props, graph.awake),
          ).children(
            Cables(h, {
              key: "cables",
              props: {
                cables: model.cables,
                layout: model.layout,
                ...inHand(model),
              },
              onEmit: fromCables,
            }),
          ),
        ),
      // The lists, kept to hand in a drawer so the rack and the screens have the room.
      Drawer(h, { open: model.lists, label: "Patch and modules" })
        .key("lists")
        .on("keydown", ({ key }) => shutOn(key))
        .children(
          h.div
            .key("head")
            .pipe(css(drawerHead))
            .children(
              h.h2.pipe(css(drawerTitle)).children("Patch and modules"),
              ListAction(h, {
                key: "shut",
                props: { label: "Close", hint: "Close the patch and module lists" },
                onEmit: () => RackMessage.ListsShut(),
              }),
            ),
          h.h3.pipe(css(heading)).children("Patch"),
          PatchList(h, {
            key: "patch",
            props: {
              cables: model.cables,
              ports: rackPorts.map((port) => ({
                id: port.id,
                label: port.label,
                kind: port.kind ?? "Audio",
              })),
              normals: normalsIn(model.rows),
            },
            onEmit: ({ from, to }) => RackMessage.Unpatched({ from, to }),
          }),
          h.h3.pipe(css(heading)).children("Modules"),
          ModuleList(h, {
            key: "modules",
            props: {
              modules: rackShelf.map(({ id, label, width, fixed }) => ({
                id,
                label,
                width,
                fixed,
              })),
              inRack: model.rows.flat().map((module) => module.id),
            },
            onEmit: (event) =>
              ModuleListEvent.match(event, {
                Added: ({ id }) => RackMessage.ModuleAdded({ id }),
                Removed: ({ id }) => RackMessage.ModuleRemoved({ id }),
              }),
          }),
          ListAction(h, {
            key: "reset",
            props: {
              label: "Reset rack",
              hint: "Every module back in its first place, nothing patched, default presets",
            },
            onEmit: () => RackMessage.ResetRack(),
          }),
        ),
    );
  },
});
