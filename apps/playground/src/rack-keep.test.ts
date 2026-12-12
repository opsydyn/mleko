import * as fc from "fast-check";
import {
  addModule,
  applyPatch,
  Arrangement,
  moveModule,
  PatchHold,
  PatchMove,
  removeModule,
  unitsFree,
} from "@opsydyn/effect-knobs";
import { blends } from "@widmo/webgpu";
import { describe, expect, it } from "vitest";
import { beatRates, beatShapes } from "./rack-beat";
import { rackPorts, rackStep } from "./rack-graph";
import {
  keptPresetLimit,
  keptRack,
  noKeptPresets,
  rackFromKept,
  Recalled,
  type KeptPresets,
} from "./rack-keep";
import { freshRack, isTv, rackRoom, rackShelf, tvChoices, type RackShape } from "./rack-shelf";

const restored = (recalled: Recalled) =>
  Recalled.$match(recalled, {
    Fresh: () => {
      throw new Error("nothing kept");
    },
    Unreadable: () => {
      throw new Error("unreadable");
    },
    Restored: (each) => each,
  });
const ids = (rack: RackShape) => rack.rows.map((row) => row.map((module) => module.id));
const kept = (fields: Record<string, unknown>) =>
  JSON.stringify({ ...JSON.parse(keptRack(freshRack, noKeptPresets)), ...fields });

describe("keeping a rack", () => {
  it("is nothing to restore when nothing is kept, and unreadable when it is no rack", () => {
    expect(rackFromKept(null)._tag).toBe("Fresh");
    for (const held of ["", "not json", "[]", "7", "null", '{"version":2}', '{"rows":[]}'])
      expect(rackFromKept(held)._tag, held).toBe("Unreadable");
  });

  it("brings a fresh rack back exactly, with nothing mended", () => {
    const back = restored(rackFromKept(keptRack(freshRack, noKeptPresets)));
    expect(back.rack).toEqual(freshRack);
    expect(back.presets).toEqual(noKeptPresets);
    expect(back.mended).toEqual([]);
  });

  it("leaves out what it cannot use, sets the rest as fresh, and says what", () => {
    const back = restored(
      rackFromKept(
        kept({
          rows: [
            ["track", "mix", "outputs"],
            ["milk-a", "milk-a", "drum", "milk-b", "beat"],
          ],
          cables: [
            { from: "beat-out", to: "mix-fade-in" },
            // Milk C is not in the rack; the Beat cannot go into a Milk; nor can an input lead.
            { from: "milk-c-out", to: "main-in" },
            { from: "beat-out", to: "milk-a-in" },
            { from: "main-in", to: "mix-out" },
            // A second cable into the fade: the first stays.
            { from: "track-out", to: "mix-fade-in" },
            "a cable",
          ],
          mix: 7,
          blend: "Overlay",
          depth: "full",
          shape: "Pulse",
        }),
      ),
    );
    expect(ids(back.rack)).toEqual([
      ["track", "mix", "outputs"],
      ["milk-a", "milk-b", "beat"],
    ]);
    expect(back.rack.cables).toEqual([{ from: "beat-out", to: "mix-fade-in" }]);
    expect(back.rack.mix).toBe(freshRack.mix);
    expect(back.rack.blend).toBe("Fade");
    expect(back.rack.depth).toBe(freshRack.depth);
    expect(back.rack.shape).toBe("Pulse");
    expect(back.mended).toEqual([
      "a second Milk A",
      "a module it does not know",
      "5 cables",
      "the Mix's fader",
      "the Mix's blend",
      "the Mix's fade depth",
    ]);
  });

  it("opens a rack kept before televisions with none, and mends a TV choice it does not know", () => {
    const { tv: _, ...older } = JSON.parse(keptRack({ ...freshRack, mix: 0.25 }, noKeptPresets));
    const back = restored(rackFromKept(JSON.stringify(older)));
    expect(back.rack).toEqual({ ...freshRack, mix: 0.25 });
    expect(back.mended).toEqual([]);
    const wrong = restored(rackFromKept(kept({ tv: "Colour" })));
    expect(wrong.rack.tv).toBe("Off");
    expect(wrong.mended).toEqual(["the TV screens"]);
    const all = restored(rackFromKept(keptRack({ ...freshRack, tv: "Monitors" }, noKeptPresets)));
    expect(all.rack.tv).toBe("Monitors");
  });

  it("makes a television of the screens each TV choice names, and no other", () => {
    const screens = ["Main", "Monitor 1", "Monitor 2"] as const;
    const tvs = (choice: (typeof tvChoices)[number]) => screens.filter((s) => isTv(choice, s));
    expect(tvs("Off")).toEqual([]);
    expect(tvs("Main")).toEqual(["Main"]);
    expect(tvs("Monitors")).toEqual(["Monitor 1", "Monitor 2"]);
    expect(tvs("All")).toEqual(screens);
  });

  it("puts back a fixed module that is missing, and moves one that no longer fits", () => {
    // Milks and the Beat fill row 1; the Outputs, left out, go into row 2's free 10.
    const missing = restored(
      rackFromKept(
        kept({
          rows: [
            ["milk-a", "milk-b", "milk-c", "beat"],
            ["track", "mix"],
          ],
        }),
      ),
    );
    expect(ids(missing.rack)).toEqual([
      ["milk-a", "milk-b", "milk-c", "beat"],
      ["track", "mix", "outputs"],
    ]);
    expect(missing.mended).toEqual([]);
    // The Track would take row 1 to 50 of 38 units: it goes to row 2, which has room.
    const over = restored(
      rackFromKept(
        kept({
          rows: [["milk-a", "milk-b", "milk-c", "outputs", "track"], ["mix"]],
        }),
      ),
    );
    expect(ids(over.rack)).toEqual([
      ["milk-a", "milk-b", "milk-c", "outputs"],
      ["mix", "track"],
    ]);
  });

  it("goes back to a fresh rack's places if the fixed modules cannot all fit", () => {
    // Row 2 has 2 units left after Milk C, the Track and the Mix; row 1 has 8: no room for
    // the Outputs' 10.
    const back = restored(
      rackFromKept(
        kept({
          rows: [
            ["milk-a", "milk-b", "beat"],
            ["milk-c", "track", "mix", "outputs"],
          ],
        }),
      ),
    );
    expect(ids(back.rack)).toEqual(ids(freshRack));
    expect(back.mended).toEqual(["Outputs, for want of room", "the modules' places"]);
  });

  it("keeps a dropped preset's text up to the limit, and only its name past it", () => {
    const small = { name: "Small.milk", text: "per_frame_1=zoom=1;" };
    const large = { name: "Large.milk", text: "x".repeat(keptPresetLimit + 1) };
    const presets: KeptPresets = { A: small, B: large, C: null };
    const back = restored(rackFromKept(keptRack(freshRack, presets)));
    expect(back.presets).toEqual({ A: small, B: { name: "Large.milk", text: null }, C: null });
    expect(keptRack(freshRack, presets).length).toBeLessThan(keptPresetLimit);
  });
});

// RACKS A PERSON COULD MAKE

const optional = rackShelf.filter((spec) => !spec.fixed);
const outs = rackPorts.filter((port) => port.direction === "Out").map((port) => port.id);
const ins = rackPorts.filter((port) => port.direction === "In").map((port) => port.id);
const unit = fc.double({ min: 0, max: 1, noNaN: true }).map((value) => value + 0);
const action = fc.oneof(
  fc.record({ act: fc.constant("remove" as const), pick: fc.nat() }),
  fc.record({ act: fc.constant("add" as const), pick: fc.nat() }),
  fc.record({
    act: fc.constant("move" as const),
    pick: fc.nat(),
    row: fc.nat({ max: 1 }),
    index: fc.nat({ max: 5 }),
  }),
  fc.record({ act: fc.constant("patch" as const), out: fc.nat(), into: fc.nat() }),
);
const settled = (rack: RackShape, made: Arrangement): RackShape =>
  Arrangement.$match(made, { Moved: ({ rows }) => ({ ...rack, rows }), Refused: () => rack });
const there = (rack: RackShape, port: string) =>
  rack.rows.some((row) =>
    row.some((module) => rackShelf.find((spec) => spec.id === module.id)!.ports.includes(port)),
  );
type Action = typeof action extends fc.Arbitrary<infer A> ? A : never;
const acted = (rack: RackShape, each: Action): RackShape => {
  switch (each.act) {
    case "remove": {
      const spec = optional[each.pick % optional.length]!;
      const next = settled(rack, removeModule(rack.rows, spec.id));
      return {
        ...next,
        cables: next.cables.filter((cable) => there(next, cable.from) && there(next, cable.to)),
      };
    }
    case "add": {
      const spec = optional[each.pick % optional.length]!;
      return settled(
        rack,
        addModule(rack.rows, rackRoom, { id: spec.id, label: spec.label, width: spec.width }),
      );
    }
    case "move": {
      const module = rack.rows.flat()[each.pick % rack.rows.flat().length]!;
      return settled(rack, moveModule(rack.rows, rackRoom, module.id, each.row, each.index));
    }
    case "patch": {
      const from = outs[each.out % outs.length]!;
      const to = ins[each.into % ins.length]!;
      if (!there(rack, from) || !there(rack, to)) return rack;
      const held = rackStep(PatchHold.Idle(), PatchMove.Press({ port: from }), rack.cables);
      const done = rackStep(held.hold, PatchMove.Press({ port: to }), rack.cables);
      return { ...rack, cables: applyPatch(rack.cables, done.events) };
    }
  }
};
const racks = fc
  .record({
    actions: fc.array(action, { maxLength: 30 }),
    mix: unit,
    depth: unit,
    blend: fc.constantFrom(...blends),
    rate: fc.constantFrom(...beatRates),
    shape: fc.constantFrom(...beatShapes),
    tv: fc.constantFrom(...tvChoices),
  })
  .map(({ actions, ...knobs }) => ({ ...actions.reduce(acted, freshRack), ...knobs }));
const preset = fc.option(
  fc.record({ name: fc.string(), text: fc.option(fc.string(), { nil: null }) }),
  { nil: null },
);
const presetSets = fc.record({ A: preset, B: preset, C: preset });

// What makes a rack one the Rack can show.
const sound = (rack: RackShape) => {
  const all = rack.rows.flat().map((module) => module.id);
  expect(new Set(all).size).toBe(all.length);
  for (const id of all) expect(rackShelf.map((spec) => spec.id)).toContain(id);
  for (const spec of rackShelf.filter((each) => each.fixed)) expect(all).toContain(spec.id);
  for (const row of rack.rows) expect(unitsFree(row, rackRoom)).toBeGreaterThanOrEqual(0);
  expect(rack.rows).toHaveLength(freshRack.rows.length);
  // Every cable is between two modules in the rack, and patching them again, one by one,
  // the rack's own rules take each.
  rack.cables.reduce<RackShape["cables"]>((now, cable) => {
    expect(there(rack, cable.from) && there(rack, cable.to)).toBe(true);
    const held = rackStep(PatchHold.Idle(), PatchMove.Press({ port: cable.from }), now);
    const done = rackStep(held.hold, PatchMove.Press({ port: cable.to }), now);
    expect(done.events).toEqual([{ _tag: "Patched", ...cable }]);
    return applyPatch(now, done.events);
  }, []);
  for (const value of [rack.mix, rack.depth]) {
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThanOrEqual(1);
  }
  expect(blends).toContain(rack.blend);
  expect(beatRates).toContain(rack.rate);
  expect(beatShapes).toContain(rack.shape);
  expect(tvChoices).toContain(rack.tv);
};

describe("whatever rack a person makes, and whatever storage holds", () => {
  it("brings any rack back as it was kept, with nothing mended", () => {
    fc.assert(
      fc.property(racks, presetSets, (rack, presets) => {
        const back = restored(rackFromKept(keptRack(rack, presets)));
        expect(ids(back.rack)).toEqual(ids(rack));
        expect(back.rack).toEqual(rack);
        expect(back.presets).toEqual(presets);
        expect(back.mended).toEqual([]);
      }),
    );
  });

  it("reads any JSON at all as nothing to restore, or a rack the Rack can show", () => {
    fc.assert(
      fc.property(fc.json(), (held) => {
        Recalled.$match(rackFromKept(held), {
          Fresh: () => expect.unreachable("something was held"),
          Unreadable: () => undefined,
          Restored: ({ rack, presets }) => {
            sound(rack);
            for (const each of Object.values(presets))
              if (each?.text) expect(each.text.length).toBeLessThanOrEqual(keptPresetLimit);
          },
        });
      }),
    );
  });

  it("mends a kept rack with any of its fields replaced by anything", () => {
    const fields = ["rows", "cables", "mix", "blend", "depth", "rate", "shape", "presets"];
    const junk = fc.oneof(
      fc.jsonValue(),
      fc.array(fc.array(fc.constantFrom(...rackShelf.map((spec) => spec.id), "x"))),
      fc.array(
        fc.record({ from: fc.constantFrom(...outs, ...ins), to: fc.constantFrom(...ins, ...outs) }),
      ),
    );
    fc.assert(
      fc.property(racks, fc.dictionary(fc.constantFrom(...fields), junk), (rack, replaced) => {
        const held = JSON.stringify({ ...JSON.parse(keptRack(rack, noKeptPresets)), ...replaced });
        sound(restored(rackFromKept(held)).rack);
      }),
    );
  });
});
