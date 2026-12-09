import { Array as Arr, Data, Option, Schema } from "effect";
import {
  addModule,
  applyPatch,
  Arrangement,
  PatchHold,
  PatchMove,
  type RackModule,
} from "@opsydyn/effect-knobs";
import { blends } from "@widmo/webgpu";
import { beatRates, beatShapes } from "./rack-beat";
import { milks, rackStep, type Milk } from "./rack-graph";
import { freshRack, rackRoom, rackShelf, type RackShape } from "./rack-shelf";

// The Rack as it is kept between visits: which modules are in it and where, its cables, its
// knobs and selectors, and each Milk's dropped preset. It is written as JSON under one key.
// Reading it is forgiving, as recalling any choice is: whatever cannot be used is left out
// or set as a fresh rack has it, and said so, but the rest comes back. Only something that is
// not a kept rack at all gives a fresh one.

/** Where the rack is kept. */
export const keptRackKey = "widmo/rack";
/** The most of a dropped preset kept with the rack, in bytes; a larger one keeps its name. */
export const keptPresetLimit = 256 * 1024;
const version = 1;

/** A Milk's dropped preset: its file's name, and its text, or null when too large to keep. */
export interface KeptPreset {
  readonly name: string;
  readonly text: string | null;
}
/** Each Milk's dropped preset, or null where it plays its default. */
export type KeptPresets = Readonly<Record<Milk, KeptPreset | null>>;
export const noKeptPresets: KeptPresets = { A: null, B: null, C: null };

/** What a recall found: nothing kept, something that is no rack, or the rack. */
export type Recalled = Data.TaggedEnum<{
  Fresh: {};
  Unreadable: {};
  Restored: {
    readonly rack: RackShape;
    readonly presets: KeptPresets;
    /** What was left out or set afresh, each in a few words: "2 cables". */
    readonly mended: ReadonlyArray<string>;
  };
}>;
export const Recalled = Data.taggedEnum<Recalled>();

// KEEPING

const bytes = (text: string) => new TextEncoder().encode(text).length;
const textWithin = (text: string | null) =>
  Option.getOrNull(
    Option.filter(Option.fromNullOr(text), (each) => bytes(each) <= keptPresetLimit),
  );
const keptPreset = (preset: KeptPreset | null) =>
  Option.getOrNull(
    Option.map(Option.fromNullOr(preset), (each) => ({
      name: each.name,
      text: textWithin(each.text),
    })),
  );

/** The rack and its Milks' dropped presets, as kept. */
export const keptRack = (rack: RackShape, presets: KeptPresets) =>
  JSON.stringify({
    version,
    rows: rack.rows.map((row) => row.map((module) => module.id)),
    cables: rack.cables.map(({ from, to }) => ({ from, to })),
    mix: rack.mix,
    blend: rack.blend,
    depth: rack.depth,
    rate: rack.rate,
    shape: rack.shape,
    presets: Object.fromEntries(milks.map((milk) => [milk, keptPreset(presets[milk])])),
  });

// RECALLING

const parse = Option.liftThrowable((text: string): unknown => JSON.parse(text));
const Fields = Schema.Record(Schema.String, Schema.Unknown);
const read = <S extends Schema.ConstraintDecoder<unknown>>(
  schema: S,
  value: unknown,
): Option.Option<S["Type"]> => Schema.decodeUnknownOption(schema)(value);

const plural = (count: number, one: string) =>
  `${count} ${one}${Option.getOrElse(
    Option.liftPredicate("s", () => count !== 1),
    () => "",
  )}`;

// A value the field holds, or a fresh rack's with a note of what was set afresh.
interface Mending<A> {
  readonly value: A;
  readonly notes: ReadonlyArray<string>;
}
const orFresh = <A>(found: Option.Option<A>, fresh: A, note: string): Mending<A> =>
  Option.match(found, {
    onNone: () => ({ value: fresh, notes: [note] }),
    onSome: (value) => ({ value, notes: [] }),
  });
// A knob's place, from 0 to 1.
const unitOf = (value: unknown, fresh: number, note: string): Mending<number> =>
  orFresh(
    Option.filter(read(Schema.Number, value), (each) => each >= 0 && each <= 1),
    fresh,
    note,
  );
const among = <const A extends string>(
  options: ReadonlyArray<A>,
  value: unknown,
  fresh: A,
  note: string,
): Mending<A> =>
  orFresh(
    Option.flatMap(read(Schema.String, value), (each) =>
      Arr.findFirst(options, (option) => option === each),
    ),
    fresh,
    note,
  );

// The modules where they were kept: unknown ones and repeats left out, any that no longer
// fit put wherever there is room, and the fixed ones always in. If the fixed ones cannot
// all fit, the modules go where a fresh rack has them.
const asModule = (spec: (typeof rackShelf)[number]): RackModule => ({
  id: spec.id,
  label: spec.label,
  width: spec.width,
});
const shelved = (id: string) => Arr.findFirst(rackShelf, (spec) => spec.id === id);
const freshRows: Mending<RackShape["rows"]> = {
  value: freshRack.rows,
  notes: ["the modules' places"],
};

const placed = (kept: ReadonlyArray<ReadonlyArray<string>>): Mending<RackShape["rows"]> => {
  const notes: Array<string> = [];
  const seen = new Set<string>();
  const spilled: Array<RackModule> = [];
  const rows = freshRack.rows.map((_, r) => {
    const row: Array<RackModule> = [];
    let used = 0;
    for (const id of kept[r] ?? []) {
      const spec = Option.getOrUndefined(shelved(id));
      if (spec === undefined) notes.push("a module it does not know");
      else if (seen.has(id)) notes.push(`a second ${spec.label}`);
      else {
        seen.add(id);
        if (used + spec.width <= rackRoom) {
          row.push(asModule(spec));
          used += spec.width;
        } else spilled.push(asModule(spec));
      }
    }
    return row;
  });
  // Rows past the rack's own: their modules are put wherever there is room.
  for (const id of kept.slice(rows.length).flat()) {
    const spec = Option.getOrUndefined(shelved(id));
    if (spec !== undefined && !seen.has(id)) {
      seen.add(id);
      spilled.push(asModule(spec));
    }
  }
  const missing = rackShelf.filter((spec) => spec.fixed && !seen.has(spec.id)).map(asModule);
  // The fixed modules first, so the room goes to them.
  const settled = [...missing, ...spilled].reduce<RackShape["rows"]>(
    (now, module) =>
      Arrangement.$match(addModule(now, rackRoom, module), {
        Moved: ({ rows: next }) => next,
        Refused: () => {
          notes.push(`${module.label}, for want of room`);
          return now;
        },
      }),
    rows,
  );
  const everyFixed = rackShelf
    .filter((spec) => spec.fixed)
    .every((spec) => settled.some((row) => row.some((module) => module.id === spec.id)));
  if (!everyFixed) return { value: freshRows.value, notes: [...notes, ...freshRows.notes] };
  return { value: settled, notes };
};

const rowsOf = (value: unknown) =>
  Option.match(read(Schema.Array(Schema.Array(Schema.String)), value), {
    onNone: () => freshRows,
    onSome: placed,
  });

// Each cable whose two modules are in the rack, if the rack's rules would patch it now.
const onRack = (rows: RackShape["rows"]) => {
  const ids = new Set(rows.flat().map((module) => module.id));
  const ports = new Set(rackShelf.filter((spec) => ids.has(spec.id)).flatMap((spec) => spec.ports));
  return (port: string) => ports.has(port);
};
type Cable = RackShape["cables"][number];
const joined = (cables: ReadonlyArray<Cable>, cable: Cable) => {
  const held = rackStep(PatchHold.Idle(), PatchMove.Press({ port: cable.from }), cables);
  const done = rackStep(held.hold, PatchMove.Press({ port: cable.to }), cables);
  const after = applyPatch(cables, done.events);
  const same = after.length === cables.length + 1 && after.at(-1)?.from === cable.from;
  return Option.liftPredicate(after, () => same && after.at(-1)?.to === cable.to);
};
// Patched as a person would: a press on its output, then on its input. The rack's rules
// must take exactly this cable, so a reversed one, or a second into the same input, is not.
const patchable = (cables: ReadonlyArray<Cable>, cable: Cable, there: (port: string) => boolean) =>
  Option.flatMap(
    Option.liftPredicate(cable, (each) => there(each.from) && there(each.to)),
    (each) => joined(cables, each),
  );

const CableSchema = Schema.Struct({ from: Schema.String, to: Schema.String });
const cablesOf = (value: unknown, rows: RackShape["rows"]): Mending<RackShape["cables"]> => {
  const there = onRack(rows);
  return Option.match(read(Schema.Array(Schema.Unknown), value), {
    onNone: () => ({ value: [], notes: ["the cables"] }),
    onSome: (items) => {
      const cables = items.reduce<ReadonlyArray<Cable>>(
        (now, item) =>
          Option.getOrElse(
            Option.flatMap(read(CableSchema, item), (cable) => patchable(now, cable, there)),
            () => now,
          ),
        [],
      );
      const left = items.length - cables.length;
      return { value: cables, notes: Arr.filter([plural(left, "cable")], () => left > 0) };
    },
  });
};

const PresetSchema = Schema.Struct({ name: Schema.String, text: Schema.NullOr(Schema.String) });
const presetOf = (value: unknown): Mending<KeptPreset | null> =>
  Option.match(read(Schema.NullOr(PresetSchema), value), {
    onNone: () => ({ value: null, notes: ["a preset"] }),
    onSome: (preset) => ({
      value: Option.getOrNull(
        Option.map(Option.fromNullOr(preset), (each) => ({
          name: each.name,
          text: textWithin(each.text),
        })),
      ),
      notes: [],
    }),
  });

const restored = (fields: Readonly<Record<string, unknown>>) => {
  const rows = rowsOf(fields.rows);
  const cables = cablesOf(fields.cables ?? [], rows.value);
  const mix = unitOf(fields.mix, freshRack.mix, "the Mix's fader");
  const blend = among(blends, fields.blend, freshRack.blend, "the Mix's blend");
  const depth = unitOf(fields.depth, freshRack.depth, "the Mix's fade depth");
  const rate = among(beatRates, fields.rate, freshRack.rate, "the Beat's rate");
  const shape = among(beatShapes, fields.shape, freshRack.shape, "the Beat's shape");
  const kept: Readonly<Record<string, unknown>> = Option.getOrElse(
    read(Fields, fields.presets),
    () => ({}),
  );
  const presets = milks.map((milk) => presetOf(kept[milk] ?? null));
  return Recalled.Restored({
    rack: {
      rows: rows.value,
      cables: cables.value,
      mix: mix.value,
      blend: blend.value,
      depth: depth.value,
      rate: rate.value,
      shape: shape.value,
    },
    presets: { A: presets[0]!.value, B: presets[1]!.value, C: presets[2]!.value },
    mended: [rows, cables, mix, blend, depth, rate, shape, ...presets].flatMap(
      (each) => each.notes,
    ),
  });
};

// What storage held, if it is a kept rack of this version.
const fieldsOf = (held: string) =>
  Option.filter(
    Option.flatMap(parse(held), (value) => read(Fields, value)),
    (fields) => fields.version === version,
  );
const recalled = (held: string) =>
  Option.match(fieldsOf(held), { onNone: () => Recalled.Unreadable(), onSome: restored });

/** The kept rack, from what storage held, or null where it held nothing. */
export const rackFromKept = (text: string | null): Recalled =>
  Option.match(Option.fromNullOr(text), { onNone: () => Recalled.Fresh(), onSome: recalled });
