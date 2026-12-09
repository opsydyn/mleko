import {
  formatFrequency,
  formatTime,
  normalsInForce,
  PatchHold,
  patchStep,
  type Colourway,
  type Envelope,
  type Filter,
  type FilterMode,
  type PatchMove,
  type PatchNormal,
  type PortInfo,
  type PortKind,
  type RackRows,
  type Taper,
} from "@opsydyn/effect-knobs";
import { Array as Arr, Boolean as Bool, Option } from "effect";

import { sign } from "./decide";

// A silent modular voice, for the rack story: six modules, their knobs and ports, a few
// patches to start from, and the rules for patching with coloured cables. Nothing here
// makes a sound; the knobs move the screens, and the cables join what the ports name.

/** A knob on a module: its range, where it rests, and how its value is written. */
export interface Control {
  readonly id: string;
  readonly label: string;
  /** Printed under it on the panel. */
  readonly legend: string;
  readonly min: number;
  readonly max: number;
  readonly rest: number;
  /** Where it is set when the page opens, if not at rest. */
  readonly start?: number | undefined;
  readonly taper: Taper;
  readonly text: (value: number) => string;
}

export interface Jack extends PortInfo {
  /** Printed under it on the panel, e.g. "CV". */
  readonly legend: string;
  readonly kind: PortKind;
}

export interface ModuleSpec {
  readonly id: string;
  readonly label: string;
  readonly subtitle?: string | undefined;
  readonly width: number;
  readonly colourway: Colourway;
  readonly screen?: "Response" | "Envelope" | undefined;
  readonly controls: ReadonlyArray<Control>;
  readonly jacks: ReadonlyArray<Jack>;
}

const percent = (value: number) => `${Math.round(value * 100)}%`;
const semitones = (value: number) => `${sign(Math.round(value))}${Math.round(value)} st`;
const hertz = (value: number) =>
  Bool.match(value < 10, {
    onTrue: () => `${Math.round(value * 100) / 100} Hz`,
    onFalse: () => formatFrequency(value),
  });

const knob = (
  id: string,
  label: string,
  legend: string,
  range: Pick<Control, "min" | "max" | "rest" | "taper" | "text"> & {
    readonly start?: number | undefined;
  },
): Control => ({ id, label, legend, ...range });
const jack = (id: string, label: string, legend: string, direction: "In" | "Out", kind: PortKind) =>
  ({ id, label, legend, direction, kind }) satisfies Jack;

export const modules: ReadonlyArray<ModuleSpec> = [
  {
    id: "osc",
    label: "Oscillator",
    subtitle: "Triangle core",
    width: 8,
    colourway: "Graphite",
    controls: [
      knob("tune", "Tune", "Tune", {
        min: -12,
        max: 12,
        rest: 0,
        taper: "Linear",
        text: semitones,
      }),
      knob("fine", "Fine tune", "Fine", {
        min: -50,
        max: 50,
        rest: 0,
        taper: "Linear",
        text: (value) => `${sign(Math.round(value))}${Math.round(value)} cents`,
      }),
    ],
    jacks: [
      jack("osc-pitch", "Oscillator pitch in", "Pitch", "In", "Control"),
      jack("osc-saw", "Oscillator saw out", "Saw", "Out", "Audio"),
      jack("osc-square", "Oscillator square out", "Square", "Out", "Audio"),
    ],
  },
  {
    id: "vcf",
    label: "Filter",
    subtitle: "24 dB ladder",
    width: 16,
    colourway: "Cream",
    screen: "Response",
    controls: [
      knob("cutoff", "Cutoff", "Cutoff", {
        min: 20,
        max: 20000,
        rest: 20000,
        start: 1200,
        taper: "Log",
        text: formatFrequency,
      }),
      knob("resonance", "Resonance", "Res", {
        min: 0,
        max: 1,
        rest: 0,
        start: 0.45,
        taper: "Linear",
        text: percent,
      }),
    ],
    jacks: [
      jack("vcf-in", "Filter in", "In", "In", "Audio"),
      jack("vcf-cv", "Filter cutoff in", "CV", "In", "Control"),
      jack("vcf-out", "Filter out", "Out", "Out", "Audio"),
    ],
  },
  {
    id: "env",
    label: "Envelope",
    width: 10,
    colourway: "Teal",
    screen: "Envelope",
    controls: [
      knob("attack", "Attack", "A", {
        min: 1,
        max: 5000,
        rest: 10,
        taper: "Log",
        text: formatTime,
      }),
      knob("decay", "Decay", "D", { min: 5, max: 5000, rest: 300, taper: "Log", text: formatTime }),
      knob("sustain", "Sustain", "S", {
        min: 0,
        max: 1,
        rest: 0.6,
        taper: "Linear",
        text: percent,
      }),
      knob("release", "Release", "R", {
        min: 5,
        max: 10000,
        rest: 800,
        taper: "Log",
        text: formatTime,
      }),
    ],
    jacks: [
      jack("env-gate", "Envelope gate in", "Gate", "In", "Control"),
      jack("env-out", "Envelope out", "Out", "Out", "Control"),
    ],
  },
  {
    id: "lfo",
    label: "LFO",
    width: 6,
    colourway: "Signal",
    controls: [
      knob("rate", "LFO rate", "Rate", { min: 0.05, max: 20, rest: 1, taper: "Log", text: hertz }),
      knob("depth", "LFO depth", "Depth", {
        min: 0,
        max: 1,
        rest: 0.5,
        taper: "Linear",
        text: percent,
      }),
    ],
    jacks: [jack("lfo-out", "LFO out", "Out", "Out", "Control")],
  },
  {
    id: "seq",
    label: "Sequencer",
    subtitle: "Eight steps",
    width: 20,
    colourway: "Ash",
    controls: Array.from({ length: 8 }, (_, i) =>
      knob(`step-${i + 1}`, `Step ${i + 1}`, String(i + 1), {
        min: -12,
        max: 12,
        rest: 0,
        start: [0, 7, 3, 12, 0, -5, 3, 10][i],
        taper: "Linear",
        text: semitones,
      }),
    ),
    jacks: [
      jack("seq-pitch", "Sequencer pitch out", "Pitch", "Out", "Control"),
      jack("seq-gate", "Sequencer gate out", "Gate", "Out", "Control"),
    ],
  },
  {
    id: "mix",
    label: "Mixer",
    width: 10,
    colourway: "Silver",
    controls: [
      knob("level-1", "Mixer level 1", "1", {
        min: 0,
        max: 1,
        rest: 0.8,
        taper: "Linear",
        text: percent,
      }),
      knob("level-2", "Mixer level 2", "2", {
        min: 0,
        max: 1,
        rest: 0.8,
        taper: "Linear",
        text: percent,
      }),
    ],
    jacks: [
      jack("mix-1", "Mixer in 1", "In 1", "In", "Audio"),
      jack("mix-2", "Mixer in 2", "In 2", "In", "Audio"),
      jack("mix-out", "Mixer out", "Out", "Out", "Audio"),
    ],
  },
];

/** How many units each row of the rack holds. */
export const room = 42;
const shelf = (module: ModuleSpec) => ({ id: module.id, label: module.label, width: module.width });
export const startRows: RackRows = [modules.slice(0, 3).map(shelf), modules.slice(3).map(shelf)];

export const ports: ReadonlyArray<Jack> = modules.flatMap((module) => module.jacks);
const portNamed = (id: string) => ports.find((port) => port.id === id);

/**
 * The panel's normals, as on hardware: the inputs that take a default while no cable is in
 * them. So the voice plays a tune through the mixer with no cables at all.
 */
export const normals: ReadonlyArray<PatchNormal> = [
  { from: "seq-pitch", to: "osc-pitch" },
  { from: "seq-gate", to: "env-gate" },
  { from: "vcf-out", to: "mix-1" },
];

/** The default an input is taking, if it has one and no cable is in it. */
export const normalInto = (id: string, cables: ReadonlyArray<ColouredCable>) =>
  normalsInForce(normals, cables).find((normal) => normal.to === id);

/** The module a port is on. */
export const moduleOf = (port: string) =>
  modules.find((module) => module.jacks.some((jack) => jack.id === port));

type Settings = Readonly<Record<string, number>>;
export const firstSettings: Settings = Object.fromEntries(
  modules
    .flatMap((module) => module.controls)
    .map((control) => [control.id, control.start ?? control.rest]),
);
const setting = (settings: Settings, id: string) => settings[id] ?? firstSettings[id] ?? 0;

export const filterOf = (settings: Settings, mode: FilterMode): Filter => ({
  mode,
  cutoff: setting(settings, "cutoff"),
  resonance: setting(settings, "resonance"),
  poles: 4,
});

export const envelopeOf = (settings: Settings): Envelope => ({
  attack: setting(settings, "attack"),
  decay: setting(settings, "decay"),
  sustain: setting(settings, "sustain"),
  release: setting(settings, "release"),
});

/** Real cable colours, muted: black, grey, white, red, orange, yellow, green, blue, purple. */
export const cablePalette = [
  "#1d1e21",
  "#7d8084",
  "#e4e1d8",
  "#b5473a",
  "#c9733a",
  "#cfa63e",
  "#5f8f5a",
  "#4c7aa8",
  "#7c5f96",
] as const;
const paletteAt = (index: number) => cablePalette[index % cablePalette.length]!;

interface ColouredCable {
  readonly from: string;
  readonly to: string;
  readonly colour: string;
}

const cable = (from: string, to: string, colour: number): ColouredCable => ({
  from,
  to,
  colour: paletteAt(colour),
});
export const presets = {
  "Basic voice": [
    cable("seq-pitch", "osc-pitch", 0),
    cable("seq-gate", "env-gate", 5),
    cable("osc-saw", "vcf-in", 3),
    cable("env-out", "vcf-cv", 7),
    cable("vcf-out", "mix-1", 2),
  ],
  Wobble: [
    cable("seq-pitch", "osc-pitch", 0),
    cable("osc-square", "vcf-in", 4),
    cable("lfo-out", "vcf-cv", 8),
    cable("vcf-out", "mix-1", 2),
  ],
  Empty: [],
} satisfies Readonly<Record<string, ReadonlyArray<ColouredCable>>>;
export type Preset = keyof typeof presets;
/** The presets in the order the patch keys show them. */
export const presetNames: ReadonlyArray<Preset> = ["Basic voice", "Wobble", "Empty"];

/** The patch as the story keeps it, with the cable in hand and the next colour. */
export interface Patch {
  readonly cables: ReadonlyArray<ColouredCable>;
  /** The port the held cable's other end is in, if a cable is held. */
  readonly holding: string | undefined;
  /** The held cable's colour. */
  readonly colour: string | undefined;
  /** Whether the held cable was lifted out of the patch, not taken new from the box. */
  readonly lifted?: boolean | undefined;
  /** How many new cables have been taken, which picks the next one's colour. */
  readonly next: number;
  readonly said: string;
}

/** The patch after one move: a press on a port, Escape, or Delete on a port. */
export const patchWith = (patch: Patch, move: PatchMove): Patch => {
  const hold = Option.match(Option.fromUndefinedOr(patch.holding), {
    onNone: () => PatchHold.Idle(),
    onSome: (end) => PatchHold.Holding({ end }),
  });
  const outcome = patchStep(hold, move, ports, patch.cables, normals);
  const holding = PatchHold.$match(outcome.hold, {
    Idle: () => undefined,
    Holding: ({ end }) => end,
  });
  const gone = outcome.events.filter((event) => event._tag === "Unpatched");
  const made = outcome.events.filter((event) => event._tag === "Patched");
  // A cable lifted out of an input is held by its other end, in its own colour.
  const lift = Arr.findFirst(patch.cables, (each) =>
    gone.some((event) => event.from === each.from && event.to === each.to && each.from === holding),
  );
  const colour = patch.colour ?? paletteAt(patch.next);
  const kept = patch.cables.filter(
    (each) => !gone.some((event) => event.from === each.from && event.to === each.to),
  );
  const taken = Number(made.length > 0 && patch.lifted !== true);
  const inHand = Option.match(lift, {
    onNone: () => colour,
    onSome: (lifted) => lifted.colour,
  });
  const heldColour = Option.match(Option.fromUndefinedOr(holding), {
    onNone: () => undefined,
    onSome: () => inHand,
  });
  return {
    cables: [...kept, ...made.map((event) => ({ from: event.from, to: event.to, colour }))],
    holding,
    colour: heldColour,
    lifted: Option.isSome(lift) || (holding !== undefined && patch.lifted === true),
    next: patch.next + taken,
    said: outcome.say,
  };
};

/** The held end, as `Port` takes it, or nothing. */
export const heldPort = (patch: Patch) =>
  Option.getOrUndefined(
    Option.flatMap(Option.fromUndefinedOr(patch.holding), (id) =>
      Option.map(Option.fromUndefinedOr(portNamed(id)), (port) => ({
        id,
        direction: port.direction,
        kind: port.kind,
      })),
    ),
  );

/** The names of the ports at the other ends of a port's cables. */
export const joinedTo = (id: string, cables: ReadonlyArray<ColouredCable>) =>
  cables.flatMap((each) =>
    [
      [each.from, each.to],
      [each.to, each.from],
    ]
      .filter(([here]) => here === id)
      .map(([, there]) => portNamed(there!)?.label ?? there!),
  );

/** The plugs in a port: one for each of its cables, and the held cable's, if held here. */
export const plugsAt = (id: string, cables: ReadonlyArray<ColouredCable>, patch: Patch) => [
  ...cables.filter((each) => each.from === id || each.to === id).map((each) => each.colour),
  ...[patch.colour].filter(
    (colour): colour is string => colour !== undefined && patch.holding === id,
  ),
];
