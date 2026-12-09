import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  applyPatch,
  Hold,
  Move,
  normalsInForce,
  patchStep,
  type Cable,
  type PatchEvent,
  type PortInfo,
} from "./patch.ts";
import { joinable } from "./signal.ts";

const ports: ReadonlyArray<PortInfo> = [
  { id: "osc", label: "Oscillator out", direction: "Out" },
  { id: "lfo", label: "LFO out", direction: "Out" },
  { id: "env", label: "Envelope out", direction: "Out", kind: "Control" },
  { id: "filter", label: "Filter in", direction: "In" },
  { id: "cutoff", label: "Cutoff in", direction: "In", kind: "Control" },
  { id: "amp", label: "Amp in", direction: "In", kind: "Audio" },
  { id: "milk", label: "Milk out", direction: "Out", kind: "Picture" },
  { id: "screen", label: "Screen in", direction: "In", kind: "Picture" },
];
const kind = (id: string) => ports.find((port) => port.id === id)!.kind ?? "Audio";
const label = (id: string) => ports.find((port) => port.id === id)!.label;
const direction = (id: string) => ports.find((port) => port.id === id)!.direction;

// Runs moves from an empty patch, applying each move's events as a caller would.
const play = (moves: ReadonlyArray<Move>, start: ReadonlyArray<Cable> = []) =>
  moves.reduce(
    (state, move) => {
      const outcome = patchStep(state.hold, move, ports, state.cables);
      return {
        hold: outcome.hold,
        cables: applyPatch(state.cables, outcome.events),
        events: [...state.events, ...outcome.events],
        said: [...state.said, outcome.say],
      };
    },
    {
      hold: Hold.Idle() as Hold,
      cables: start,
      events: [] as ReadonlyArray<PatchEvent>,
      said: [] as ReadonlyArray<string>,
    },
  );

describe("patching from the keyboard", () => {
  it("picks up a cable from an output and joins it to an input", () => {
    const { cables, events, said } = play([
      Move.Press({ port: "osc" }),
      Move.Press({ port: "filter" }),
    ]);
    expect(said[0]).toBe("Holding a cable from Oscillator out. Choose an input, or press Escape.");
    expect(events).toEqual([{ _tag: "Patched", from: "osc", to: "filter" }]);
    expect(said[1]).toBe("Oscillator out to Filter in.");
    expect(cables).toEqual([{ from: "osc", to: "filter" }]);
  });

  it("can start from an input, and still runs the cable from the output", () => {
    const { events, said } = play([Move.Press({ port: "amp" }), Move.Press({ port: "env" })]);
    expect(said[0]).toBe("Holding a cable from Amp in. Choose an output, or press Escape.");
    expect(events).toEqual([{ _tag: "Patched", from: "env", to: "amp" }]);
  });

  it("swaps the held end when another port of the same kind is chosen", () => {
    const { hold, events, said } = play([Move.Press({ port: "osc" }), Move.Press({ port: "lfo" })]);
    expect(hold).toEqual(Hold.Holding({ end: "lfo" }));
    expect(events).toEqual([]);
    expect(said[1]).toBe("Holding a cable from LFO out instead.");
  });

  it("puts the cable down when its own port is chosen again, or on Escape", () => {
    expect(play([Move.Press({ port: "osc" }), Move.Press({ port: "osc" })]).hold).toEqual(
      Hold.Idle(),
    );
    const cancelled = play([Move.Press({ port: "osc" }), Move.Cancel()]);
    expect(cancelled.hold).toEqual(Hold.Idle());
    expect(cancelled.said[1]).toBe("Put the cable down.");
    expect(cancelled.events).toEqual([]);
  });

  it("replaces an input's cable, saying what it replaced, unpatching first", () => {
    const { cables, events, said } = play(
      [Move.Press({ port: "lfo" }), Move.Press({ port: "filter" })],
      [{ from: "osc", to: "filter" }],
    );
    expect(events).toEqual([
      { _tag: "Unpatched", from: "osc", to: "filter" },
      { _tag: "Patched", from: "lfo", to: "filter" },
    ]);
    expect(said[1]).toBe("LFO out to Filter in, replacing Oscillator out.");
    expect(cables).toEqual([{ from: "lfo", to: "filter" }]);
  });

  it("lets one output feed several inputs", () => {
    const { cables } = play([
      Move.Press({ port: "osc" }),
      Move.Press({ port: "filter" }),
      Move.Press({ port: "osc" }),
      Move.Press({ port: "amp" }),
    ]);
    expect(cables).toEqual([
      { from: "osc", to: "filter" },
      { from: "osc", to: "amp" },
    ]);
  });

  it("does nothing new when the same cable is made twice", () => {
    const { events, said } = play(
      [Move.Press({ port: "osc" }), Move.Press({ port: "filter" })],
      [{ from: "osc", to: "filter" }],
    );
    expect(events).toEqual([]);
    expect(said[1]).toBe("Oscillator out is already joined to Filter in.");
  });

  it("lifts a patched input's cable, still held by its output", () => {
    const { hold, events, said } = play(
      [Move.Press({ port: "filter" })],
      [{ from: "osc", to: "filter" }],
    );
    expect(events).toEqual([{ _tag: "Unpatched", from: "osc", to: "filter" }]);
    expect(hold).toEqual(Hold.Holding({ end: "osc" }));
    expect(said[0]).toBe(
      "Lifted the cable from Filter in. It is still in Oscillator out: choose another input, or press Escape.",
    );
  });

  it("unpatches an input, or every cable from an output", () => {
    const start = [
      { from: "osc", to: "filter" },
      { from: "osc", to: "amp" },
      { from: "lfo", to: "cutoff" },
    ];
    const input = play([Move.Unpatch({ port: "cutoff" })], start);
    expect(input.cables).toEqual(start.slice(0, 2));
    expect(input.said[0]).toBe("Unpatched LFO out from Cutoff in.");
    const output = play([Move.Unpatch({ port: "osc" })], start);
    expect(output.cables).toEqual(start.slice(2));
    expect(output.said[0]).toBe("Unpatched 2 cables from Oscillator out.");
    expect(play([Move.Unpatch({ port: "env" })], start).said[0]).toBe("Envelope out has no cable.");
  });

  it("keeps a picture cable in hand at an audio input, and says what it needs", () => {
    const { hold, cables, said } = play([
      Move.Press({ port: "milk" }),
      Move.Press({ port: "filter" }),
    ]);
    expect(cables).toEqual([]);
    expect(hold).toEqual(Hold.Holding({ end: "milk" }));
    expect(said.at(-1)).toBe(
      "Filter in is not for a picture. Choose an input for a picture, or press Escape.",
    );
    // Then on to where it can go.
    const done = play([
      Move.Press({ port: "milk" }),
      Move.Press({ port: "filter" }),
      Move.Press({ port: "screen" }),
    ]);
    expect(done.cables).toEqual([{ from: "milk", to: "screen" }]);
  });

  it("refuses an audio cable at a picture input, from either end", () => {
    const { hold, cables, said } = play([
      Move.Press({ port: "screen" }),
      Move.Press({ port: "osc" }),
    ]);
    expect(cables).toEqual([]);
    expect(hold).toEqual(Hold.Holding({ end: "screen" }));
    expect(said.at(-1)).toBe(
      "Oscillator out is not for a picture. Choose an output for a picture, or press Escape.",
    );
  });

  it("patches audio and control into each other, as voltages do", () => {
    expect(play([Move.Press({ port: "env" }), Move.Press({ port: "amp" })]).cables).toEqual([
      { from: "env", to: "amp" },
    ]);
    expect(play([Move.Press({ port: "osc" }), Move.Press({ port: "cutoff" })]).cables).toEqual([
      { from: "osc", to: "cutoff" },
    ]);
    expect(joinable("Audio", "Control")).toBe(true);
    expect(joinable("Picture", "Audio")).toBe(false);
    expect(joinable("Picture", "Picture")).toBe(true);
  });

  it("ignores a port it does not know", () => {
    const { hold, events, said } = play([Move.Press({ port: "nowhere" })]);
    expect([hold, events, said]).toEqual([Hold.Idle(), [], [""]]);
  });
});

describe("normalled inputs", () => {
  // Cutoff in takes the envelope, and Amp in the filter... from the oscillator, by default.
  const normals = [
    { from: "env", to: "cutoff" },
    { from: "osc", to: "amp" },
  ];
  const step = (hold: Hold, move: Move, cables: ReadonlyArray<Cable>) =>
    patchStep(hold, move, ports, cables, normals);

  it("are in force only while their input has no cable", () => {
    expect(normalsInForce(normals, [])).toEqual(normals);
    expect(normalsInForce(normals, [{ from: "lfo", to: "cutoff" }])).toEqual([
      { from: "osc", to: "amp" },
    ]);
  });

  it("says a cable into a normalled input takes the place of its default", () => {
    const held = step(Hold.Idle(), Move.Press({ port: "lfo" }), []);
    const joined = step(held.hold, Move.Press({ port: "cutoff" }), []);
    expect(joined.events).toEqual([{ _tag: "Patched", from: "lfo", to: "cutoff" }]);
    expect(joined.say).toBe("LFO out to Cutoff in, in place of its default, Envelope out.");
    // A cable from the default's own output is simply joined.
    const same = step(
      step(Hold.Idle(), Move.Press({ port: "env" }), []).hold,
      Move.Press({ port: "cutoff" }),
      [],
    );
    expect(same.say).toBe("Envelope out to Cutoff in.");
  });

  it("says the default comes back when the cable comes out", () => {
    expect(
      step(Hold.Idle(), Move.Unpatch({ port: "cutoff" }), [{ from: "lfo", to: "cutoff" }]).say,
    ).toBe("Unpatched LFO out from Cutoff in. Cutoff in takes Envelope out again.");
    expect(
      step(Hold.Idle(), Move.Unpatch({ port: "lfo" }), [
        { from: "lfo", to: "cutoff" },
        { from: "lfo", to: "filter" },
      ]).say,
    ).toBe("Unpatched 2 cables from LFO out. Cutoff in takes Envelope out again.");
  });

  it("never change which cables are joined or taken out, only what is said", () => {
    const id = fc.constantFrom(...ports.map((port) => port.id));
    const move = fc.oneof(
      id.map((port) => Move.Press({ port })),
      fc.constant(Move.Cancel()),
      id.map((port) => Move.Unpatch({ port })),
    );
    fc.assert(
      fc.property(fc.array(move, { maxLength: 30 }), (sequence) => {
        let [hold, cables]: [Hold, ReadonlyArray<Cable>] = [Hold.Idle(), []];
        for (const each of sequence) {
          const plain = patchStep(hold, each, ports, cables);
          const normalled = step(hold, each, cables);
          expect(normalled.events).toEqual(plain.events);
          expect(normalled.hold).toEqual(plain.hold);
          [hold, cables] = [plain.hold, applyPatch(cables, plain.events)];
        }
      }),
    );
  });
});

describe("whatever the user does", () => {
  const id = fc.constantFrom(...ports.map((port) => port.id), "nowhere");
  const move = fc.oneof(
    { weight: 6, arbitrary: id.map((port) => Move.Press({ port })) },
    { weight: 1, arbitrary: fc.constant(Move.Cancel()) },
    { weight: 1, arbitrary: id.map((port) => Move.Unpatch({ port })) },
  );
  const moves = fc.array(move, { maxLength: 40 });

  it("only ever joins an output to an input", () => {
    fc.assert(
      fc.property(moves, (sequence) => {
        for (const event of play(sequence).events) {
          expect(direction(event.from)).toBe("Out");
          expect(direction(event.to)).toBe("In");
        }
      }),
    );
  });

  it("only ever joins ports for the same kind of signal", () => {
    fc.assert(
      fc.property(moves, (sequence) => {
        for (const event of play(sequence).events) {
          expect(joinable(kind(event.from), kind(event.to))).toBe(true);
        }
      }),
    );
  });

  it("never gives an input two cables, or makes the same cable twice", () => {
    fc.assert(
      fc.property(moves, (sequence) => {
        const { cables } = play(sequence);
        const inputs = cables.map((cable) => cable.to);
        expect(new Set(inputs).size).toBe(inputs.length);
      }),
    );
  });

  it("only unpatches cables that are there", () => {
    fc.assert(
      fc.property(moves, (sequence) => {
        sequence.reduce(
          (state, step) => {
            const outcome = patchStep(state.hold, step, ports, state.cables);
            let cables = state.cables;
            for (const event of outcome.events) {
              const there = cables.some(
                (cable) => cable.from === event.from && cable.to === event.to,
              );
              expect(there).toBe(event._tag === "Unpatched");
              cables = applyPatch(cables, [event]);
            }
            return { hold: outcome.hold, cables };
          },
          { hold: Hold.Idle() as Hold, cables: [] as ReadonlyArray<Cable> },
        );
      }),
    );
  });

  it("puts any held cable down on Escape, and changes nothing else", () => {
    fc.assert(
      fc.property(moves, (sequence) => {
        const before = play(sequence);
        const outcome = patchStep(before.hold, Move.Cancel(), ports, before.cables);
        expect(outcome.hold).toEqual(Hold.Idle());
        expect(outcome.events).toEqual([]);
      }),
    );
  });

  it("names both ends whenever it joins a cable", () => {
    fc.assert(
      fc.property(moves, (sequence) => {
        sequence.reduce(
          (state, step) => {
            const outcome = patchStep(state.hold, step, ports, state.cables);
            for (const event of outcome.events.filter((e) => e._tag === "Patched")) {
              expect(outcome.say).toContain(label(event.from));
              expect(outcome.say).toContain(label(event.to));
            }
            return {
              hold: outcome.hold,
              cables: applyPatch(state.cables, outcome.events),
            };
          },
          { hold: Hold.Idle() as Hold, cables: [] as ReadonlyArray<Cable> },
        );
      }),
    );
  });
});
