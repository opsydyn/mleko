import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator, Story } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { Tick } from "./feedback.ts";
import { lampOf, Message, Port, PortEvent, portName } from "./port.ts";

const filter = { id: "filter", label: "Filter in", direction: "In" as const, joined: [] };
const osc = { id: "osc", label: "Oscillator out", direction: "Out" as const, joined: [] };
const button = (name: string) => HtmlLocator.role("button", { name });

it("names a normalled input for its default while nothing is plugged in", () => {
  expect(portName("Envelope gate in", [], "Sequencer gate out")).toBe(
    "Envelope gate in, taking Sequencer gate out by default",
  );
  expect(portName("Envelope gate in", ["LFO out"], "Sequencer gate out")).toBe(
    "Envelope gate in, joined to LFO out",
  );
});

it.effect("marks a normalled input only while its default is in force", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Port, { ...filter, normal: "Oscillator out" });
    s.expect(button("Filter in, taking Oscillator out by default"))
      .toHaveAttributes({ "data-normalled": "" })
      .props({ ...filter, normal: "Oscillator out", joined: ["LFO out"] })
      .expect(button("Filter in, joined to LFO out"))
      .toHaveAttributes({ "data-normalled": false });
  }),
);

it("names a port for what it is joined to, in a list a person would say", () => {
  expect(portName("Filter in", [])).toBe("Filter in");
  expect(portName("Filter in", ["Oscillator out"])).toBe("Filter in, joined to Oscillator out");
  expect(portName("Oscillator out", ["Filter in", "Amp in"])).toBe(
    "Oscillator out, joined to Filter in and Amp in",
  );
  expect(portName("LFO out", ["Cutoff in", "Pan in", "Amp in"])).toBe(
    "LFO out, joined to Cutoff in, Pan in and Amp in",
  );
});

it("lights its lamp by level: control signals green above zero and red below", () => {
  expect(lampOf(0.5, "Control")).toEqual({ polarity: "Positive", strength: 0.5 });
  expect(lampOf(-0.3, "Control")).toEqual({ polarity: "Negative", strength: 0.3 });
  // Audio swings both ways many times a second: its lamp shows how loud, not which way.
  expect(lampOf(-0.6, "Audio")).toEqual({ polarity: "Positive", strength: 0.6 });
  // Below the noise floor, or with nothing reported, the lamp is dark.
  expect(lampOf(0.01, "Control")).toEqual({ polarity: "Off", strength: 0 });
  expect(lampOf(undefined, "Audio")).toEqual({ polarity: "Off", strength: 0 });
  expect(lampOf(4, "Control")).toEqual({ polarity: "Positive", strength: 1 });
  expect(lampOf(Number.NaN, "Control")).toEqual({ polarity: "Off", strength: 0 });
});

it.effect("is a button named for its cables, marked with its id and direction", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Port, filter);
    s.expect(button("Filter in"))
      .toHaveAttributes({
        type: "button",
        "data-port": "filter",
        "data-direction": "In",
        "data-plugs": "0",
        "aria-pressed": false,
      })
      .props({ ...filter, joined: ["Oscillator out"], plugs: ["#d8452b"] })
      .expect(button("Filter in, joined to Oscillator out"))
      .toHaveAttribute("data-plugs", "1");
  }),
);

it.effect("takes a press, Escape and Delete from the keyboard, and no other keys", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Port, osc);
    const port = button("Oscillator out");
    s.click(port)
      .emitted(PortEvent.Pressed())
      .keydown(port, "Enter")
      .emitted(PortEvent.Pressed())
      .keydown(port, " ")
      .emitted(PortEvent.Pressed())
      .keydown(port, "Escape")
      .emitted(PortEvent.Cancelled())
      .keydown(port, "Delete")
      .emitted(PortEvent.Unpatched())
      .keydown(port, "Backspace")
      .emitted(PortEvent.Unpatched())
      .keydown(port, "a")
      .expectIgnored()
      .keydown(port, "Tab")
      .expectIgnored();
  }),
);

it.effect("shows the end that is held, and which ports would take it", () =>
  Effect.gen(function* () {
    const held = { id: "osc", direction: "Out" as const };
    // The held end itself: pressed, as a toggle is.
    const s = yield* HtmlScene.make(Port, { ...osc, held });
    s.expect(button("Oscillator out"))
      .toHaveAttributes({ "aria-pressed": "true", "data-held": "", "data-accepts": false })
      // An input would take the cable.
      .props({ ...filter, held })
      .expect(button("Filter in"))
      .toHaveAttributes({ "aria-pressed": "false", "data-held": false, "data-accepts": "" })
      // Another output would not: it would only swap which end is held.
      .props({ ...osc, id: "lfo", label: "LFO out", held })
      .expect(button("LFO out"))
      .toHaveAttributes({ "data-accepts": false })
      // Put down, nothing is pressed or marked.
      .props(filter)
      .expect(button("Filter in"))
      .toHaveAttributes({ "aria-pressed": false, "data-accepts": false });
  }),
);

it.effect("offers a held cable only the ports that carry its kind of signal", () =>
  Effect.gen(function* () {
    const picture = { id: "milk", direction: "Out" as const, kind: "Picture" as const };
    const screen = { id: "screen", label: "Screen in", direction: "In" as const, joined: [] };
    const s = yield* HtmlScene.make(Port, { ...filter, held: picture });
    s.expect(button("Filter in"))
      .toHaveAttributes({ "data-kind": "Audio", "data-accepts": false })
      .props({ ...screen, kind: "Picture", held: picture })
      .expect(button("Screen in"))
      .toHaveAttributes({ "data-kind": "Picture", "data-accepts": "" })
      // Audio and control are both voltages: an audio cable is offered a control input.
      .props({ ...filter, kind: "Control", held: { id: "osc", direction: "Out" } })
      .expect(button("Filter in"))
      .toHaveAttributes({ "data-kind": "Control", "data-accepts": "" })
      // An audio cable is not offered a picture input.
      .props({ ...screen, kind: "Picture", held: { id: "osc", direction: "Out" } })
      .expect(button("Screen in"))
      .toHaveAttributes({ "data-accepts": false });
  }),
);

it.effect("marks its lamp's polarity for the skin to light", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Port, { ...osc, level: -0.5, kind: "Control" as const });
    s.expect(button("Oscillator out"))
      .toHaveAttribute("data-polarity", "Negative")
      .props({ ...osc, level: 0.8, kind: "Control" as const })
      .expect(button("Oscillator out"))
      .toHaveAttribute("data-polarity", "Positive")
      .props(osc)
      .expect(button("Oscillator out"))
      .toHaveAttribute("data-polarity", "Off");
  }),
);

// The skin's conditions test the part they style, so each lit part carries its own state.
// Marking only the button once left a negative control voltage lit green.
const part = (name: string, value?: string) =>
  Locator.and(Locator.tag("span"), Locator.attr(name, value));

it.effect("carries its state on the parts that show it: lamp, bore and washer", () =>
  Effect.gen(function* () {
    const held = { id: "osc", direction: "Out" as const };
    const s = yield* HtmlScene.make(Port, { ...osc, held, level: -0.5, kind: "Control" as const });
    s.expect(part("data-polarity", "Negative"))
      .toHaveAttribute("data-polarity", "Negative")
      .expect(part("data-held"))
      .toHaveAttribute("data-held", "")
      .props({ ...filter, held })
      .expect(part("data-accepts"))
      .toHaveAttribute("data-accepts", "");
  }),
);

it.effect("seats a plug with a click, and asks for frames only while it moves", () =>
  Effect.gen(function* () {
    const s = yield* Story.make(Port, { ...filter, feedback: true });
    expect(s.subscriptions).toHaveLength(1);
    s.props({ ...filter, feedback: true, joined: ["Oscillator out"], plugs: ["#d8452b"] });
    expect(s.subscriptions).toHaveLength(2);
    for (let frame = 0; frame < 120 && s.pending.length === 0; frame++)
      s.send(Message.Frame({ delta: 16 }));
    s.expectExact(Tick).resolve(Tick, undefined);
    expect(s.model.seat).toBe(1);
    expect(s.subscriptions).toHaveLength(1);
  }),
);

it.effect("starts seated when it loads already patched, so a loaded patch does not animate", () =>
  Effect.gen(function* () {
    const s = yield* Story.make(Port, { ...filter, joined: ["Oscillator out"] });
    expect(s.model.seat).toBe(1);
    expect(s.subscriptions).toHaveLength(1);
  }),
);
