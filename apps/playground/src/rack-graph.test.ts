import * as fc from "fast-check";
import { Option } from "effect";
import { applyPatch, PatchHold, PatchMove, type PatchCable } from "@opsydyn/effect-knobs";
import { expect, it } from "vitest";
import { milks, rackGraph, rackPorts, rackStep, screens, type Picture } from "./rack-graph";
import { normalsIn, freshRack } from "./rack-shelf";

const milk = (milk: "A" | "B" | "C"): Picture => ({ _tag: "Milk", milk });
const press = (port: string) => PatchMove.Press({ port });
// Joins two ports as a user would: pick up one end, then choose the other.
const patch = (cables: ReadonlyArray<PatchCable>, from: string, to: string) => {
  const held = rackStep(PatchHold.Idle(), press(from), cables);
  const joined = rackStep(held.hold, press(to), applyPatch(cables, held.events));
  return { ...joined, cables: applyPatch(applyPatch(cables, held.events), joined.events) };
};

it("plays with no cables: the Mix of A and B on Main, A and C on the monitors", () => {
  expect(rackGraph([])).toEqual({
    screens: {
      Main: { _tag: "Mix", a: Option.some("A"), b: Option.some("B") },
      "Monitor 1": milk("A"),
      "Monitor 2": milk("C"),
    },
    hears: { A: "Track", B: "Track", C: "Track" },
    fade: "Nothing",
    awake: ["A", "B", "C"],
    onMain: ["A", "B"],
  });
});

it("lets a Milk hear the Line in in place of the track, and refuses the line into the fade", () => {
  const cables = [{ from: "line-out", to: "milk-b-in" }];
  expect(rackGraph(cables).hears).toEqual({ A: "Track", B: "Line", C: "Track" });
  // The line is sound: it wakes no Milk, and the pictures are as they were.
  expect(rackGraph(cables).screens).toEqual(rackGraph([]).screens);
  const held = rackStep(PatchHold.Idle(), PatchMove.Press({ port: "line-out" }), []);
  const intoFade = rackStep(held.hold, PatchMove.Press({ port: "mix-fade-in" }), []);
  expect(intoFade.events).toEqual([]);
  expect(intoFade.hold).toEqual(held.hold);
  expect(intoFade.say).toBe(
    "The Mix's fade follows the Beat or the Track. Choose another input, or press Escape.",
  );
});

it("puts B to sleep when nothing shows it, and wakes it when something does", () => {
  const cToMain = patch([], "milk-c-out", "main-in").cables;
  expect(rackGraph(cToMain).screens.Main).toEqual(milk("C"));
  expect(rackGraph(cToMain).awake).toEqual(["A", "C"]);
  const bOnMonitor = patch(cToMain, "milk-b-out", "monitor-2-in").cables;
  expect(rackGraph(bOnMonitor).awake).toEqual(["A", "B", "C"]);
});

it("mixes what reaches the Mix's inputs, a Milk on both or on neither", () => {
  const cIntoA = patch([], "milk-c-out", "mix-a-in").cables;
  expect(rackGraph(cIntoA).screens.Main).toEqual({
    _tag: "Mix",
    a: Option.some("C"),
    b: Option.some("B"),
  });
  const twice = patch(cIntoA, "milk-c-out", "mix-b-in").cables;
  expect(rackGraph(twice).screens.Main).toEqual({
    _tag: "Mix",
    a: Option.some("C"),
    b: Option.some("C"),
  });
  // Each Milk runs once however many places show it.
  expect(rackGraph(twice).awake).toEqual(["A", "C"]);
});

it("refuses the Mix its own picture, from either end, and keeps the cable in hand", () => {
  const fromOut = patch([], "mix-out", "mix-a-in");
  expect(fromOut.say).toBe(
    "Mix cannot take its own picture. Choose another input, or press Escape.",
  );
  expect(fromOut.hold).toEqual(PatchHold.Holding({ end: "mix-out" }));
  expect(fromOut.cables).toEqual([]);
  const fromIn = patch([], "mix-b-in", "mix-out");
  expect(fromIn.say).toBe(
    "Mix cannot take its own picture. Choose another output, or press Escape.",
  );
  expect(fromIn.hold).toEqual(PatchHold.Holding({ end: "mix-b-in" }));
  // Into an input that already has a cable, nothing is taken out either.
  const replaced = patch([{ from: "milk-c-out", to: "mix-a-in" }], "mix-out", "mix-a-in");
  expect(replaced.cables).toEqual([{ from: "milk-c-out", to: "mix-a-in" }]);
});

it("takes the Beat, or the Track's audio, into the Mix's fade, and nothing by default", () => {
  expect(rackGraph(patch([], "beat-out", "mix-fade-in").cables).fade).toBe("Beat");
  // Audio into a control input, as on hardware: the fade follows the track's level.
  expect(rackGraph(patch([], "track-out", "mix-fade-in").cables).fade).toBe("Track");
  expect(rackGraph(patch([], "mix-fade-in", "beat-out").cables).fade).toBe("Beat");
});

it("refuses the Beat into a Milk, from either end, and keeps the cable in hand", () => {
  const fromOut = patch([], "beat-out", "milk-b-in");
  expect(fromOut.say).toBe(
    "Milk B listens to sound, not to a beat. Choose another input, or press Escape.",
  );
  expect(fromOut.hold).toEqual(PatchHold.Holding({ end: "beat-out" }));
  expect(fromOut.cables).toEqual([]);
  const fromIn = patch([], "milk-a-in", "beat-out");
  expect(fromIn.say).toBe(
    "Milk A listens to sound, not to a beat. Choose another output, or press Escape.",
  );
  expect(fromIn.hold).toEqual(PatchHold.Holding({ end: "milk-a-in" }));
  // A Milk with the Track patched in keeps it.
  const kept = patch([{ from: "track-out", to: "milk-c-in" }], "beat-out", "milk-c-in");
  expect(kept.cables).toEqual([{ from: "track-out", to: "milk-c-in" }]);
});

it("refuses a picture into an audio input, as the library does", () => {
  expect(patch([], "milk-a-out", "milk-b-in").say).toBe(
    "Milk B audio in is not for a picture. Choose an input for a picture, or press Escape.",
  );
});

// Any sequence of presses, Escapes and Deletes, on any port.
const moves = fc.array(
  fc.oneof(
    fc.constantFrom(...rackPorts.map((port) => press(port.id))),
    fc.constantFrom(...rackPorts.map((port) => PatchMove.Unpatch({ port: port.id }))),
    fc.constant(PatchMove.Cancel()),
  ),
  { maxLength: 40 },
);
const patches = moves.map(
  (sequence) =>
    sequence.reduce(
      (state, move) => {
        const outcome = rackStep(state.hold, move, state.cables);
        return { hold: outcome.hold, cables: applyPatch(state.cables, outcome.events) };
      },
      { hold: PatchHold.Idle() as PatchHold, cables: [] as ReadonlyArray<PatchCable> },
    ).cables,
);

const shown = (picture: Picture): ReadonlyArray<string> =>
  picture._tag === "Milk"
    ? [picture.milk]
    : picture._tag === "Mix"
      ? [...Option.toArray(picture.a), ...Option.toArray(picture.b)]
      : [];

it("wakes exactly the Milks a screen reaches, each once, whatever the patch", () => {
  fc.assert(
    fc.property(patches, (cables) => {
      const graph = rackGraph(cables);
      const reached = new Set(screens.flatMap((screen) => shown(graph.screens[screen])));
      expect(graph.awake).toEqual(milks.filter((it) => reached.has(it)));
      expect(new Set(graph.awake).size).toBe(graph.awake.length);
    }),
  );
});

it("never patches the Mix into itself, and every cable joins an output to an input", () => {
  const direction = new Map(rackPorts.map((port) => [port.id, port.direction]));
  fc.assert(
    fc.property(patches, (cables) => {
      for (const cable of cables) {
        expect(cable.from === "mix-out" && cable.to.startsWith("mix-")).toBe(false);
        expect([direction.get(cable.from), direction.get(cable.to)]).toEqual(["Out", "In"]);
      }
      // One cable at most into each input.
      expect(new Set(cables.map((cable) => cable.to)).size).toBe(cables.length);
    }),
  );
});

it("never lets the fade wake or sleep a Milk: a patch shows what it shows without it", () => {
  fc.assert(
    fc.property(patches, (cables) => {
      const without = cables.filter((cable) => cable.to !== "mix-fade-in");
      const { fade, ...graph } = rackGraph(cables);
      const { fade: none, ...unfaded } = rackGraph(without);
      expect(graph).toEqual(unfaded);
      expect(none).toBe("Nothing");
      // What drives the fade is whatever its one cable comes from.
      const into = cables.filter((cable) => cable.to === "mix-fade-in");
      expect(into.length).toBeLessThanOrEqual(1);
      expect(fade).toBe(
        into.length === 0 ? "Nothing" : into[0]!.from === "beat-out" ? "Beat" : "Track",
      );
    }),
  );
});

it("never patches the Beat into a Milk", () => {
  fc.assert(
    fc.property(patches, (cables) => {
      for (const cable of cables)
        expect(cable.from === "beat-out" && cable.to.startsWith("milk-")).toBe(false);
    }),
  );
});

it("gives nothing from a module taken out: its defaults go with it, and it sleeps", () => {
  const rows = freshRack.rows.map((row) => row.filter((module) => module.id !== "milk-b"));
  const graph = rackGraph([], normalsIn(rows));
  expect(graph.screens.Main).toEqual({ _tag: "Mix", a: Option.some("A"), b: Option.none() });
  expect(graph.awake).toEqual(["A", "C"]);
  // With every module in, the defaults are the rack's own.
  expect(rackGraph([], normalsIn(freshRack.rows))).toEqual(rackGraph([]));
});

it("names the Milks Main reaches, which are all that draw in Disco", () => {
  // Milk C on Main alone: only it; the Mix of B and C on Main: those two.
  expect(rackGraph([{ from: "milk-c-out", to: "main-in" }]).onMain).toEqual(["C"]);
  expect(
    rackGraph([
      { from: "milk-c-out", to: "mix-a-in" },
      { from: "milk-c-out", to: "monitor-1-in" },
    ]).onMain,
  ).toEqual(["B", "C"]);
});
