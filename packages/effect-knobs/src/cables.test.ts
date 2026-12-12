import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { Cables, CablesEvent, Drag, dragStep, Hand, Hang } from "./cables.ts";

const osc = { from: "osc", to: "filter", colour: "#c8442e" };
const idle = {
  cables: [],
  layout: 0,
  held: undefined,
  reduced: false,
  visibility: "Shown" as const,
};

it.effect("is a picture only: the patch list is what a screen reader reads", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Cables, { cables: [] });
    s.expectMount(Hang(idle))
      .expect(HtmlLocator.role("img"))
      .toHaveCount(0)
      .expect(Locator.tag("svg"))
      .toHaveAttributes({ "aria-hidden": "true", "data-part": "cables" });
  }),
);

it.effect("hands the patch, the cable in hand and a moved layout to the drawing", () =>
  Effect.gen(function* () {
    const held = { port: "osc", colour: "#c8442e" };
    const s = yield* HtmlScene.make(Cables, { cables: [osc] });
    s.expectMount(Hang({ ...idle, cables: [osc] }))
      .props({ cables: [osc], layout: 3, held })
      .expectMount(Hang({ ...idle, cables: [osc], layout: 3, held }));
  }),
);

it.effect("holds the cables still when the page asks, whatever the system says", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Cables, { cables: [osc], reducedMotion: true });
    s.expectMount(Hang({ ...idle, cables: [osc], reduced: true }))
      .props({ cables: [osc] })
      .expectMount(Hang({ ...idle, cables: [osc], reduced: false }));
  }),
);

it.effect("shows, dims or hides the patched cables as the page asks", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Cables, { cables: [osc], visibility: "Dimmed" });
    s.expectMount(Hang({ ...idle, cables: [osc], visibility: "Dimmed" }))
      .props({ cables: [osc], visibility: "Hidden" })
      .expectMount(Hang({ ...idle, cables: [osc], visibility: "Hidden" }))
      .props({ cables: [osc] })
      .expectMount(Hang({ ...idle, cables: [osc] }));
  }),
);

it.effect("says where a dragged cable was picked up and where it was let go", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Cables, { cables: [] });
    s.expectMount(Hang(idle))
      .mounted(Hang, CablesEvent.Pressed({ port: "osc" }))
      .emitted(CablesEvent.Pressed({ port: "osc" }))
      .mounted(Hang, CablesEvent.Cancelled())
      .emitted(CablesEvent.Cancelled());
  }),
);

// The gesture, step by step. A press that does not travel is a click, and the port's own:
// reporting it here too would press the port twice.
const run = (moves: ReadonlyArray<Hand>, holding = false) =>
  moves.reduce(
    (state, hand) => {
      const next = dragStep(state.drag, hand, holding);
      return {
        drag: next.drag,
        events: [...state.events, ...[next.event].filter((event) => event !== undefined)],
        ended: [...state.ended, next.ended],
      };
    },
    { drag: Drag.Idle() as Drag, events: [] as Array<CablesEvent>, ended: [] as Array<boolean> },
  );

it("leaves a press that does not travel to the port, as a click", () => {
  const still = run([
    Hand.Down({ port: "osc", x: 100, y: 100 }),
    Hand.Move({ x: 103, y: 104 }),
    Hand.Up({ port: "osc" }),
  ]);
  expect(still.events).toEqual([]);
  expect(still.ended).toEqual([false, false, false]);
  expect(still.drag).toEqual(Drag.Idle());
});

it("picks the cable up once the pointer pulls it six pixels, and drops it on a port", () => {
  const drag = run([
    Hand.Down({ port: "osc", x: 100, y: 100 }),
    Hand.Move({ x: 104, y: 104 }),
    // Exactly six pixels from where it was pressed.
    Hand.Move({ x: 106, y: 100 }),
    Hand.Move({ x: 300, y: 200 }),
    Hand.Up({ port: "filter" }),
  ]);
  expect(drag.events).toEqual([
    CablesEvent.Pressed({ port: "osc" }),
    CablesEvent.Pressed({ port: "filter" }),
  ]);
  // The drag ends with the release, and the click the browser sends after it is not a press.
  expect(drag.ended).toEqual([false, false, false, false, true]);
  // Picked up at the sixth pixel, not later.
  expect(
    run([Hand.Down({ port: "osc", x: 100, y: 100 }), Hand.Move({ x: 106, y: 100 })]).events,
  ).toEqual([CablesEvent.Pressed({ port: "osc" })]);
});

it("puts the cable down when it is let go anywhere but a port, or the pointer is lost", () => {
  const away = [
    Hand.Down({ port: "filter", x: 100, y: 100 }),
    Hand.Move({ x: 100, y: 130 }),
  ] as const;
  expect(run([...away, Hand.Up({ port: undefined })]).events).toEqual([
    CablesEvent.Pressed({ port: "filter" }),
    CablesEvent.Cancelled(),
  ]);
  expect(run([...away, Hand.Lost()]).events).toEqual([
    CablesEvent.Pressed({ port: "filter" }),
    CablesEvent.Cancelled(),
  ]);
});

it("lets a cable dragged back to where it started go back in", () => {
  // Lifted from an input and put back: the patch rules join it again.
  expect(
    run([
      Hand.Down({ port: "filter", x: 100, y: 100 }),
      Hand.Move({ x: 160, y: 100 }),
      Hand.Up({ port: "filter" }),
    ]).events,
  ).toEqual([CablesEvent.Pressed({ port: "filter" }), CablesEvent.Pressed({ port: "filter" })]);
});

it("starts no drag off the panel, or while a cable is already in hand, or from a second finger", () => {
  expect(
    run([
      Hand.Down({ port: undefined, x: 0, y: 0 }),
      Hand.Move({ x: 90, y: 90 }),
      Hand.Up({ port: "osc" }),
    ]).events,
  ).toEqual([]);
  // A cable picked up by a click is put down by the next click, which is the port's.
  expect(
    run(
      [
        Hand.Down({ port: "filter", x: 0, y: 0 }),
        Hand.Move({ x: 90, y: 0 }),
        Hand.Up({ port: "amp" }),
      ],
      true,
    ).events,
  ).toEqual([]);
  expect(
    run([
      Hand.Down({ port: "osc", x: 0, y: 0 }),
      Hand.Move({ x: 40, y: 0 }),
      Hand.Down({ port: "lfo", x: 300, y: 0 }),
      Hand.Up({ port: "amp" }),
    ]).events,
  ).toEqual([CablesEvent.Pressed({ port: "osc" }), CablesEvent.Pressed({ port: "amp" })]);
});
