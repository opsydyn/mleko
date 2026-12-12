import { expect, it } from "@effect/vitest";
import { PatchMove, unitsFree } from "@opsydyn/effect-knobs";
import { Schema } from "effect";

import {
  cablePalette,
  envelopeOf,
  filterOf,
  firstSettings,
  heldPort,
  joinedTo,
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
  type Patch,
} from "./voice";

const idle: Patch = { cables: [], holding: undefined, colour: undefined, next: 0, said: "" };

it("has six plainly named modules in two rows, each row with room to spare", () => {
  expect(modules.map((module) => module.label)).toEqual([
    "Oscillator",
    "Filter",
    "Envelope",
    "LFO",
    "Sequencer",
    "Mixer",
  ]);
  expect(startRows).toHaveLength(2);
  for (const row of startRows) expect(unitsFree(row, room)).toBeGreaterThan(0);
});

it("names every port for a screen reader, once, and says which way it goes", () => {
  const ids = ports.map((port) => port.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ports.find((port) => port.id === "vcf-in")).toMatchObject({
    label: "Filter in",
    direction: "In",
  });
  // The patch keys offer every preset, once.
  expect([...presetNames].sort()).toEqual(Object.keys(presets).sort());
  // Every patch in a preset runs from an output to an input the rack has.
  for (const cable of Object.values(presets).flat()) {
    expect(ports.find((port) => port.id === cable.from)?.direction).toBe("Out");
    expect(ports.find((port) => port.id === cable.to)?.direction).toBe("In");
  }
});

it("starts every control at its own resting place", () => {
  for (const control of modules.flatMap((module) => module.controls))
    expect(firstSettings[control.id]).toBe(control.start ?? control.rest);
});

it("turns the filter and envelope knobs into the shapes the screens draw", () => {
  const settings = { ...firstSettings, cutoff: 800, resonance: 0.7 };
  expect(filterOf(settings, "Highpass")).toEqual({
    mode: "Highpass",
    cutoff: 800,
    resonance: 0.7,
    poles: 4,
  });
  expect(envelopeOf({ ...settings, attack: 5, decay: 120, sustain: 0.25, release: 2000 })).toEqual({
    attack: 5,
    decay: 120,
    sustain: 0.25,
    release: 2000,
  });
});

it("joins an output to an input, in the colour the held cable showed", () => {
  const held = patchWith(idle, PatchMove.Press({ port: "osc-saw" }));
  expect(held.holding).toBe("osc-saw");
  expect(heldPort(held)).toEqual({ id: "osc-saw", direction: "Out", kind: "Audio" });
  const joined = patchWith(held, PatchMove.Press({ port: "vcf-in" }));
  expect(joined.cables).toEqual([{ from: "osc-saw", to: "vcf-in", colour: cablePalette[0] }]);
  expect(joined.holding).toBeUndefined();
  expect(joined.said).toBe("Oscillator saw out to Filter in.");
  // The next cable comes in the next colour.
  expect(joined.next).toBe(1);
});

it("takes cables out by a port, and puts a held cable down on Escape", () => {
  const patched: Patch = { ...idle, cables: presets["Basic voice"] };
  const out = patchWith(patched, PatchMove.Unpatch({ port: "vcf-out" }));
  expect(out.cables.some((cable) => cable.from === "vcf-out")).toBe(false);
  expect(out.cables).toHaveLength(patched.cables.length - 1);
  const held = patchWith(idle, PatchMove.Press({ port: "lfo-out" }));
  const down = patchWith(held, PatchMove.Cancel());
  expect(down.holding).toBeUndefined();
  expect(down.said).toBe("Put the cable down.");
  expect(down.next).toBe(held.next);
});

it("shows a port what it is joined to, and a plug for each cable in it", () => {
  const cables = [
    { from: "osc-saw", to: "vcf-in", colour: "#b5473a" },
    { from: "osc-saw", to: "mix-1", colour: "#4c7aa8" },
  ];
  expect(joinedTo("osc-saw", cables)).toEqual(["Filter in", "Mixer in 1"]);
  expect(joinedTo("vcf-in", cables)).toEqual(["Oscillator saw out"]);
  expect(plugsAt("osc-saw", cables, idle)).toEqual(["#b5473a", "#4c7aa8"]);
  // The end being held has its plug in the port too, in the colour it will be.
  const held = patchWith({ ...idle, next: 3 }, PatchMove.Press({ port: "lfo-out" }));
  expect(plugsAt("lfo-out", cables, held)).toEqual([cablePalette[3]]);
  expect(plugsAt("vcf-out", cables, held)).toEqual([]);
});

it("keeps a cable's colour when it is lifted out of an input and put in another", () => {
  const patched: Patch = {
    ...idle,
    next: 5,
    cables: [{ from: "osc-saw", to: "vcf-in", colour: "#5f8f5a" }],
  };
  const lifted = patchWith(patched, PatchMove.Press({ port: "vcf-in" }));
  expect(lifted.holding).toBe("osc-saw");
  expect(lifted.cables).toEqual([]);
  expect(lifted.colour).toBe("#5f8f5a");
  const moved = patchWith(lifted, PatchMove.Press({ port: "mix-1" }));
  expect(moved.cables).toEqual([{ from: "osc-saw", to: "mix-1", colour: "#5f8f5a" }]);
  // No new cable was taken from the box, so the next colour is still the next.
  expect(moved.next).toBe(5);
});

it.prop(
  "colours cables from a muted palette, going round it",
  { next: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1000 })) },
  ({ next }) => {
    const held = patchWith({ ...idle, next }, PatchMove.Press({ port: "env-out" }));
    const joined = patchWith(held, PatchMove.Press({ port: "vcf-cv" }));
    expect(joined.cables[0]!.colour).toBe(cablePalette[next % cablePalette.length]);
    expect(cablePalette).toContain(joined.cables[0]!.colour);
  },
);

it("normals the voice so it plays with no cables, and says when a cable replaces a default", () => {
  expect(normals.map((normal) => normal.to)).toEqual(["osc-pitch", "env-gate", "mix-1"]);
  expect(normalInto("mix-1", [])).toEqual({ from: "vcf-out", to: "mix-1" });
  const joined = patchWith(
    patchWith(idle, PatchMove.Press({ port: "osc-saw" })),
    PatchMove.Press({ port: "mix-1" }),
  );
  expect(joined.said).toBe(
    "Oscillator saw out to Mixer in 1, in place of its default, Filter out.",
  );
  expect(normalInto("mix-1", joined.cables)).toBeUndefined();
  const out = patchWith(joined, PatchMove.Unpatch({ port: "mix-1" }));
  expect(out.said).toBe(
    "Unpatched Oscillator saw out from Mixer in 1. Mixer in 1 takes Filter out again.",
  );
});
