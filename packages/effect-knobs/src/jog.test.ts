import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import fc from "fast-check";

import {
  armAt,
  drawn,
  grooves,
  Grab,
  init,
  JogEvent,
  JogWheel,
  Message,
  startSweep,
  topSpeed,
  step,
  sweepTo,
  type Model,
  type Sweep,
} from "./jog.ts";

const centre = { cx: 500, cy: 400 };
// Points on a 100 px circle round the centre, by clock position.
const three = { x: 600, y: 400 };
const six = { x: 500, y: 500 };
// The hand, as the element tracks it: a grab starts a sweep and each move adds to it.
let hand: Sweep;
const grabbed = (point: { x: number; y: number }) => {
  hand = startSweep(centre.cx, centre.cy, point.x, point.y);
  return Message.Grabbed();
};
const moved = (point: { x: number; y: number }) => {
  const next = sweepTo(hand, point.x, point.y);
  hand = next.sweep;
  return Message.Swept({ turns: next.turns });
};
const run = (model: Model, ...messages: ReadonlyArray<(typeof Message)["Type"]>) =>
  messages.reduce(
    (state, message) => {
      const next = step(state.model, message);
      return { model: next.model, events: [...state.events, ...next.events] };
    },
    { model, events: [] as ReadonlyArray<(typeof JogEvent)["Type"]> },
  );
const turns = (events: ReadonlyArray<(typeof JogEvent)["Type"]>) =>
  events.flatMap((event) =>
    JogEvent.match(event, { Turned: ({ turns }) => [turns], Held: () => [] }),
  );
const sum = (values: ReadonlyArray<number>) => values.reduce((total, value) => total + value, 0);

// A quarter turn clockwise in 100 ms, then let go.
const flicked = () =>
  run(init(), grabbed(three), moved(six), Message.Frame({ delta: 100 }), Message.Released());

it("turns clockwise by the angle the pointer sweeps round the centre", () => {
  const { model, events } = run(init(), grabbed(three), moved(six));
  expect(events[0]).toEqual(JogEvent.Held({ held: true }));
  expect(turns(events)).toHaveLength(1);
  expect(turns(events)[0]).toBeCloseTo(0.25, 9);
  expect(model.angle).toBeCloseTo(0.25, 9);
});

it("takes the short way across the nine o'clock seam", () => {
  const { events } = run(
    init(),
    grabbed({ x: 400, y: 405 }),
    // Upward on the left side is clockwise: a small turn, not most of one backwards.
    moved({ x: 400, y: 395 }),
  );
  expect(turns(events)[0]).toBeGreaterThan(0);
  expect(turns(events)[0]).toBeLessThan(0.02);
});

it("ignores the unstable centre and re-anchors on the way out", () => {
  const { events } = run(
    init(),
    grabbed(three),
    moved({ x: 502, y: 401 }),
    // Leaving the centre on the far side must not read as half a turn.
    moved({ x: 400, y: 400 }),
    moved({ x: 400, y: 390 }),
  );
  expect(turns(events)).toHaveLength(1);
  expect(Math.abs(turns(events)[0]!)).toBeLessThan(0.02);
});

it("coasts after a flick, slowing in the same direction until it stops", () => {
  let state = flicked();
  expect(state.events.at(-1)).toEqual(JogEvent.Held({ held: false }));
  expect(state.model.velocity).toBeGreaterThan(0.5);
  const coasted: number[] = [];
  let frames = 0;
  while (state.model.velocity !== 0 && frames < 2000) {
    const next = step(state.model, Message.Frame({ delta: 16 }));
    coasted.push(...turns(next.events));
    state = { ...state, model: next.model };
    frames++;
  }
  expect(state.model.velocity).toBe(0);
  expect(coasted.every((turn) => turn > 0)).toBe(true);
  expect(coasted[0]!).toBeGreaterThan(coasted.at(-1)!);
  // Enough weight to carry on, not so little friction that it spins for ever.
  expect(sum(coasted)).toBeGreaterThan(0.2);
  expect(frames).toBeLessThan(600);
});

it("measures the hand's speed in real time when frames arrive slowly", () => {
  // A quarter turn over a quarter of a second is one turn per second, smoothed to half.
  const { model } = run(init(), grabbed(three), moved(six), Message.Frame({ delta: 250 }));
  expect(model.velocity).toBeCloseTo(0.5, 6);
});

it("adds up a fast sweep truly, however far the hand goes between frames", () => {
  // Twelve small moves, read as they happen, make six tenths of a turn clockwise.
  // Seen only at its two ends, that sweep would look like four tenths the other way.
  let sweep = startSweep(centre.cx, centre.cy, three.x, three.y);
  let total = 0;
  for (let move = 1; move <= 12; move++) {
    const angle = move * 0.05 * 2 * Math.PI;
    const next = sweepTo(
      sweep,
      centre.cx + 100 * Math.cos(angle),
      centre.cy + 100 * Math.sin(angle),
    );
    sweep = next.sweep;
    total += next.turns;
  }
  expect(total).toBeCloseTo(0.6, 9);
  const { events } = run(init(), Message.Grabbed(), Message.Swept({ turns: total }));
  expect(turns(events)[0]).toBeCloseTo(0.6, 9);
});

it("has a top speed, so the hardest flick still coasts a bounded distance", () => {
  for (const direction of [1, -1]) {
    // Three turns inside a single frame: far harder than any hand.
    let state = run(
      init(),
      Message.Grabbed(),
      Message.Swept({ turns: 3 * direction }),
      Message.Frame({ delta: 16 }),
      Message.Released(),
    );
    expect(Math.abs(state.model.velocity)).toBe(topSpeed);
    expect(Math.sign(state.model.velocity)).toBe(direction);
    let coasted = 0;
    for (let frame = 0; frame < 2000 && state.model.velocity !== 0; frame++) {
      const next = step(state.model, Message.Frame({ delta: 16 }));
      coasted += sum(turns(next.events));
      state = { ...state, model: next.model };
    }
    // At top speed and this friction a wheel carries on for two and a half turns.
    expect(Math.abs(coasted)).toBeGreaterThan(2);
    expect(Math.abs(coasted)).toBeLessThan(2.6);
  }
});

it("leaves an ordinary flick at the speed it was thrown", () => {
  expect(flicked().model.velocity).toBeCloseTo(1.25, 6);
});

it("stops dead when a spinning wheel is grabbed", () => {
  const spinning = flicked().model;
  expect(step(spinning, grabbed(three)).model.velocity).toBe(0);
});

it("does not coast when the hand rests before letting go", () => {
  const { model } = run(
    init(),
    grabbed(three),
    moved(six),
    ...Array.from({ length: 30 }, () => Message.Frame({ delta: 16 })),
    Message.Released(),
  );
  expect(model.velocity).toBe(0);
});

it("does not coast when the user prefers reduced motion", () => {
  const { model } = run(
    init(),
    Message.Motion({ reduced: true }),
    grabbed(three),
    moved(six),
    Message.Frame({ delta: 100 }),
    Message.Released(),
  );
  expect(model.velocity).toBe(0);
});

it("ignores movement without a grab", () => {
  const { model, events } = run(init(), Message.Swept({ turns: 0.25 }));
  expect(events).toEqual([]);
  expect(model).toEqual(init());
});

const wheel = HtmlLocator.role("spinbutton");
const props = { label: "Deck A jog", valueText: "1:23.4" };

it.effect("describes itself to assistive technology", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(JogWheel, props);
    s.expectMount(Grab()).expect(wheel).toHaveAttributes({
      "aria-label": "Deck A jog",
      "aria-roledescription": "jog wheel",
      "aria-valuetext": "1:23.4",
      tabindex: "0",
    });
  }),
);

it.effect("emits a hold and a turn for a grab and a sweep", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(JogWheel, props);
    s.expectMount(Grab())
      .mounted(Grab, { _tag: "Down", value: null })
      .emitted(JogEvent.Held({ held: true }))
      .expect(wheel)
      .toHaveAttribute("data-pressed", "")
      .mounted(Grab, { _tag: "Move", value: 0.25 })
      .emitted(JogEvent.Turned({ turns: 0.25 }))
      .mounted(Grab, { _tag: "Up" })
      .emitted(JogEvent.Held({ held: false }))
      .expect(wheel)
      .toHaveAttribute("data-pressed", false);
  }),
);

it.effect("steps from the keyboard without momentum", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(JogWheel, props);
    s.expectMount(Grab())
      .keydown(wheel, "ArrowRight")
      .emitted(JogEvent.Turned({ turns: 1 / 96 }))
      .expectDefaultPrevented()
      .keydown(wheel, "ArrowLeft", { shift: true })
      .emitted(JogEvent.Turned({ turns: -1 / 960 }));
    expect(() => s.frame(16)).toThrow();
  }),
);

it("draws the rim's light at the track's position and leaves a machined platter to the hand", () => {
  const model = { ...init(), angle: 0.25 };
  expect(drawn(model, {})).toEqual({ needle: 0.25, platter: 0.25 });
  expect(drawn(model, { turns: 12.345678 })).toEqual({ needle: 12.3457, platter: 0.25 });
  expect(drawn(model, { turns: 0, surface: "Machined" })).toEqual({ needle: 0, platter: 0.25 });
});

it("turns a turntable's platter with the track, unless motion is reduced", () => {
  const model = { ...init(), angle: 0.25 };
  expect(drawn(model, { surface: "Turntable", turns: 3.5 })).toEqual({ needle: 3.5, platter: 3.5 });
  // With no track to follow, it is the hand's.
  expect(drawn(model, { surface: "Turntable" })).toEqual({ needle: 0.25, platter: 0.25 });
  expect(drawn({ ...model, reducedMotion: true }, { surface: "Turntable", turns: 3.5 })).toEqual({
    needle: 3.5,
    platter: 0.25,
  });
});

it.effect("is a machined platter with a segment of light unless asked otherwise", () =>
  Effect.gen(function* () {
    const plain = yield* HtmlScene.make(JogWheel, props);
    plain
      .expectMount(Grab())
      .expect(wheel)
      .toHaveAttributes({ "data-ring": "Segment", "data-surface": "Machined" });
    const deck = yield* HtmlScene.make(JogWheel, {
      ...props,
      ring: "Halo",
      surface: "Turntable",
      turns: 46.3,
      lit: true,
    });
    // Its looks change nothing about what it reports.
    deck
      .expectMount(Grab())
      .expect(wheel)
      .toHaveAttributes({
        "data-ring": "Halo",
        "data-surface": "Turntable",
        "aria-valuetext": "1:23.4",
      })
      .mounted(Grab, { _tag: "Down", value: null })
      .emitted(JogEvent.Held({ held: true }))
      .mounted(Grab, { _tag: "Move", value: 0.25 })
      .emitted(JogEvent.Turned({ turns: 0.25 }))
      .mounted(Grab, { _tag: "Up" })
      .emitted(JogEvent.Held({ held: false }));
  }),
);

// Where a stylus lies, as its distance from the spindle at the centre of the wheel's box.
const fromSpindle = ({ x, y }: { readonly x: number; readonly y: number }) =>
  Math.hypot(x - 50, y - 50);
const through = fc.double({ min: 0, max: 1, noNaN: true });

it("lays the stylus in the groove the track has reached, moving in from the lead-in to the run-out", () => {
  expect(fromSpindle(armAt(0).stylus)).toBeCloseTo(grooves.leadIn, 6);
  expect(fromSpindle(armAt(1).stylus)).toBeCloseTo(grooves.runOut, 6);
  fc.assert(
    fc.property(through, through, (a, b) => {
      const early = armAt(Math.min(a, b));
      const late = armAt(Math.max(a, b));
      expect(fromSpindle(late.stylus)).toBeLessThanOrEqual(fromSpindle(early.stylus) + 1e-9);
      // The arm swings clockwise as it goes in.
      expect(late.rotation).toBeGreaterThanOrEqual(early.rotation - 1e-9);
    }),
  );
});

it("parks the arm off the record with nothing to play, and never swings past the grooves", () => {
  const parked = armAt(undefined);
  expect(fromSpindle(parked.stylus)).toBeCloseTo(grooves.rest, 6);
  expect(grooves.rest).toBeGreaterThan(grooves.leadIn);
  expect(parked.rotation).toBeLessThan(armAt(0).rotation);
  expect(armAt(-0.5)).toEqual(armAt(0));
  expect(armAt(7)).toEqual(armAt(1));
  expect(armAt(Number.NaN)).toEqual(parked);
  // Wherever it is, the stylus is inside the wheel's box.
  fc.assert(
    fc.property(fc.option(fc.double(), { nil: undefined }), (progress) => {
      const { x, y } = armAt(progress).stylus;
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
      expect(Math.max(x, y)).toBeLessThanOrEqual(100);
    }),
  );
});

const arm = Locator.attr("data-part", "arm");

it.effect(
  "draws a tonearm only when given one, as configured, and parked until it has a groove",
  () =>
    Effect.gen(function* () {
      const plain = yield* HtmlScene.make(JogWheel, props);
      plain.expectMount(Grab()).expect(arm).toBeAbsent();
      const s = yield* HtmlScene.make(JogWheel, { ...props, arm: {} });
      s.expectMount(Grab())
        .expect(arm)
        .toHaveAttributes({
          "data-shape": "S",
          "data-finish": "Silver",
          "data-parked": "",
          "aria-hidden": "true",
        })
        .expect(arm)
        .toHaveAttribute("data-lamp", false)
        .props({ ...props, arm: { progress: 0.4, shape: "Straight", finish: "Gold", lamp: true } })
        .expect(arm)
        .toHaveAttributes({ "data-shape": "Straight", "data-finish": "Gold", "data-lamp": "" })
        .expect(arm)
        .toHaveAttribute("data-parked", false)
        // The arm is looks alone: the wheel says and reports what it did without one.
        .expect(wheel)
        .toHaveAttribute("aria-valuetext", "1:23.4")
        .mounted(Grab, { _tag: "Down", value: null })
        .emitted(JogEvent.Held({ held: true }))
        .mounted(Grab, { _tag: "Move", value: 0.25 })
        .emitted(JogEvent.Turned({ turns: 0.25 }))
        .mounted(Grab, { _tag: "Up" })
        .emitted(JogEvent.Held({ held: false }));
    }),
);
