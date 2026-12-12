import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import {
  Cables,
  CablesEvent,
  ChoiceEvent,
  Knob,
  KnobEvent,
  ModuleList,
  ModuleListEvent,
  PatchList,
  PatchListEvent,
  Port,
  PortEvent,
  Selector,
} from "@opsydyn/effect-knobs";
import { Effect } from "effect";

import { dropStateOf, firstModel, inHand, Message, step, Voice } from "./rack";

const status = (s: { get: (locator: Locator.Locator) => Locator.Node }) =>
  Locator.textOf(
    s.get(Locator.inside(Locator.attr("data-voice-status"), HtmlLocator.role("status"))),
  );
const screen = (name: string) => HtmlLocator.role("img", { name });

it.effect("racks six modules in two rows, patched as a basic voice", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Voice, {});
    const order = s
      .all(Locator.attr("data-rack-module"))
      .map((node) => node.attrs?.["data-rack-module"]);
    expect(order).toEqual(["osc", "vcf", "env", "lfo", "seq", "mix"]);
    s.expect(HtmlLocator.role("group", { name: "Voice" })).toExist();
    s.expect(screen("Low-pass filter, 24 dB per octave, cutoff 1.2 kHz, resonance 45%")).toExist();
    s.expect(HtmlLocator.role("button", { name: "Basic voice" })).toHaveAttributes({
      "aria-pressed": "true",
    });
  }),
);

it.effect("moves the filter's screen as its knobs and mode switch are turned", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Voice, {});
    s.childEmit(Knob, "cutoff", KnobEvent.Changed({ value: 500 }))
      .childEmit(Knob, "resonance", KnobEvent.Changed({ value: 0.9 }))
      .childEmit(Selector, "mode", ChoiceEvent.Selected({ value: "High", index: 1 }));
    s.expect(screen("High-pass filter, 24 dB per octave, cutoff 500 Hz, resonance 90%")).toExist();
    s.childEmit(Knob, "attack", KnobEvent.Changed({ value: 1200 }));
    s.expect(screen("Envelope: attack 1.2 s, decay 300 ms, sustain 60%, release 800 ms")).toExist();
  }),
);

it.effect("patches from the ports and the cables, and says what it did", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Voice, {});
    s.childEmit(Port, "lfo-out", PortEvent.Pressed());
    expect(status(s)).toBe("Holding a cable from LFO out. Choose an input, or press Escape.");
    // Let go over a port, by the cables' drag, it lands as a press would.
    s.childEmit(Cables, "cables", CablesEvent.Pressed({ port: "mix-2" }));
    expect(status(s)).toBe("LFO out to Mixer in 2.");
    s.childEmit(Port, "osc-square", PortEvent.Pressed()).childEmit(
      Cables,
      "cables",
      CablesEvent.Cancelled(),
    );
    expect(status(s)).toBe("Put the cable down.");
    s.childEmit(Port, "vcf-in", PortEvent.Unpatched());
    expect(status(s)).toBe("Unpatched Oscillator saw out from Filter in.");
  }),
);

it.effect("takes a cable out from the patch list, by name", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Voice, {});
    s.childEmit(PatchList, "patch", PatchListEvent.Unpatched({ from: "vcf-out", to: "mix-1" }));
    expect(status(s)).toBe("Unpatched Filter out from Mixer in 1.");
  }),
);

it("lays the cables out again when a module moves, and not when the row is full", () => {
  const moved = step(firstModel, Message.Moved({ id: "lfo", row: 0, index: 0 }));
  expect(moved.rows[0]!.map((module) => module.id)).toEqual(["lfo", "osc", "vcf", "env"]);
  expect(moved.layout).toBe(firstModel.layout + 1);
  // The sequencer is 20 units and the top row has 8 to spare: it stays where it is.
  const refused = step(firstModel, Message.Moved({ id: "seq", row: 0, index: 0 }));
  expect(refused.rows).toEqual(firstModel.rows);
  expect(refused.layout).toBe(firstModel.layout);
});

it("draws the held cable from its port, in its colour, and none when nothing is held", () => {
  expect(inHand(firstModel)).toEqual({});
  const held = step(firstModel, Message.Plugged({ port: "lfo-out", move: "Pressed" }));
  expect(inHand(held)).toEqual({ held: { port: "lfo-out", colour: held.patch.colour } });
  expect(held.patch.colour).toBeDefined();
});

it("takes out only the cable named, leaving the output's other cables in", () => {
  const twice = [
    Message.Plugged({ port: "osc-saw", move: "Pressed" }),
    Message.Plugged({ port: "mix-2", move: "Pressed" }),
    Message.Unpatched({ from: "osc-saw", to: "vcf-in" }),
  ].reduce(step, firstModel);
  const fromSaw = twice.patch.cables.filter((cable) => cable.from === "osc-saw");
  expect(fromSaw.map((cable) => cable.to)).toEqual(["mix-2"]);
  expect(twice.patch.cables).toHaveLength(firstModel.patch.cables.length);
});

it.effect("loads a preset patch, and holds the cables still when asked", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Voice, {});
    s.click(HtmlLocator.role("button", { name: "Wobble" }));
    expect(status(s)).toBe("Loaded the Wobble patch: 4 cables.");
    s.expect(HtmlLocator.role("button", { name: "Wobble" })).toHaveAttributes({
      "aria-pressed": "true",
    });
    s.click(HtmlLocator.role("button", { name: "Reduced motion" }));
    s.expect(HtmlLocator.role("button", { name: "Reduced motion" })).toHaveAttributes({
      "aria-pressed": "true",
    });
  }),
);

it.effect("shows, dims or hides the patched cables from a key bank", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Voice, {});
    const key = (name: string) => HtmlLocator.role("button", { name });
    s.expect(HtmlLocator.role("group", { name: "Cables" })).toExist();
    s.expect(key("Shown")).toHaveAttributes({ "aria-pressed": "true" });
    s.click(key("Dimmed"));
    s.expect(key("Dimmed")).toHaveAttributes({ "aria-pressed": "true" });
    s.expect(key("Shown")).toHaveAttributes({ "aria-pressed": "false" });
    s.click(key("Hidden"));
    s.expect(key("Hidden")).toHaveAttributes({ "aria-pressed": "true" });
    // The patch list reads the patch whatever is seen.
    expect(step(firstModel, Message.Seen({ visibility: "Hidden" })).patch).toEqual(
      firstModel.patch,
    );
  }),
);

it("marks every module ready while a file is over the rack, and lights the one it is over", () => {
  const over = (model: typeof firstModel) => ["osc", "vcf"].map((id) => dropStateOf(model, id));
  expect(over(firstModel)).toEqual(["Hidden", "Hidden"]);
  const onRack = step(firstModel, Message.FileEntered({ target: "rack" }));
  expect(over(onRack)).toEqual(["Ready", "Ready"]);
  // Into a module: the rack's leave and the module's enter may come in either order.
  const intoOsc = [
    Message.FileLeft({ target: "rack" }),
    Message.FileEntered({ target: "osc" }),
  ].reduce(step, onRack);
  const intoOscLate = [
    Message.FileEntered({ target: "osc" }),
    Message.FileLeft({ target: "rack" }),
  ].reduce(step, onRack);
  expect(over(intoOsc)).toEqual(["Over", "Ready"]);
  expect(over(intoOscLate)).toEqual(["Over", "Ready"]);
  // Out of the window altogether.
  expect(over(step(intoOsc, Message.FileLeft({ target: "osc" })))).toEqual(["Hidden", "Hidden"]);
});

it("says what was dropped on a module, and puts every well away", () => {
  const dropped = step(
    step(firstModel, Message.FileEntered({ target: "osc" })),
    Message.FileDropped({ module: "osc", names: ["nebula.milk"] }),
  );
  expect(dropped.patch.said).toBe("Oscillator took nebula.milk. This story keeps no files.");
  expect(dropStateOf(dropped, "osc")).toBe("Hidden");
});

it("takes a module out with its cables, puts it back unpatched, and says why it cannot", () => {
  const out = step(firstModel, Message.Removed({ id: "env" }));
  expect(out.rows.flat().map((module) => module.id)).not.toContain("env");
  // The sequencer's gate and the filter's envelope both ran to the envelope.
  expect(out.patch.cables.map((cable) => `${cable.from}>${cable.to}`)).toEqual([
    "seq-pitch>osc-pitch",
    "osc-saw>vcf-in",
    "vcf-out>mix-1",
  ]);
  expect(out.patch.said).toBe("Removed Envelope, and its 2 cables.");
  expect(out.layout).toBe(firstModel.layout + 1);
  // A preset loaded meanwhile patches only what is in the rack.
  expect(step(out, Message.Loaded({ preset: "Basic voice" })).patch.cables).toHaveLength(3);
  const back = step(out, Message.Added({ id: "env" }));
  expect(back.rows.flat().map((module) => module.id)).toContain("env");
  expect(back.patch.cables).toHaveLength(3);
  expect(back.patch.said).toBe("Added Envelope.");
  // Already in: the rack is unchanged, and says why.
  const again = step(back, Message.Added({ id: "env" }));
  expect(again.rows).toBe(back.rows);
  expect(again.patch.said).toBe("Envelope is in the rack already.");
});

it.effect("takes a module out from the module list, by name", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Voice, {});
    s.childEmit(ModuleList, "modules", ModuleListEvent.Removed({ id: "lfo" }));
    expect(status(s)).toBe("Removed LFO.");
    expect(
      s.all(Locator.attr("data-rack-module")).map((node) => node.attrs?.["data-rack-module"]),
    ).not.toContain("lfo");
  }),
);
