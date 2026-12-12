import { Array as Arr, Boolean as Bool, Data, Match, Option, pipe } from "effect";

import { familyOf, joinable, type SignalFamily, type SignalKind } from "./signal.ts";

// Making a patch, as the user does it: pick up one end of a cable, then choose where the
// other end goes. The caller owns the patch itself. This says which cables the user wants
// joined or taken out, and what to tell them, and the caller applies it.

export type Direction = "Out" | "In";

// What a cable of each family is called, to say where it cannot go.
const carried: Readonly<Record<SignalFamily, string>> = {
  Voltage: "audio or control",
  Picture: "a picture",
};

/** A port as patching sees it. */
export interface PortInfo {
  readonly id: string;
  /** What a screen reader calls it, e.g. "Filter in". */
  readonly label: string;
  readonly direction: Direction;
  /** What it carries. Audio if not given. */
  readonly kind?: SignalKind | undefined;
}

const kindOf = (port: PortInfo): SignalKind => port.kind ?? "Audio";

/** A cable, always from an output to an input. */
export interface Cable {
  readonly from: string;
  readonly to: string;
}

/**
 * A default an input takes while no cable is in it, as a normalled socket does on
 * hardware: the output it takes. Plugging a cable in replaces it; taking the cable out
 * brings it back.
 */
export type Normal = Cable;

/** The defaults in force: those whose input has no cable in it. */
export const normalsInForce = (
  normals: ReadonlyArray<Normal>,
  cables: ReadonlyArray<Cable>,
): ReadonlyArray<Normal> =>
  normals.filter((normal) => !cables.some((cable) => cable.to === normal.to));

/** Whether the user is holding a cable, and by which end. */
export type Hold = Data.TaggedEnum<{
  Idle: {};
  Holding: { readonly end: string };
}>;
export const Hold = Data.taggedEnum<Hold>();

/** What the user did: a press on a port (or a pointer let go over one), Escape, or Delete. */
export type Move = Data.TaggedEnum<{
  Press: { readonly port: string };
  Cancel: {};
  Unpatch: { readonly port: string };
}>;
export const Move = Data.taggedEnum<Move>();

export type PatchEvent =
  | { readonly _tag: "Patched"; readonly from: string; readonly to: string }
  | { readonly _tag: "Unpatched"; readonly from: string; readonly to: string };

export interface Outcome {
  readonly hold: Hold;
  readonly events: ReadonlyArray<PatchEvent>;
  /** What to announce, or nothing. */
  readonly say: string;
}

const patched = (cable: Cable): PatchEvent => ({ _tag: "Patched", ...cable });
const unpatched = (cable: Cable): PatchEvent => ({
  _tag: "Unpatched",
  ...cable,
});
const idle = (say: string, events: ReadonlyArray<PatchEvent> = []): Outcome => ({
  hold: Hold.Idle(),
  events,
  say,
});
const other: Record<Direction, string> = { Out: "an input", In: "an output" };

interface Patch {
  readonly ports: ReadonlyArray<PortInfo>;
  readonly cables: ReadonlyArray<Cable>;
  readonly normals: ReadonlyArray<Normal>;
}

const find = (patch: Patch, id: string) => Arr.findFirst(patch.ports, (port) => port.id === id);
const name = (patch: Patch, id: string) =>
  pipe(find(patch, id), Option.match({ onNone: () => id, onSome: (port) => port.label }));
const into = (patch: Patch, input: string) =>
  Arr.findFirst(patch.cables, (cable) => cable.to === input);

const holding = (port: PortInfo): Outcome => ({
  hold: Hold.Holding({ end: port.id }),
  events: [],
  say: `Holding a cable from ${port.label}. Choose ${other[port.direction]}, or press Escape.`,
});

// With nothing held: a patched input gives up its cable, still held by its output, so it
// can go somewhere else. Any other port is where a new cable starts.
const pickUp = (patch: Patch, port: PortInfo): Outcome =>
  pipe(
    Option.liftPredicate(port, (it) => it.direction === "In"),
    Option.flatMap((input) => into(patch, input.id)),
    Option.match({
      onNone: () => holding(port),
      onSome: (cable) => ({
        hold: Hold.Holding({ end: cable.from }),
        events: [unpatched(cable)],
        say:
          `Lifted the cable from ${port.label}. It is still in ${name(patch, cable.from)}: ` +
          `choose another input, or press Escape.`,
      }),
    }),
  );

// Both ends chosen: the cable runs from whichever is the output.
const join = (patch: Patch, held: PortInfo, chosen: PortInfo): Outcome => {
  const [from, to] = Bool.match(held.direction === "Out", {
    onTrue: () => [held, chosen] as const,
    onFalse: () => [chosen, held] as const,
  });
  const cable = { from: from.id, to: to.id };
  const joined = `${from.label} to ${to.label}`;
  const instead = Option.match(
    Arr.findFirst(patch.normals, (it) => it.to === to.id && it.from !== from.id),
    {
      onNone: () => "",
      onSome: (normal) => `, in place of its default, ${name(patch, normal.from)}`,
    },
  );
  return pipe(
    into(patch, to.id),
    Option.match({
      // Into an empty input: in place of its default, if it has one of another output.
      onNone: () => idle(`${joined}${instead}.`, [patched(cable)]),
      onSome: (old) =>
        Bool.match(old.from === from.id, {
          onTrue: () => idle(`${from.label} is already joined to ${to.label}.`),
          onFalse: () =>
            idle(`${joined}, replacing ${name(patch, old.from)}.`, [
              unpatched(old),
              patched(cable),
            ]),
        }),
    }),
  );
};

// With a cable held, the next port either puts it down (its own end), swaps the held end
// (a port of the same direction), refuses it (a port for another kind of signal), or takes
// the other end.
const choose = (patch: Patch, held: PortInfo, port: PortInfo): Outcome =>
  Match.value({
    same: held.id === port.id,
    alike: held.direction === port.direction,
    fits: joinable(kindOf(held), kindOf(port)),
  }).pipe(
    Match.when({ same: true }, () => idle("Put the cable down.")),
    Match.when({ alike: true }, () => swap(port)),
    Match.when({ fits: false }, () => refuse(held, port)),
    Match.orElse(() => join(patch, held, port)),
  );

// The cable stays in hand, and the user is told what it needs.
const refuse = (held: PortInfo, port: PortInfo): Outcome => {
  const wanted = carried[familyOf(kindOf(held))];
  return {
    hold: Hold.Holding({ end: held.id }),
    events: [],
    say: `${port.label} is not for ${wanted}. Choose ${other[held.direction]} for ${wanted}, or press Escape.`,
  };
};

const swap = (port: PortInfo): Outcome => {
  const outcome = holding(port);
  return { ...outcome, say: `Holding a cable from ${port.label} instead.` };
};

const held = (patch: Patch, end: string) => find(patch, end);

const press = (patch: Patch, hold: Hold, port: PortInfo): Outcome => {
  const end = Hold.$match(hold, {
    Idle: () => Option.none<string>(),
    Holding: ({ end }) => Option.some(end),
  });
  // Nothing held, or the held end's port has gone: this port starts a cable.
  return Option.match(
    Option.flatMap(end, (id) => held(patch, id)),
    {
      onNone: () => pickUp(patch, port),
      onSome: (from) => choose(patch, from, port),
    },
  );
};

const unpatch = (patch: Patch, hold: Hold, port: PortInfo): Outcome => {
  const gone = patch.cables.filter((cable) =>
    Bool.match(port.direction === "In", {
      onTrue: () => cable.to === port.id,
      onFalse: () => cable.from === port.id,
    }),
  );
  const say = Match.value({
    count: gone.length,
    input: port.direction === "In",
  }).pipe(
    Match.when({ count: 0 }, () => `${port.label} has no cable.`),
    // An input has only one cable to give up.
    Match.when(
      { input: true },
      () => `Unpatched ${name(patch, gone[0]!.from)} from ${port.label}.`,
    ),
    Match.when({ count: 1 }, () => `Unpatched ${port.label} from ${name(patch, gone[0]!.to)}.`),
    Match.orElse(({ count }) => `Unpatched ${count} cables from ${port.label}.`),
  );
  // Each input left empty goes back to its default, if it has one.
  const back = gone.flatMap((cable) =>
    patch.normals
      .filter((normal) => normal.to === cable.to)
      .map((normal) => ` ${name(patch, normal.to)} takes ${name(patch, normal.from)} again.`),
  );
  return { hold, events: gone.map(unpatched), say: say + back.join("") };
};

/**
 * What one move does to the cable the user is holding, which cables to join or take out,
 * and what to say. A port it does not know changes nothing. `normals`, the inputs'
 * defaults, change no cable: they only change what is said.
 */
export function patchStep(
  hold: Hold,
  move: Move,
  ports: ReadonlyArray<PortInfo>,
  cables: ReadonlyArray<Cable>,
  normals: ReadonlyArray<Normal> = [],
): Outcome {
  const patch = { ports, cables, normals };
  const known = (id: string, then: (port: PortInfo) => Outcome) =>
    pipe(
      find(patch, id),
      Option.match({
        onNone: () => ({ hold, events: [], say: "" }),
        onSome: then,
      }),
    );
  return Move.$match(move, {
    Press: ({ port }) => known(port, (it) => press(patch, hold, it)),
    Cancel: () =>
      idle(
        Hold.$match(hold, {
          Idle: () => "",
          Holding: () => "Put the cable down.",
        }),
      ),
    Unpatch: ({ port }) => known(port, (it) => unpatch(patch, hold, it)),
  });
}

/** The patch after its events, for a caller that keeps the patch as a list of cables. */
export const applyPatch = (
  cables: ReadonlyArray<Cable>,
  events: ReadonlyArray<PatchEvent>,
): ReadonlyArray<Cable> =>
  events.reduce<ReadonlyArray<Cable>>(
    (current, event) =>
      Match.value(event).pipe(
        Match.tag("Patched", ({ from, to }) => [...current, { from, to }]),
        Match.tag("Unpatched", ({ from, to }) =>
          current.filter((cable) => cable.from !== from || cable.to !== to),
        ),
        Match.exhaustive,
      ),
    cables,
  );
