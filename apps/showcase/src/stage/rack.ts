import { UiSchema } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";
import { Style, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool, Match, Option, Schema } from "effect";
import {
  Arrangement,
  Cables,
  type CablesEvent,
  CableVisibility,
  EnvelopeCurve,
  filterName,
  idealResponse,
  Knob,
  Legend,
  addModule,
  ModuleList,
  moveModule,
  removeModule,
  Normal,
  normalTowards,
  PatchList,
  PatchMove,
  Port,
  Rack,
  rackUnit,
  ResponseCurve,
  Selector,
  StatusLine,
  SynthPanel,
  type FilterMode,
  type DropState,
  type RackModule,
  type RackPlace,
} from "@opsydyn/effect-knobs";

import { within } from "./decide";
import { KeyBank, keyRow, ToggleKey } from "./keys";
import {
  envelopeOf,
  filterOf,
  firstSettings,
  heldPort,
  joinedTo,
  moduleOf,
  modules,
  normalInto,
  normals,
  patchWith,
  plugsAt,
  ports,
  presetNames,
  presets,
  room,
  startRows,
  type Control,
  type Jack,
  type ModuleSpec,
  type Patch,
  type Preset,
} from "./voice";

// The rack story: a silent voice of six modules the user can patch and rearrange, with
// the patch read out beside it. Every part of the rack is the library's.

const ModuleSchema = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  width: Schema.Number,
});
const CableSchema = Schema.Struct({
  from: Schema.String,
  to: Schema.String,
  colour: Schema.String,
});
const modes = ["Low", "High", "Band"] as const;
const modeOf: Readonly<Record<(typeof modes)[number], FilterMode>> = {
  Low: "Lowpass",
  High: "Highpass",
  Band: "Bandpass",
};

const Model = Schema.Struct({
  rows: Schema.Array(Schema.Array(ModuleSchema)),
  patch: Schema.Struct({
    cables: Schema.Array(CableSchema),
    holding: Schema.UndefinedOr(Schema.String),
    colour: Schema.UndefinedOr(Schema.String),
    lifted: Schema.Boolean,
    next: Schema.Number,
    said: Schema.String,
  }),
  settings: Schema.Record(Schema.String, Schema.Number),
  mode: Schema.Literals(modes),
  preset: Schema.String,
  reduced: Schema.Boolean,
  seen: CableVisibility,
  // Where a dragged file is: over the rack, over one module by its id, or nowhere.
  fileOver: Schema.NullOr(Schema.String),
  // Bumped when the modules move, so the cables measure their ports again.
  layout: Schema.Number,
});
type Model = typeof Model.Type;

export const Message = UiSchema.TaggedEnum({
  Turned: { control: Schema.String, value: Schema.Number },
  Moded: { value: Schema.String },
  Plugged: { port: Schema.String, move: Schema.Literals(["Pressed", "Cancelled", "Unpatched"]) },
  Dropped: {},
  Moved: { id: Schema.String, row: Schema.Number, index: Schema.Number },
  Added: { id: Schema.String },
  Removed: { id: Schema.String },
  Unpatched: { from: Schema.String, to: Schema.String },
  Loaded: { preset: Schema.String },
  Stilled: {},
  Seen: { visibility: CableVisibility },
  FileEntered: { target: Schema.String },
  FileLeft: { target: Schema.String },
  FileDropped: { module: Schema.String, names: Schema.Array(Schema.String) },
});
type Message = typeof Message.Type;
type View = Html.H<Message>;

const labelOf = (id: string) => ports.find((port) => port.id === id)?.label ?? id;

const patched = (model: Model, patch: Patch): Model => ({
  ...model,
  patch: { ...patch, lifted: patch.lifted === true },
});

const pressed = (port: string, move: "Pressed" | "Cancelled" | "Unpatched") =>
  Match.value(move).pipe(
    Match.when("Pressed", () => PatchMove.Press({ port })),
    Match.when("Cancelled", () => PatchMove.Cancel()),
    Match.when("Unpatched", () => PatchMove.Unpatch({ port })),
    Match.exhaustive,
  );

// Whether the module a port is on is in the rack: a cable or default needs both ends there.
const inRack = (rows: Model["rows"], port: string) =>
  rows.some((row) => row.some((module) => module.id === moduleOf(port)?.id));
const bothIn = (rows: Model["rows"]) => (link: { readonly from: string; readonly to: string }) =>
  inRack(rows, link.from) && inRack(rows, link.to);

// A preset patches only the modules in the rack.
const loaded = (model: Model, preset: Preset): Model => {
  const cables = presets[preset].filter(bothIn(model.rows));
  return {
    ...model,
    preset,
    patch: {
      ...model.patch,
      cables,
      holding: undefined,
      colour: undefined,
      lifted: false,
      said: `Loaded the ${preset} patch: ${cables.length} cables.`,
    },
  };
};

// The default an input takes, if its source is in the rack.
const normalIn = (model: Model, id: string) =>
  Option.filter(Option.fromUndefinedOr(normalInto(id, model.patch.cables)), bothIn(model.rows));

const settled = (model: Model, made: Arrangement, said: (rows: Model["rows"]) => string) =>
  Arrangement.$match(made, {
    Moved: ({ rows }) => ({
      ...model,
      rows,
      layout: model.layout + 1,
      patch: {
        ...model.patch,
        cables: model.patch.cables.filter(bothIn(rows)),
        holding: undefined,
        colour: undefined,
        lifted: false,
        said: said(rows),
      },
    }),
    Refused: ({ reason }) => ({ ...model, patch: { ...model.patch, said: reason } }),
  });

const nameOf = (id: string) => modules.find((module) => module.id === id)?.label ?? id;
const cablesOn = (model: Model, id: string) =>
  model.patch.cables.filter(
    (cable) => moduleOf(cable.from)?.id === id || moduleOf(cable.to)?.id === id,
  ).length;

// A module taken out takes its cables with it; one put back comes in unpatched.
const removed = (model: Model, id: string): Model =>
  settled(
    model,
    removeModule(model.rows, id),
    () =>
      `Removed ${nameOf(id)}${Bool.match(cablesOn(model, id) === 0, {
        onTrue: () => "",
        onFalse: () => `, and its ${cablesOn(model, id)} cables`,
      })}.`,
  );
const added = (model: Model, id: string): Model =>
  Option.match(Option.fromUndefinedOr(modules.find((module) => module.id === id)), {
    onNone: () => model,
    onSome: (spec) =>
      settled(
        model,
        addModule(model.rows, room, { id: spec.id, label: spec.label, width: spec.width }),
        () => `Added ${spec.label}.`,
      ),
  });

const isPreset = (name: string): name is Preset =>
  (presetNames as ReadonlyArray<string>).includes(name);

// A module moved, if the row it goes to has room; the cables are laid out again.
const movedIn = (model: Model, id: string, row: number, index: number): Model =>
  Arrangement.$match(moveModule(model.rows, room, id, row, index), {
    Moved: ({ rows }) => ({ ...model, rows, layout: model.layout + 1 }),
    Refused: () => model,
  });

// A preset the patch keys offer; any other name leaves the patch as it is.
const chosen = (model: Model, preset: string): Model =>
  Option.match(Option.liftPredicate(preset, isPreset), {
    onNone: () => model,
    onSome: (named) => loaded(model, named),
  });

// A cable dragged and let go over a port lands as a press on it would.
const fromCables = (event: CablesEvent): Message =>
  Match.value(event).pipe(
    Match.tag("Pressed", ({ port }) => Message.Plugged({ port, move: "Pressed" })),
    Match.tag("Cancelled", () => Message.Dropped()),
    Match.exhaustive,
  );

// LAYOUT

const page = Style.make({ display: "grid", gap: "18px" });
const stage = Style.make({
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) minmax(220px, 280px)",
  alignItems: "start",
  gap: "24px",
}).pipe(Style.when(When.media("(max-width: 900px)"), { gridTemplateColumns: "minmax(0, 1fr)" }));
const side = Style.make({ display: "grid", gap: "12px", position: "sticky", top: "16px" });
const heading = Style.make({ margin: "0", fontSize: "14px", fontWeight: "600" });

const unit = (count: number) => `calc(${count} * ${rackUnit})`;
// What a module holds between its title strip and its bottom screws: its screen, its
// knobs in a grid, and its jacks along the bottom, as on hardware.
const face = Style.make({ display: "grid", alignContent: "start", gap: unit(1), flex: "1" });
// A screen is never wider than a 12-unit panel's, so a wider panel keeps its height for
// its controls.
const screenBox = Style.make({
  display: "block",
  width: `min(100%, ${unit(11.3)})`,
  justifySelf: "center",
});
const knobs = Style.make({
  display: "grid",
  justifyItems: "center",
  gap: `${unit(0.8)} ${unit(0.4)}`,
});
const control = Style.make({ display: "grid", justifyItems: "center", gap: unit(0.25) });
const knobBox = Style.make({ width: unit(3.4) });
// Wide enough that the switch's printed positions are as big as a panel's small print.
const switchBox = Style.make({ width: unit(6.4) });
const jacks = Style.make({
  display: "flex",
  flexWrap: "wrap",
  justifyContent: "center",
  gap: `${unit(0.6)} ${unit(0.5)}`,
  marginTop: "auto",
});
const jackBox = Style.make({ width: unit(2.2), position: "relative" });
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
const normalCode = Style.make({ fontSize: unit(0.55), letterSpacing: "0.1em" });
const normalAcross = Style.make({ width: unit(0.8), height: unit(0.45) });
const normalDown = Style.make({ width: unit(0.45), height: unit(0.8) });
const normalBoxes = { Right: normalAcross, Left: normalAcross, Down: normalDown, Up: normalDown };
// The knob grid's columns: the filter's middle one holds its mode switch, so is wider.
const columns: Readonly<Record<string, string>> = {
  osc: "minmax(0, 1fr)",
  vcf: "minmax(0, 1fr) minmax(0, 2fr) minmax(0, 1fr)",
  env: "repeat(2, minmax(0, 1fr))",
  lfo: "minmax(0, 1fr)",
  seq: "repeat(4, minmax(0, 1fr))",
  mix: "minmax(0, 1fr)",
};

const knobOf = (h: View, model: Model, spec: Control) =>
  h.div
    .key(spec.id)
    .pipe(css(control))
    .children(
      h.div.pipe(css(knobBox)).children(
        Knob(h, {
          key: spec.id,
          props: {
            label: spec.label,
            valueText: spec.text(model.settings[spec.id] ?? spec.rest),
            value: model.settings[spec.id] ?? spec.rest,
            min: spec.min,
            max: spec.max,
            rest: spec.rest,
            taper: spec.taper,
          },
          onEmit: ({ value }) => Message.Turned({ control: spec.id, value }),
        }),
      ),
      Legend(h, spec.legend, { size: "Small" }),
    );

const jackOf = (h: View, model: Model, spec: Jack) =>
  h.div
    .key(spec.id)
    .pipe(css(control))
    .children(
      h.div.pipe(css(jackBox)).children(
        Port(h, {
          key: spec.id,
          props: {
            id: spec.id,
            label: spec.label,
            direction: spec.direction,
            kind: spec.kind,
            ...normalProps(spec.id, model),
            joined: joinedTo(spec.id, model.patch.cables),
            plugs: plugsAt(spec.id, model.patch.cables, model.patch),
            ...heldProps(model),
          },
          onEmit: (event) => Message.Plugged({ port: spec.id, move: event._tag }),
        }),
        Option.match(normalIn(model, spec.id), {
          onNone: () => undefined,
          onSome: (normal) => normalMark(h, model, normal.from, normal.to),
        }),
      ),
      Legend(h, spec.legend, { size: "Small" }),
    );

// An input taking its default says which, as a screen reader names it.
const normalProps = (id: string, model: Model) =>
  Option.match(normalIn(model, id), {
    onNone: () => ({}),
    onSome: (normal) => ({ normal: labelOf(normal.from) }),
  });

// Where a module is in the rack, for a normalling line to point in from it.
const placeIn = (rows: Model["rows"], id: string): RackPlace => {
  const row = rows.findIndex((each) => each.some((module) => module.id === id));
  return { row, index: rows[row]?.findIndex((module) => module.id === id) ?? 0 };
};

// Printed under a normalled socket: a short line pointing in from the module its default
// comes from, and that module's name. It turns as the modules are moved.
const normalMark = (h: View, model: Model, from: string, to: string) => {
  const source = moduleOf(from)!;
  const socket = moduleOf(to)!;
  const direction = normalTowards(placeIn(model.rows, source.id), placeIn(model.rows, socket.id));
  return h.div
    .key("normal")
    .attr("data-normal-from", source.id)
    .pipe(css(normalRow))
    .children(
      Normal(h, { direction }).pipe(css(normalBoxes[direction])),
      // The module's short name, as a panel prints it: "SEQ".
      Legend(h, source.id, { size: "Small" }).pipe(css(normalCode)),
    );
};

// The held end, for each port: every port knows whether a cable is held, and where.
const heldProps = (model: Model) =>
  Option.match(Option.fromUndefinedOr(heldPort(model.patch)), {
    onNone: () => ({}),
    onSome: (held) => ({ held }),
  });

const modeSwitch = (h: View, model: Model) =>
  h.div
    .key("mode")
    .pipe(css(control))
    .children(
      h.div.pipe(css(switchBox)).children(
        Selector(h, {
          key: "mode",
          props: { label: "Filter mode", options: modes, value: model.mode },
          onEmit: ({ value }) => Message.Moded({ value }),
        }),
      ),
    );

// The filter's mode switch sits between its two knobs, as it would on a panel this
// narrow: below them there would be no room left for the jacks.
const controlsOf = (h: View, model: Model, spec: ModuleSpec) => {
  const turned = spec.controls.map((each) => knobOf(h, model, each));
  return Bool.match(spec.id === "vcf", {
    onTrue: () => [...turned.slice(0, 1), modeSwitch(h, model), ...turned.slice(1)],
    onFalse: () => turned,
  });
};

// Each screen a module may carry, drawn from the knobs that shape it.
const screens = {
  Response: (h: View, model: Model) => {
    const filter = filterOf(model.settings, modeOf[model.mode]);
    return h.div
      .key("screen")
      .pipe(css(screenBox))
      .children(ResponseCurve(h, { response: idealResponse(filter), label: filterName(filter) }));
  },
  Envelope: (h: View, model: Model) =>
    h.div
      .key("screen")
      .pipe(css(screenBox))
      .children(EnvelopeCurve(h, { envelope: envelopeOf(model.settings) })),
};

const screenOf = (h: View, model: Model, spec: ModuleSpec) =>
  Option.match(Option.fromUndefinedOr(spec.screen), {
    onNone: () => undefined,
    onSome: (kind) => screens[kind](h, model),
  });

const faceOf =
  (h: View, model: Model) =>
  (module: RackModule, grip: Parameters<typeof SynthPanel<Message>>[1]["grip"]) => {
    const spec = modules.find((each) => each.id === module.id)!;
    return SynthPanel(h, {
      title: spec.label,
      subtitle: spec.subtitle,
      width: module.width,
      colourway: spec.colourway,
      grip,
      drop: {
        label: "Drop a file",
        state: dropStateOf(model, spec.id),
        entered: Message.FileEntered({ target: spec.id }),
        left: Message.FileLeft({ target: spec.id }),
        dropped: (files) =>
          Message.FileDropped({ module: spec.id, names: files.map((file) => file.name) }),
      },
    }).children(
      h.div
        .key("face")
        .pipe(css(face))
        .children(
          screenOf(h, model, spec),
          h.div
            .key("knobs")
            .pipe(css(knobs))
            .style({ gridTemplateColumns: columns[spec.id] ?? "minmax(0, 1fr)" })
            .children(controlsOf(h, model, spec)),
          h.div
            .key("jacks")
            .pipe(css(jacks))
            .children(spec.jacks.map((each) => jackOf(h, model, each))),
        ),
    );
  };

// What each message does to the story's model.
export const step = (model: Model, message: Message): Model =>
  Message.match(message, {
    Turned: ({ control, value }) => ({
      ...model,
      settings: { ...model.settings, [control]: value },
    }),
    Moded: ({ value }) => ({
      ...model,
      mode: modes.find((each) => each === value) ?? model.mode,
    }),
    Plugged: ({ port, move }) => patched(model, patchWith(model.patch, pressed(port, move))),
    Dropped: () => patched(model, patchWith(model.patch, PatchMove.Cancel())),
    Moved: ({ id, row, index }) => movedIn(model, id, row, index),
    Added: ({ id }) => added(model, id),
    Removed: ({ id }) => removed(model, id),
    Unpatched: ({ from, to }) => ({
      ...model,
      patch: {
        ...model.patch,
        cables: model.patch.cables.filter((each) => each.from !== from || each.to !== to),
        said: `Unpatched ${labelOf(from)} from ${labelOf(to)}.`,
      },
    }),
    Loaded: ({ preset }) => chosen(model, preset),
    Stilled: () => ({ ...model, reduced: !model.reduced }),
    Seen: ({ visibility }) => ({ ...model, seen: visibility }),
    FileEntered: ({ target }) => ({ ...model, fileOver: target }),
    // A leave from somewhere the file has already left changes nothing.
    FileLeft: ({ target }) =>
      Bool.match(model.fileOver === target, {
        onTrue: () => ({ ...model, fileOver: null }),
        onFalse: () => model,
      }),
    FileDropped: ({ module, names }) => ({
      ...model,
      fileOver: null,
      patch: { ...model.patch, said: tookFiles(module, names) },
    }),
  });

// The rack's own name for the place a file is over when it is over no module.
const overRack = "rack";

// The story keeps no files: it only says what was dropped, and where.
const tookFiles = (module: string, names: ReadonlyArray<string>) =>
  `${modules.find((each) => each.id === module)?.label ?? module} took ${names.join(", ")}. This story keeps no files.`;

/** The drop well a module shows: lit with a file over it, faint with one over the rack. */
export const dropStateOf = (model: Model, module: string): DropState =>
  Match.value(model.fileOver).pipe(
    Match.when(module, () => "Over" as const),
    Match.when(null, () => "Hidden" as const),
    Match.orElse(() => "Ready" as const),
  );

// The cable in hand, for the cables to draw from its port to the pointer.
export const inHand = (model: Model) =>
  Option.match(Option.fromUndefinedOr(heldPort(model.patch)), {
    onNone: () => ({}),
    onSome: (end) => ({ held: { port: end.id, colour: model.patch.colour } }),
  });

// The preset the patch keys show as pressed.
const shownPreset = (model: Model): Preset =>
  Option.getOrElse(Option.liftPredicate(model.preset, isPreset), () => "Basic voice" as const);

/** The story as it opens: the basic voice patched, nothing held, nothing moved. */
export const firstModel: Model = loaded(
  {
    rows: startRows,
    patch: {
      cables: [],
      holding: undefined,
      colour: undefined,
      lifted: false,
      next: 0,
      said: "",
    },
    settings: firstSettings,
    mode: "Low",
    preset: "Basic voice",
    reduced: false,
    seen: "Shown",
    fileOver: null,
    layout: 0,
  },
  "Basic voice",
);

export const Voice = Html.component({ name: "Voice", message: Message, model: Model }).make({
  init: () => firstModel,
  update: ($, message) => $.set(step($.model, message)),
  view: (h, model) => {
    return h.div.pipe(css(page)).children(
      h.div.pipe(css(keyRow)).children(
        KeyBank(h, {
          label: "Patch",
          options: presetNames,
          value: shownPreset(model),
          pick: (preset) => Message.Loaded({ preset }),
        }),
        ToggleKey(h, { text: "Reduced motion", on: model.reduced, message: Message.Stilled() }),
        KeyBank(h, {
          label: "Cables",
          options: CableVisibility.literals,
          value: model.seen,
          pick: (visibility) => Message.Seen({ visibility }),
        }),
      ),
      // The stage takes a dragged file only to know one is over the rack, so every module
      // shows where it could go; one let go here, between modules, goes nowhere.
      h.div
        .pipe(css(stage))
        .dropTarget({ accepts: ["Files"], dropEffect: "copy" })
        .on("drop", () => Message.FileLeft({ target: overRack }))
        .on("dragenter", () => Message.FileEntered({ target: overRack }))
        .on("dragleave", () => Message.FileLeft({ target: overRack }))
        .children(
          Rack(
            h,
            { rows: model.rows, room, label: "Voice", onMoved: (moved) => Message.Moved(moved) },
            faceOf(h, model),
          ).children(
            Cables(h, {
              key: "cables",
              props: {
                cables: model.patch.cables,
                layout: model.layout,
                reducedMotion: model.reduced,
                visibility: model.seen,
                ...inHand(model),
              },
              onEmit: fromCables,
            }),
          ),
          h.aside.pipe(css(side)).children(
            h.h2.pipe(css(heading)).children("Patch"),
            h.div.attr("data-voice-status", "").children(StatusLine(h, { text: model.patch.said })),
            PatchList(h, {
              key: "patch",
              props: {
                cables: model.patch.cables,
                ports: ports.map((port) => ({ id: port.id, label: port.label })),
                normals: normals.filter(bothIn(model.rows)),
              },
              onEmit: ({ from, to }) => Message.Unpatched({ from, to }),
            }),
            h.h2.pipe(css(heading)).children("Modules"),
            ModuleList(h, {
              key: "modules",
              props: {
                modules: modules.map(({ id, label, width }) => ({ id, label, width })),
                inRack: model.rows.flat().map((module) => module.id),
              },
              onEmit: (event) => event,
            }),
          ),
        ),
    );
  },
});

export const mountRack = () =>
  within("[data-rack-story]", (element) => BrowserHost.mountEffect(Voice, {}, element));
