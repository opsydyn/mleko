import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  addModule,
  Arrangement,
  moveModule,
  nudgeModule,
  placeOf,
  removeModule,
  unitsFree,
  type Rows,
} from "./arrange.ts";

// A small rack: rows 42 units wide, as a common case holds.
const room = 42;
const rack: Rows = [
  [
    { id: "osc", label: "Oscillator", width: 10 },
    { id: "filter", label: "Filter", width: 8 },
    { id: "env", label: "Envelope", width: 6 },
  ],
  [
    { id: "lfo", label: "LFO", width: 4 },
    { id: "mixer", label: "Mixer", width: 12 },
    { id: "seq", label: "Sequencer", width: 20 },
  ],
];
const ids = (rows: Rows) => rows.map((row) => row.map((module) => module.id));
const moved = (outcome: Arrangement) =>
  Arrangement.$match(outcome, {
    Moved: ({ rows }) => rows,
    Refused: ({ reason }) => {
      throw new Error(`refused: ${reason}`);
    },
  });
const refused = (outcome: Arrangement) =>
  Arrangement.$match(outcome, {
    Moved: () => "moved",
    Refused: ({ reason }) => reason,
  });

describe("moving a module to a place", () => {
  it("moves it along its own row", () => {
    expect(ids(moved(moveModule(rack, room, "env", 0, 0)))).toEqual([
      ["env", "osc", "filter"],
      ["lfo", "mixer", "seq"],
    ]);
  });

  it("moves it to another row that has room", () => {
    const rows = moved(moveModule(rack, room, "lfo", 0, 1));
    expect(ids(rows)).toEqual([
      ["osc", "lfo", "filter", "env"],
      ["mixer", "seq"],
    ]);
  });

  it("puts it at the end of a row when asked for a place past the end", () => {
    expect(ids(moved(moveModule(rack, room, "lfo", 0, 99)))[0]).toEqual([
      "osc",
      "filter",
      "env",
      "lfo",
    ]);
  });

  it("refuses a row without room, saying how much room there is", () => {
    // Row 1 uses 24 of 42 units: 18 free, and the Sequencer needs 20.
    expect(refused(moveModule(rack, room, "seq", 0, 0))).toBe(
      "Row 1 has 18 units free. Sequencer needs 20.",
    );
  });

  it("refuses a module or a row it does not know", () => {
    expect(refused(moveModule(rack, room, "nowhere", 0, 0))).toBe("There is no such module.");
    expect(refused(moveModule(rack, room, "osc", 5, 0))).toBe("The rack has 2 rows.");
  });

  it("counts the units free in a row", () => {
    expect(rack.map((row) => unitsFree(row, room))).toEqual([18, 6]);
  });
});

describe("moving a module with the arrow keys", () => {
  it("swaps it with its neighbour along the row", () => {
    expect(ids(moved(nudgeModule(rack, room, "filter", "Left")))[0]).toEqual([
      "filter",
      "osc",
      "env",
    ]);
    expect(ids(moved(nudgeModule(rack, room, "filter", "Right")))[0]).toEqual([
      "osc",
      "env",
      "filter",
    ]);
  });

  it("stops at the ends of a row and at the top and bottom of the rack", () => {
    expect(refused(nudgeModule(rack, room, "osc", "Left"))).toBe("Oscillator is first in row 1.");
    expect(refused(nudgeModule(rack, room, "env", "Right"))).toBe("Envelope is last in row 1.");
    expect(refused(nudgeModule(rack, room, "osc", "Up"))).toBe("Oscillator is in the top row.");
    expect(refused(nudgeModule(rack, room, "seq", "Down"))).toBe("Sequencer is in the bottom row.");
  });

  it("moves it up or down a row to the place nearest where it stood", () => {
    // The Mixer starts 4 units in; in row 1 that is beside the Oscillator's start, so
    // it goes first. The Envelope starts 18 units in, nearest the Mixer's end in row 2.
    expect(ids(moved(nudgeModule(rack, room, "mixer", "Up")))[0]).toEqual([
      "mixer",
      "osc",
      "filter",
      "env",
    ]);
    expect(ids(moved(nudgeModule(rack, room, "env", "Down")))[1]).toEqual([
      "lfo",
      "mixer",
      "env",
      "seq",
    ]);
  });

  it("refuses a row without room, as a move by pointer would", () => {
    expect(refused(nudgeModule(rack, room, "seq", "Up"))).toBe(
      "Row 1 has 18 units free. Sequencer needs 20.",
    );
  });

  it("says where a module is, for the live region", () => {
    expect(placeOf(rack, "mixer")).toBe("Mixer, row 2, position 2 of 3.");
  });
});

// Racks whose rows fit, and moves of any of their modules to anywhere.
const width = fc.integer({ min: 2, max: 14 });
const rowOf = (start: number) =>
  fc
    .array(width, { maxLength: 5 })
    .map((widths) =>
      widths.reduce<Array<{ id: string; label: string; width: number }>>(
        (row, w, i) =>
          [...row, { id: `m${start + i}`, label: `Module ${start + i}`, width: w }].reduce(
            (sum, module) => sum + module.width,
            0,
          ) <= room
            ? [...row, { id: `m${start + i}`, label: `Module ${start + i}`, width: w }]
            : row,
        [],
      ),
    );
const racks = fc.tuple(rowOf(0), rowOf(10), rowOf(20)).filter((rows) => rows.flat().length > 0);
const request = fc.record({
  pick: fc.nat(),
  row: fc.integer({ min: -1, max: 3 }),
  index: fc.integer({ min: 0, max: 8 }),
});
const nudge = fc.constantFrom("Left" as const, "Right" as const, "Up" as const, "Down" as const);
const sorted = (rows: Rows) =>
  rows
    .flat()
    .map((module) => module.id)
    .sort();
const pickFrom = (rows: Rows, pick: number) => rows.flat()[pick % rows.flat().length]!.id;

describe("whatever the user moves", () => {
  it("never loses a module, adds one, or overfills a row", () => {
    fc.assert(
      fc.property(racks, request, (rows, { pick, row, index }) => {
        const outcome = moveModule(rows, room, pickFrom(rows, pick), row, index);
        Arrangement.$match(outcome, {
          Moved: ({ rows: after }) => {
            expect(sorted(after)).toEqual(sorted(rows));
            expect(after.length).toBe(rows.length);
            for (const line of after) expect(unitsFree(line, room)).toBeGreaterThanOrEqual(0);
          },
          Refused: () => undefined,
        });
      }),
    );
  });

  it("puts the module where it was asked, or at the end of that row", () => {
    fc.assert(
      fc.property(racks, request, (rows, { pick, row, index }) => {
        const id = pickFrom(rows, pick);
        Arrangement.$match(moveModule(rows, room, id, row, index), {
          Moved: ({ rows: after }) => {
            const at = after[row]!.findIndex((module) => module.id === id);
            expect(at).toBe(Math.min(index, after[row]!.length - 1));
          },
          Refused: () => undefined,
        });
      }),
    );
  });

  it("goes back to where it was when moved back", () => {
    fc.assert(
      fc.property(racks, request, (rows, { pick, row, index }) => {
        const id = pickFrom(rows, pick);
        const home = rows.findIndex((line) => line.some((module) => module.id === id));
        const place = rows[home]!.findIndex((module) => module.id === id);
        Arrangement.$match(moveModule(rows, room, id, row, index), {
          Moved: ({ rows: after }) =>
            expect(ids(moved(moveModule(after, room, id, home, place)))).toEqual(ids(rows)),
          Refused: () => undefined,
        });
      }),
    );
  });

  it("undoes a step left with a step right, and the other way", () => {
    fc.assert(
      fc.property(racks, fc.nat(), fc.boolean(), (rows, pick, left) => {
        const id = pickFrom(rows, pick);
        const [there, back] = left ? (["Left", "Right"] as const) : (["Right", "Left"] as const);
        Arrangement.$match(nudgeModule(rows, room, id, there), {
          Moved: ({ rows: after }) =>
            expect(ids(moved(nudgeModule(after, room, id, back)))).toEqual(ids(rows)),
          Refused: () => undefined,
        });
      }),
    );
  });

  it("keeps every row within its room whichever way a module is nudged", () => {
    fc.assert(
      fc.property(racks, fc.nat(), nudge, (rows, pick, direction) => {
        Arrangement.$match(nudgeModule(rows, room, pickFrom(rows, pick), direction), {
          Moved: ({ rows: after }) => {
            expect(sorted(after)).toEqual(sorted(rows));
            for (const line of after) expect(unitsFree(line, room)).toBeGreaterThanOrEqual(0);
          },
          Refused: () => undefined,
        });
      }),
    );
  });
});

describe("adding and removing a module", () => {
  const delay = { id: "delay", label: "Delay", width: 6 };
  it("adds it last in the first row with room, or where it is asked", () => {
    expect(ids(moved(addModule(rack, room, delay)))).toEqual([
      ["osc", "filter", "env", "delay"],
      ["lfo", "mixer", "seq"],
    ]);
    expect(ids(moved(addModule(rack, room, delay, 1, 0)))).toEqual([
      ["osc", "filter", "env"],
      ["delay", "lfo", "mixer", "seq"],
    ]);
    // Row 1 has 18 units free and row 2 has 6: an 18-unit module just fits row 1.
    expect(ids(moved(addModule(rack, room, { ...delay, width: 18 })))[0]).toContain("delay");
  });

  it("says why it cannot add one", () => {
    expect(refused(addModule(rack, room, { ...delay, width: 20 }))).toBe(
      "No row has 20 units free for Delay. Remove a module first.",
    );
    expect(refused(addModule(rack, room, { ...delay, width: 8 }, 1))).toBe(
      "Row 2 has 6 units free. Delay needs 8.",
    );
    expect(refused(addModule(rack, room, delay, 2))).toBe("The rack has 2 rows.");
    expect(refused(addModule(rack, room, { id: "lfo", label: "LFO", width: 4 }))).toBe(
      "LFO is in the rack already.",
    );
  });

  it("takes one out, leaving its room free, and says when it is not there", () => {
    const after = moved(removeModule(rack, "mixer"));
    expect(ids(after)).toEqual([
      ["osc", "filter", "env"],
      ["lfo", "seq"],
    ]);
    expect(unitsFree(after[1]!, room)).toBe(18);
    expect(refused(removeModule(rack, "delay"))).toBe("There is no such module.");
  });
});

describe("whatever the user adds and removes", () => {
  const extra = fc.record({
    width,
    row: fc.option(fc.integer({ min: 0, max: 2 }), { nil: undefined }),
    index: fc.nat({ max: 6 }),
  });
  const added = (w: number) => ({ id: "new", label: "New", width: w });

  it("gives the rack back when a module is removed and added where it was", () => {
    fc.assert(
      fc.property(racks, fc.nat(), (rows, pick) => {
        const id = pickFrom(rows, pick);
        const home = rows.findIndex((line) => line.some((module) => module.id === id));
        const index = rows[home]!.findIndex((module) => module.id === id);
        const module = rows[home]![index]!;
        const out = moved(removeModule(rows, id));
        expect(sorted(out)).not.toContain(id);
        expect(ids(moved(addModule(out, room, module, home, index)))).toEqual(ids(rows));
      }),
    );
  });

  it("gives the rack back when a module is added and removed", () => {
    fc.assert(
      fc.property(racks, extra, (rows, { width: w, row, index }) => {
        Arrangement.$match(addModule(rows, room, added(w), row, index), {
          Moved: ({ rows: after }) => {
            expect(sorted(after)).toEqual([...sorted(rows), "new"].sort());
            for (const line of after) expect(unitsFree(line, room)).toBeGreaterThanOrEqual(0);
            expect(ids(moved(removeModule(after, "new")))).toEqual(ids(rows));
          },
          Refused: () => undefined,
        });
      }),
    );
  });

  it("refuses an add only when the row asked for, or every row, lacks the room", () => {
    fc.assert(
      fc.property(racks, extra, (rows, { width: w, row, index }) => {
        const outcome = addModule(rows, room, added(w), row, index);
        const fits = (line: Rows[number]) => w <= unitsFree(line, room);
        const possible = row === undefined ? rows.some(fits) : fits(rows[row]!);
        expect(outcome._tag).toBe(possible ? "Moved" : "Refused");
      }),
    );
  });
});
