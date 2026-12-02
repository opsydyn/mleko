import { expect, it } from "@effect/vitest";
import { Effect, Fiber, Match, Schema, Stream } from "effect";

import {
  arm,
  boundTo,
  describeSource,
  disarm,
  emptyRouter,
  encode,
  lampsFor,
  midiEvents,
  parse,
  pickupTolerance,
  released,
  route,
  unbind,
  type MidiEvent,
  type Router,
} from "./midi.ts";

const cc = (controller: number, value: number, channel = 0) =>
  parse([0xb0 | channel, controller, value]);
const at = (positions: Readonly<Record<string, number>>) => (name: string) => positions[name];
// A router with `name` already learned from controller 7.
const learnt = (name = "gain") => route(arm(emptyRouter, name), cc(7, 0), at({})).router;

it("reads a control change, a note on and a note off, with their channel", () => {
  expect(parse([0xb2, 7, 100])).toEqual({
    _tag: "ControlChange",
    channel: 2,
    controller: 7,
    value: 100,
  });
  expect(parse([0x90, 60, 127])).toEqual({ _tag: "NoteOn", channel: 0, note: 60, velocity: 127 });
  expect(parse([0x8f, 60, 0])).toEqual({ _tag: "NoteOff", channel: 15, note: 60 });
  // A note on at no velocity is how many controllers say note off.
  expect(parse([0x93, 61, 0])).toEqual({ _tag: "NoteOff", channel: 3, note: 61 });
});

it("sets aside what it does not handle, and what is cut short", () => {
  expect(parse([0xfe])).toEqual({ _tag: "Other" });
  expect(parse([0xe0, 0, 64])).toEqual({ _tag: "Other" });
  expect(parse([0xb0, 7])).toEqual({ _tag: "Other" });
  expect(parse([])).toEqual({ _tag: "Other" });
  // A data byte with its top bit set is not a data byte.
  expect(parse([0xb0, 7, 200])).toEqual({ _tag: "Other" });
});

it("writes a message back as the bytes it was read from", () => {
  expect(encode(parse([0xb2, 7, 100]))).toEqual([0xb2, 7, 100]);
  expect(encode(parse([0x90, 60, 127]))).toEqual([0x90, 60, 127]);
  expect(encode(parse([0x8f, 60, 0]))).toEqual([0x8f, 60, 0]);
  expect(encode(parse([0xf8]))).toEqual([0xf8]);
  expect(encode(parse([0xfa]))).toEqual([0xfa]);
  expect(encode(parse([0xe0, 0, 64]))).toEqual([]);
});

it.prop(
  "reads back any control change it writes",
  {
    channel: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 15 })),
    controller: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 127 })),
    value: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 127 })),
  },
  ({ channel, controller, value }) => {
    const message = parse([0xb0 | channel, controller, value]);
    expect(parse(encode(message))).toEqual(message);
  },
);

it("names a source the way a controller's manual would", () => {
  expect(describeSource("cc:0:7")).toBe("CC 7 · ch 1");
  expect(describeSource("cc:15:120")).toBe("CC 120 · ch 16");
});

it("binds the armed control to the next controller that moves", () => {
  const armed = arm(emptyRouter, "gain");
  expect(armed.armed).toBe("gain");
  const heard = route(armed, cc(7, 64), at({ gain: 0.5 }));
  expect(heard.outcome).toEqual({ _tag: "Learned", name: "gain", source: "cc:0:7" });
  expect(heard.router.armed).toBeUndefined();
  expect(boundTo(heard.router, "gain")).toBe("cc:0:7");
  // The same controller on another channel is another source.
  expect(boundTo(route(arm(emptyRouter, "gain"), cc(7, 64, 3), at({})).router, "gain")).toBe(
    "cc:3:7",
  );
});

it("waits through anything that is not a controller while armed", () => {
  const armed = arm(emptyRouter, "gain");
  const heard = route(armed, parse([0x90, 60, 127]), at({}));
  expect(heard.outcome).toEqual({ _tag: "Ignored" });
  expect(heard.router).toEqual(armed);
  expect(disarm(armed).armed).toBeUndefined();
});

it("keeps one controller to one control, and one control to one controller", () => {
  const first = learnt("gain");
  // The same controller, learned for another control, leaves the first.
  const moved = route(arm(first, "filter"), cc(7, 10), at({})).router;
  expect(boundTo(moved, "filter")).toBe("cc:0:7");
  expect(boundTo(moved, "gain")).toBeUndefined();
  // Another controller, learned for the same control, replaces the first.
  const replaced = route(arm(first, "gain"), cc(9, 10), at({})).router;
  expect(boundTo(replaced, "gain")).toBe("cc:0:9");
  expect(Object.keys(replaced.bindings)).toEqual(["cc:0:9"]);
  expect(Object.keys(replaced.hands)).toEqual(["cc:0:9"]);
  expect(unbind(replaced, "gain")).toEqual(emptyRouter);
});

it("ignores a controller nothing is bound to", () => {
  const router = learnt();
  const heard = route(router, cc(99, 64), at({ gain: 0.5 }));
  expect(heard.outcome).toEqual({ _tag: "Ignored" });
  expect(heard.router).toEqual(router);
});

it("waits for the hardware to reach the screen's value before it moves anything", () => {
  // Learned with the hardware at the bottom, and the screen at half way.
  const router = learnt();
  const screen = at({ gain: 0.5 });
  const low = route(router, cc(7, 20), screen);
  expect(low.outcome).toEqual({ _tag: "Waiting", name: "gain" });
  const closer = route(low.router, cc(7, 50), screen);
  expect(closer.outcome).toEqual({ _tag: "Waiting", name: "gain" });
  // Within the tolerance of the screen's value: caught.
  const there = route(closer.router, cc(7, 63), screen);
  expect(there.outcome).toEqual({ _tag: "Moved", name: "gain", position: 63 / 127 });
  // Once caught it follows wherever the hardware goes.
  const away = route(there.router, cc(7, 127), at({ gain: 63 / 127 }));
  expect(away.outcome).toEqual({ _tag: "Moved", name: "gain", position: 1 });
});

it("catches a control the hardware jumps straight across", () => {
  const screen = at({ gain: 0.5 });
  const below = route(learnt(), cc(7, 20), screen);
  // A fast turn can skip the values near the screen's altogether.
  const above = route(below.router, cc(7, 100), screen);
  expect(above.outcome).toEqual({ _tag: "Moved", name: "gain", position: 100 / 127 });
});

it("does not treat the tolerance as wider than it is", () => {
  const screen = at({ gain: 0.5 });
  const just = 0.5 - pickupTolerance;
  const outside = Math.floor(just * 127) - 1;
  expect(route(learnt(), cc(7, outside), screen).outcome).toEqual({
    _tag: "Waiting",
    name: "gain",
  });
});

it("lets go when the control is moved on screen, and not for a nudge", () => {
  const screen = at({ gain: 0.5 });
  const caught = route(learnt(), cc(7, 64), screen).router;
  expect(caught.hands["cc:0:7"]?.caught).toBe(true);
  // Dragged well away on screen: the hardware must come and find it again.
  const let_go = released(caught, "gain", 0.9);
  expect(let_go.hands["cc:0:7"]?.caught).toBe(false);
  expect(route(let_go, cc(7, 66), at({ gain: 0.9 })).outcome).toEqual({
    _tag: "Waiting",
    name: "gain",
  });
  // Moved by less than the tolerance: still in hand.
  expect(released(caught, "gain", 64 / 127 + pickupTolerance / 2).hands["cc:0:7"]?.caught).toBe(
    true,
  );
  // A control nothing is bound to changes nothing.
  expect(released(caught, "filter", 0.9)).toEqual(caught);
});

it("follows a control with no value on screen from the first message", () => {
  const heard = route(learnt(), cc(7, 90), at({}));
  expect(heard.outcome).toEqual({ _tag: "Moved", name: "gain", position: 90 / 127 });
});

it("says what each bound controller's lights should show", () => {
  const two = route(arm(learnt("gain"), "filter"), cc(9, 0), at({})).router;
  expect(lampsFor(two, at({ gain: 0.5, filter: 1 }))).toEqual({ "cc:0:7": 64, "cc:0:9": 127 });
  // A bound control with nothing on screen has nothing to show.
  expect(lampsFor(two, at({ gain: 0 }))).toEqual({ "cc:0:7": 0 });
  expect(lampsFor(emptyRouter, at({ gain: 0.5 }))).toEqual({});
});

const anyRoute = {
  controller: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 127 })),
  values: Schema.Array(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 127 }))).check(
    Schema.isMaxLength(24),
  ),
  screen: Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 })),
};
it.prop(
  "never moves a control it was not taught, and never past its travel",
  anyRoute,
  ({ controller, values, screen }) => {
    let router: Router = learnt();
    for (const value of values) {
      const heard = route(router, cc(controller, value), at({ gain: screen }));
      router = heard.router;
      const outcome = heard.outcome;
      expect(outcome._tag === "Ignored").toBe(controller !== 7);
      const position = Match.value(outcome).pipe(
        Match.tag("Moved", (moved) => moved.position),
        Match.orElse(() => 0),
      );
      expect(position).toBeGreaterThanOrEqual(0);
      expect(position).toBeLessThanOrEqual(1);
    }
    expect(Object.keys(router.bindings)).toEqual(["cc:0:7"]);
  },
);

// A stand-in for the browser's MIDI access: ports that can be listened to and sent to.
const port = (name: string) => {
  const target = new EventTarget();
  const sent: Array<ReadonlyArray<number>> = [];
  return Object.assign(target, {
    name,
    sent,
    send: (bytes: ReadonlyArray<number>) => {
      sent.push([...bytes]);
    },
    say: (bytes: ReadonlyArray<number>) => {
      target.dispatchEvent(
        Object.assign(new Event("midimessage"), { data: Uint8Array.from(bytes) }),
      );
    },
  });
};
const access = (inputs: ReadonlyArray<ReturnType<typeof port>>, outputs = [port("Lights")]) =>
  Object.assign(new EventTarget(), {
    inputs: new Map(inputs.map((input) => [input.name, input])),
    outputs: new Map(outputs.map((output) => [output.name, output])),
  }) as unknown as MIDIAccess;
const settle = Effect.promise(() => new Promise<void>((done) => setTimeout(done, 5)));

it.effect("reports the ports it opened, then every message they send", () =>
  Effect.gen(function* () {
    const keys = port("Keys");
    const events: Array<MidiEvent> = [];
    const reading = yield* Effect.forkChild(
      Stream.runForEach(
        midiEvents(() => Promise.resolve(access([keys])), Stream.empty),
        (event) => Effect.sync(() => events.push(event)),
      ),
    );
    yield* settle;
    keys.say([0xb0, 7, 64]);
    keys.say([0x90, 60, 127]);
    yield* settle;
    yield* Fiber.interrupt(reading);
    expect(events).toEqual([
      { _tag: "Opened", inputs: ["Keys"], outputs: ["Lights"] },
      { _tag: "Received", bytes: [0xb0, 7, 64] },
      { _tag: "Received", bytes: [0x90, 60, 127] },
    ]);
    // Once the stream is no longer read, the port is no longer listened to.
    keys.say([0xb0, 7, 1]);
    yield* settle;
    expect(events).toHaveLength(3);
  }),
);

it.effect("says so when the browser has no MIDI, or the user says no", () =>
  Effect.gen(function* () {
    const none = yield* Stream.runCollect(midiEvents(undefined, Stream.empty));
    expect([...none]).toEqual([{ _tag: "Unsupported" }]);
    const refused = yield* Stream.runCollect(
      midiEvents(() => Promise.reject(new Error("Permission denied")), Stream.empty),
    );
    expect([...refused]).toEqual([{ _tag: "Refused", reason: "Permission denied" }]);
  }),
);

it.effect("sends each light once, and again only when it changes", () =>
  Effect.gen(function* () {
    const lights = port("Lights");
    const reading = yield* Effect.forkChild(
      Stream.runDrain(
        midiEvents(
          () => Promise.resolve(access([port("Keys")], [lights])),
          Stream.make({ "cc:0:7": 64 }, { "cc:0:7": 64 }, { "cc:0:7": 65, "cc:2:9": 127 }),
        ),
      ),
    );
    yield* settle;
    yield* Fiber.interrupt(reading);
    expect(lights.sent).toEqual([
      [0xb0, 7, 64],
      [0xb0, 7, 65],
      [0xb2, 9, 127],
    ]);
  }),
);

// Pads and buttons: things that are pressed, taught from a note or from a button's CC.
const noteOn = (note: number, velocity = 100, channel = 0) =>
  parse([0x90 | channel, note, velocity]);
const noteOff = (note: number, channel = 0) => parse([0x80 | channel, note, 0]);
const pressLearnt = (name = "pad") =>
  route(arm(emptyRouter, name, "Press"), noteOn(36), at({})).router;

it("teaches a pad from the next note struck, and names it as a manual would", () => {
  const heard = route(arm(emptyRouter, "pad", "Press"), noteOn(36, 90, 9), at({}));
  expect(heard.outcome).toEqual({ _tag: "Learned", name: "pad", source: "note:9:36" });
  expect(heard.router.armed).toBeUndefined();
  expect(heard.router.bindings).toEqual({ "note:9:36": "pad" });
  // A press has no travel to catch, so no hand is kept for it.
  expect(heard.router.hands).toEqual({});
  expect(describeSource("note:9:36")).toBe("Note 36 · ch 10");
});

it("teaches a pad from a button that sends a control change", () => {
  const armed = arm(emptyRouter, "kill", "Press");
  // The button coming up is not what teaches it.
  const up = route(armed, cc(20, 0), at({}));
  expect(up.outcome).toEqual({ _tag: "Ignored" });
  expect(up.router.armed).toBe("kill");
  const down = route(armed, cc(20, 127), at({}));
  expect(down.outcome).toEqual({ _tag: "Learned", name: "kill", source: "button:0:20" });
  expect(describeSource("button:0:20")).toBe("CC 20 · ch 1 · button");
  expect(route(down.router, cc(20, 127), at({})).outcome).toEqual({
    _tag: "Pressed",
    name: "kill",
    velocity: 1,
  });
  expect(route(down.router, cc(20, 0), at({})).outcome).toEqual({ _tag: "Lifted", name: "kill" });
});

it("presses and lifts a taught pad, with how hard it was struck", () => {
  const router = pressLearnt();
  const down = route(router, noteOn(36, 127), at({}));
  expect(down.outcome).toEqual({ _tag: "Pressed", name: "pad", velocity: 1 });
  expect(down.router).toEqual(router);
  expect(route(router, noteOn(36, 64), at({})).outcome).toEqual({
    _tag: "Pressed",
    name: "pad",
    velocity: 64 / 127,
  });
  expect(route(router, noteOff(36), at({})).outcome).toEqual({ _tag: "Lifted", name: "pad" });
  // A note on at no velocity is a note off.
  expect(route(router, noteOn(36, 0), at({})).outcome).toEqual({ _tag: "Lifted", name: "pad" });
  expect(route(router, noteOn(37), at({})).outcome).toEqual({ _tag: "Ignored" });
  expect(route(router, noteOn(36, 100, 1), at({})).outcome).toEqual({ _tag: "Ignored" });
});

it("does not teach a knob from a note, or a pad from a knob being turned down", () => {
  const knob = arm(emptyRouter, "gain");
  const struck = route(knob, noteOn(36), at({}));
  expect(struck.outcome).toEqual({ _tag: "Ignored" });
  expect(struck.router).toEqual(knob);
  const pad = arm(emptyRouter, "pad", "Press");
  const lifted = route(pad, noteOff(36), at({}));
  expect(lifted.outcome).toEqual({ _tag: "Ignored" });
  expect(lifted.router).toEqual(pad);
});

it("lets a held pad go even while something else is being taught", () => {
  const teaching = arm(pressLearnt("kill"), "pad", "Press");
  const lifted = route(teaching, noteOff(36), at({}));
  expect(lifted.outcome).toEqual({ _tag: "Lifted", name: "kill" });
  expect(lifted.router.armed).toBe("pad");
});

it("gives one physical control one job, whichever way it was taught", () => {
  // Controller 20 turns a knob, then is taught as a button: the knob lets go of it.
  const asKnob = route(arm(emptyRouter, "gain"), cc(20, 10), at({})).router;
  const asButton = route(arm(asKnob, "kill", "Press"), cc(20, 127), at({})).router;
  expect(asButton.bindings).toEqual({ "button:0:20": "kill" });
  expect(asButton.hands).toEqual({});
  // And back again.
  const again = route(arm(asButton, "gain"), cc(20, 30), at({})).router;
  expect(again.bindings).toEqual({ "cc:0:20": "gain" });
  // A pad taught a second note answers only to the second.
  const moved = route(arm(pressLearnt(), "pad", "Press"), noteOn(40), at({})).router;
  expect(moved.bindings).toEqual({ "note:0:40": "pad" });
});

it("lights a pad from the screen, and sends it as the kind of message that taught it", () => {
  const router = route(arm(pressLearnt(), "kill", "Press"), cc(20, 127), at({})).router;
  expect(lampsFor(router, at({ pad: 1, kill: 0 }))).toEqual({ "note:0:36": 127, "button:0:20": 0 });
});

it.effect("lights a note with a note, and a button with a control change", () =>
  Effect.gen(function* () {
    const lights = port("Lights");
    const reading = yield* Effect.forkChild(
      Stream.runDrain(
        midiEvents(
          () => Promise.resolve(access([port("Keys")], [lights])),
          Stream.make({ "note:9:36": 127, "button:0:20": 127 }, { "note:9:36": 0 }),
        ),
      ),
    );
    yield* settle;
    yield* Fiber.interrupt(reading);
    expect(lights.sent).toEqual([
      [0x99, 36, 127],
      [0xb0, 20, 127],
      [0x99, 36, 0],
    ]);
  }),
);

const anyPlaying = {
  messages: Schema.Array(
    Schema.Struct({
      status: Schema.Literals([0x80, 0x90, 0xb0]),
      number: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 127 })),
      value: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 127 })),
    }),
  ),
};
it.prop("never moves a pad or presses a knob, whatever is played", anyPlaying, ({ messages }) => {
  // Note 36 is a pad, controller 20 a button, controller 7 a knob.
  let router: Router = route(
    arm(route(arm(pressLearnt(), "kill", "Press"), cc(20, 127), at({})).router, "gain"),
    cc(7, 0),
    at({}),
  ).router;
  const bound = { ...router.bindings };
  for (const { status, number, value } of messages) {
    const heard = route(router, parse([status, number, value]), at({ gain: 0.5 }));
    router = heard.router;
    const name = Match.value(heard.outcome).pipe(
      Match.tag("Moved", "Waiting", ({ name }) => `travel:${name}`),
      Match.tag("Pressed", "Lifted", ({ name }) => `press:${name}`),
      Match.orElse(() => "none"),
    );
    expect(["travel:gain", "press:pad", "press:kill", "none"]).toContain(name);
  }
  expect(router.bindings).toEqual(bound);
});
