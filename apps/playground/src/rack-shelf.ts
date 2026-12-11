import type { Colourway, PatchNormal, PortInfo, RackModule } from "@opsydyn/effect-knobs";
import type { Blend } from "@widmo/webgpu";
import type { BeatRate, BeatShape } from "./rack-beat";
import { milks, rackNormals, rackPorts, type Milk, type Screen } from "./rack-graph";

// What the Rack is made of, apart from how it is drawn: every module it can hold, how wide
// each is and which sockets it has, the room in its rows, and a fresh rack.

// MODULES

export interface Jack {
  readonly port: string;
  /** Printed under it on the panel. */
  readonly legend: string;
  /**
   * How the mark of its default is set over it. Two sockets side by side that each take a
   * default have their marks stacked, the source's code over its arrow: in a line, one
   * mark runs into the next.
   */
  readonly mark?: "Stacked" | undefined;
}
interface ModuleSpec {
  readonly id: string;
  readonly label: string;
  readonly subtitle?: string | undefined;
  readonly width: number;
  readonly colourway: Colourway;
  /** Printed by a socket that takes this module's output by default, e.g. "TRK". */
  readonly code: string;
  readonly jacks: ReadonlyArray<Jack>;
}
export const milkId = (milk: Milk) => `milk-${milk.toLowerCase()}`;
const milkSpec = (milk: Milk): ModuleSpec => ({
  id: milkId(milk),
  label: `Milk ${milk}`,
  subtitle: "Preset",
  width: 8,
  colourway: "Cream",
  code: `MLK ${milk}`,
  jacks: [
    { port: `milk-${milk.toLowerCase()}-in`, legend: "Audio" },
    { port: `milk-${milk.toLowerCase()}-out`, legend: "Picture" },
  ],
});
export const specs: ReadonlyArray<ModuleSpec> = [
  {
    id: "track",
    label: "Track",
    subtitle: "One track",
    width: 16,
    colourway: "Graphite",
    code: "TRK",
    jacks: [{ port: "track-out", legend: "Out" }],
  },
  {
    id: "mix",
    label: "Mix",
    subtitle: "A to B",
    width: 12,
    colourway: "Silver",
    code: "MIX",
    jacks: [
      { port: "mix-a-in", legend: "A", mark: "Stacked" },
      { port: "mix-b-in", legend: "B", mark: "Stacked" },
      { port: "mix-fade-in", legend: "Fade" },
      { port: "mix-out", legend: "Out" },
    ],
  },
  {
    id: "beat",
    label: "Beat",
    subtitle: "The track's tempo",
    width: 14,
    colourway: "Graphite",
    code: "BT",
    jacks: [{ port: "beat-out", legend: "Out" }],
  },
  {
    id: "outputs",
    label: "Outputs",
    subtitle: "To the screens",
    width: 10,
    colourway: "Teal",
    code: "OUT",
    jacks: [
      { port: "main-in", legend: "Main" },
      { port: "monitor-1-in", legend: "Mon 1" },
      { port: "monitor-2-in", legend: "Mon 2" },
    ],
  },
  ...milks.map(milkSpec),
  {
    id: "line",
    label: "Line in",
    subtitle: "A live input",
    width: 8,
    colourway: "Graphite",
    code: "LN",
    jacks: [{ port: "line-out", legend: "Out" }],
  },
];
/** Units in each of the rack's rows. */
export const rackRoom = 38;
/** The modules always in the rack: the player, the Mix and the screens' inputs. */
const fixedModules = ["track", "mix", "outputs"];
/** Every module the rack can hold: its name, width and sockets, and whether it is fixed. */
export const rackShelf = specs.map((spec) => ({
  id: spec.id,
  label: spec.label,
  width: spec.width,
  ports: spec.jacks.map((jack) => jack.port),
  fixed: fixedModules.includes(spec.id),
}));
const startRows: ReadonlyArray<ReadonlyArray<RackModule>> = [
  ["track", "mix", "outputs"],
  ["milk-a", "milk-b", "milk-c", "beat"],
].map((row) =>
  row.map((id) => {
    const spec = specs.find((each) => each.id === id)!;
    return { id, label: spec.label, width: spec.width };
  }),
);

/** What a rack is, as it is kept: its modules' places, its cables, its knobs and selectors. */
/** Which screens look like an old television: none, Main, the monitors, or all three. */
export const tvChoices = ["Off", "Main", "Monitors", "All"] as const;
export type TvChoice = (typeof tvChoices)[number];
/** Whether a screen is a television under this choice. */
export const isTv = (choice: TvChoice, screen: Screen) =>
  choice === "All" || ((choice === "Main") === (screen === "Main") && choice !== "Off");

export interface RackShape {
  readonly rows: ReadonlyArray<ReadonlyArray<RackModule>>;
  readonly cables: ReadonlyArray<{ readonly from: string; readonly to: string }>;
  readonly mix: number;
  readonly blend: Blend;
  readonly depth: number;
  readonly rate: BeatRate;
  readonly shape: BeatShape;
  readonly tv: TvChoice;
}

/** A rack never changed: every module in its first place, nothing patched. */
export const freshRack: RackShape = {
  rows: startRows,
  cables: [],
  // The Mix opens at its centre, so a fresh Main shows two pictures mixed.
  mix: 0.5,
  blend: "Fade",
  depth: 1,
  rate: "Beat",
  shape: "Swing",
  tv: "Off",
};

/** Whether a port's module is in the rack: the ports of the modules in these rows. */
export const portsIn = (rows: RackShape["rows"]) => {
  const ids = new Set(rows.flat().map((module) => module.id));
  const ports = new Set(rackShelf.filter((spec) => ids.has(spec.id)).flatMap((spec) => spec.ports));
  return (port: string) => ports.has(port);
};

/** The defaults between modules in these rows: one from a module taken out gives nothing. */
export const normalsIn = (rows: RackShape["rows"]): ReadonlyArray<PatchNormal> => {
  const there = portsIn(rows);
  return rackNormals.filter((normal) => there(normal.from) && there(normal.to));
};

/** The sockets of the modules in these rows: a module taken out can be patched no more. */
export const socketsIn = (rows: RackShape["rows"]): ReadonlyArray<PortInfo> =>
  rackPorts.filter((port) => portsIn(rows)(port.id));
