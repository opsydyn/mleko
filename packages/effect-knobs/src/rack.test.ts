import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { Arrangement, moveModule, type Rows } from "./arrange.ts";
import { dropIndex, Grip, Rack, RackEvent, RackHand, rackStep, Steer, Touch } from "./rack.ts";
import { SynthPanel } from "./synth-panel.ts";

const osc = { id: "osc", label: "Oscillator", width: 8 };
const filter = { id: "filter", label: "Filter", width: 12 };
const env = { id: "env", label: "Envelope", width: 8 };
const seq = { id: "seq", label: "Sequencer", width: 20 };
const rows: Rows = [[osc, filter, env], [seq]];
const room = 30;
const step = (grip: Grip, touch: Touch, on: Rows = rows) => rackStep(grip, touch, on, room);

// A gesture as a run of touches, each stepped from where the last left the grip and the
// rack, with the rack moved as each `Moved` says.
const run = (touches: ReadonlyArray<Touch>, from: Rows = rows) =>
  touches.reduce(
    (state, touch) => {
      const next = step(state.grip, touch, state.rows);
      return {
        grip: next.grip,
        rows: next.rows,
        moved: [...state.moved, ...[next.moved].filter((it) => it !== undefined)],
        said: [...state.said, ...[next.said].filter((it) => it !== undefined)],
      };
    },
    {
      grip: Grip.Idle() as Grip,
      rows: from,
      moved: [] as ReadonlyArray<RackEvent>,
      said: [] as ReadonlyArray<string>,
    },
  );
const ids = (on: Rows) => on.map((row) => row.map((module) => module.id));

it("drops a module where its middle passes the middle of a neighbour", () => {
  // The row without the module being dragged: 8 units, then 8 more.
  const row = [osc, env];
  // A 12-unit module whose middle is left of the oscillator's middle goes first.
  expect(dropIndex(row, -3, 12)).toBe(0);
  // Its middle at 5 units is past the oscillator's at 4: second.
  expect(dropIndex(row, -1, 12)).toBe(1);
  // Past the envelope's middle at 12: last.
  expect(dropIndex(row, 7, 12)).toBe(2);
  expect(dropIndex([], 40, 12)).toBe(0);
  // Middle to middle, it has not passed: it stays before.
  expect(dropIndex([osc], -2, 12)).toBe(0);
});

it.prop(
  "always drops a module somewhere in the row, further along the further it is carried",
  {
    widths: Schema.Array(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 40 }))),
    left: Schema.Finite,
    more: Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1000 })),
  },
  ({ widths, left, more }) => {
    const row = widths.map((width, i) => ({ id: `m${i}`, label: `M${i}`, width }));
    const index = dropIndex(row, left, 6);
    expect(index).toBeGreaterThanOrEqual(0);
    expect(index).toBeLessThanOrEqual(row.length);
    expect(dropIndex(row, left + more, 6)).toBeGreaterThanOrEqual(index);
  },
);

it("lifts a module by its move key, moves it with the arrows, and drops it", () => {
  const done = run([
    Touch.Activate({ id: "osc" }),
    Touch.Key({ key: "ArrowRight" }),
    Touch.Key({ key: "ArrowRight" }),
    Touch.Activate({ id: "osc" }),
  ]);
  expect(ids(done.rows)).toEqual([["filter", "env", "osc"], ["seq"]]);
  expect(done.moved).toEqual([
    RackEvent.Moved({ id: "osc", row: 0, index: 1 }),
    RackEvent.Moved({ id: "osc", row: 0, index: 2 }),
  ]);
  expect(done.grip._tag).toBe("Idle");
  expect(done.said).toEqual([
    "Lifted Oscillator, row 1, position 1 of 3. " +
      "Arrow keys move it, Enter drops it, Escape puts it back.",
    "Oscillator, row 1, position 2 of 3.",
    "Oscillator, row 1, position 3 of 3.",
    "Dropped Oscillator, row 1, position 3 of 3.",
  ]);
});

it("puts a lifted module back where it was on Escape", () => {
  const done = run([
    Touch.Activate({ id: "env" }),
    Touch.Key({ key: "ArrowLeft" }),
    Touch.Key({ key: "ArrowDown" }),
    Touch.Key({ key: "Escape" }),
  ]);
  expect(ids(done.rows)).toEqual(ids(rows));
  expect(done.moved.at(-1)).toEqual(RackEvent.Moved({ id: "env", row: 0, index: 2 }));
  expect(done.said.at(-1)).toBe("Put back Envelope, row 1, position 3 of 3.");
  expect(done.grip._tag).toBe("Idle");
});

it("says why a move is refused, and leaves the module where it is", () => {
  const done = run([
    Touch.Activate({ id: "seq" }),
    Touch.Key({ key: "ArrowUp" }),
    Touch.Key({ key: "ArrowLeft" }),
  ]);
  expect(done.moved).toEqual([]);
  expect(done.said.slice(1)).toEqual([
    "Row 1 has 2 units free. Sequencer needs 20.",
    "Sequencer is first in row 2.",
  ]);
  expect(done.grip._tag).toBe("Lifted");
});

it("takes the arrows and Escape only while a module is lifted", () => {
  expect(step(Grip.Idle(), Touch.Key({ key: "ArrowLeft" })).handled).toBe(false);
  const lifted = step(Grip.Idle(), Touch.Activate({ id: "osc" })).grip;
  expect(step(lifted, Touch.Key({ key: "ArrowRight" })).handled).toBe(true);
  expect(step(lifted, Touch.Key({ key: "Escape" })).handled).toBe(true);
  // Enter and Space press the move key itself, which drops the module.
  expect(step(lifted, Touch.Key({ key: "Enter" })).handled).toBe(false);
  expect(step(lifted, Touch.Key({ key: "Tab" })).handled).toBe(false);
});

it("drops a lifted module where it is when focus leaves the rack", () => {
  const done = run([Touch.Activate({ id: "osc" }), Touch.Key({ key: "ArrowRight" }), Touch.Left()]);
  expect(done.grip._tag).toBe("Idle");
  expect(done.said.at(-1)).toBe("Dropped Oscillator, row 1, position 2 of 3.");
  expect(ids(done.rows)[0]).toEqual(["filter", "osc", "env"]);
});

it("drags a module by its title strip, moving it as it passes its neighbours", () => {
  const done = run([
    Touch.Down({ id: "osc", x: 100, y: 50 }),
    // Not yet pulled far enough to be a drag.
    Touch.Move({ x: 103, y: 50, row: 0, left: 1 }),
    Touch.Move({ x: 140, y: 50, row: 0, left: 3 }),
    // Its middle passes the filter's.
    Touch.Move({ x: 220, y: 50, row: 0, left: 9 }),
    // Down a row: the sequencer's row has 10 units free.
    Touch.Move({ x: 220, y: 300, row: 1, left: 22 }),
    Touch.Up(),
  ]);
  expect(done.moved).toEqual([
    RackEvent.Moved({ id: "osc", row: 0, index: 1 }),
    RackEvent.Moved({ id: "osc", row: 1, index: 1 }),
  ]);
  expect(ids(done.rows)).toEqual([
    ["filter", "env"],
    ["seq", "osc"],
  ]);
  expect(done.said).toEqual(["Dropped Oscillator, row 2, position 2 of 2."]);
  expect(done.grip._tag).toBe("Idle");
});

it("starts a drag only once the press has travelled six pixels", () => {
  const pending = step(Grip.Idle(), Touch.Down({ id: "osc", x: 0, y: 0 })).grip;
  expect(step(pending, Touch.Move({ x: 3, y: 4.9, row: 0, left: 0 })).grip._tag).toBe("Pending");
  const pulled = step(pending, Touch.Move({ x: 3.6, y: 4.8, row: 0, left: 0 }));
  expect(pulled.grip._tag).toBe("Dragging");
  // From then on the rack keeps the pointer.
  expect(pulled.capture).toBe(true);
  // A press outside any title strip is the control's under it, never a drag.
  expect(step(Grip.Idle(), Touch.Down({ id: undefined, x: 0, y: 0 })).grip._tag).toBe("Idle");
});

it("swallows the click that ends a drag, so the move key is not pressed by it", () => {
  const dragging = run([
    Touch.Down({ id: "osc", x: 0, y: 0 }),
    Touch.Move({ x: 40, y: 0, row: 0, left: 2 }),
  ]).grip;
  expect(step(dragging, Touch.Up()).ended).toBe(true);
  // A click that was never a drag is the move key's own.
  const pending = step(Grip.Idle(), Touch.Down({ id: "osc", x: 0, y: 0 })).grip;
  expect(step(pending, Touch.Up()).ended).toBe(false);
});

it("puts a dragged module back if the pointer is lost or Escape is pressed", () => {
  const out = [
    Touch.Down({ id: "osc", x: 0, y: 0 }),
    Touch.Move({ x: 200, y: 0, row: 0, left: 13 }),
  ];
  const lost = run([...out, Touch.Lost()]);
  expect(ids(lost.rows)).toEqual(ids(rows));
  expect(lost.said.at(-1)).toBe("Put back Oscillator, row 1, position 1 of 3.");
  expect(lost.grip._tag).toBe("Idle");
  // Escape puts it back at once, and the release that follows does nothing more.
  const escaped = run([...out, Touch.Key({ key: "Escape" })]);
  expect(ids(escaped.rows)).toEqual(ids(rows));
  expect(escaped.grip._tag).toBe("Spent");
  const released = step(escaped.grip, Touch.Up(), escaped.rows);
  expect(released.grip._tag).toBe("Idle");
  expect(released.ended).toBe(true);
  expect(released.moved).toBeUndefined();
});

it("does not start a drag while a module is lifted by its key", () => {
  const lifted = step(Grip.Idle(), Touch.Activate({ id: "osc" })).grip;
  expect(step(lifted, Touch.Down({ id: "filter", x: 0, y: 0 })).grip).toEqual(lifted);
});

it.prop(
  "never loses or adds a module, whatever the hand does",
  {
    touches: Schema.Array(
      Schema.Union([
        Schema.Struct({ _tag: Schema.Literal("Activate"), id: Schema.Literals(["osc", "seq"]) }),
        Schema.Struct({
          _tag: Schema.Literal("Key"),
          key: Schema.Literals(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Escape"]),
        }),
        Schema.Struct({
          _tag: Schema.Literal("Down"),
          id: Schema.Literals(["filter", "env"]),
          x: Schema.Finite,
          y: Schema.Finite,
        }),
        Schema.Struct({
          _tag: Schema.Literal("Move"),
          x: Schema.Finite,
          y: Schema.Finite,
          row: Schema.Int.check(Schema.isBetween({ minimum: -2, maximum: 4 })),
          left: Schema.Finite,
        }),
        Schema.Struct({ _tag: Schema.Literal("Up") }),
        Schema.Struct({ _tag: Schema.Literal("Lost") }),
        Schema.Struct({ _tag: Schema.Literal("Left") }),
      ]),
    ),
  },
  ({ touches }) => {
    const done = run(touches as ReadonlyArray<Touch>);
    expect(
      done.rows
        .flat()
        .map((m) => m.id)
        .toSorted(),
    ).toEqual(
      rows
        .flat()
        .map((m) => m.id)
        .toSorted(),
    );
    for (const row of done.rows)
      expect(row.reduce((sum, m) => sum + m.width, 0)).toBeLessThanOrEqual(room);
    // Every move it reports is one the caller can make with the same rules.
    const replayed = done.moved.reduce<Rows>((on, moved) => {
      return Arrangement.$match(moveModule(on, room, moved.id, moved.row, moved.index), {
        Moved: (made) => made.rows,
        Refused: () => on,
      });
    }, rows);
    expect(ids(replayed)).toEqual(ids(done.rows));
  },
);

const Page = Html.component({ name: "Page", message: RackEvent, model: Schema.Null }).make({
  init: () => null,
  update: ($) => $.set(null),
  view: (h) =>
    Rack(h, { rows, room, label: "Voice", onMoved: (moved) => moved }, (module, grip) =>
      SynthPanel(h, { title: module.label, width: module.width, grip }).children(
        h.span.children(`${module.label} controls`),
      ),
    ),
});

it.effect("lays the caller's faces out in rows, in the order it is given", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Page, {});
    s.expect(HtmlLocator.role("group", { name: "Voice" })).toHaveAttributes({ "data-rack": "" });
    const order = s
      .all(Locator.attr("data-rack-module"))
      .map((node) => node.attrs?.["data-rack-module"]);
    expect(order).toEqual(["osc", "filter", "env", "seq"]);
    const second = Locator.attr("data-rack-row", "1");
    s.expect(Locator.inside(second, Locator.attr("data-rack-module", "seq"))).toHaveCount(1);
    s.expect(Locator.text("Filter controls")).toExist();
  }),
);

it.effect("fills each row's free units with a blank panel, which is not read out", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Page, {});
    const blanks = s.all(Locator.attr("data-rack-blank"));
    // Row 1 has 2 units free, and row 2 has 10.
    expect(blanks.map((node) => node.attrs?.["data-units"])).toEqual(["2", "10"]);
    for (const blank of blanks) expect(blank.attrs?.["aria-hidden"]).toBe("true");
  }),
);

it.effect("gives every face a move key, named for its module, in its title strip", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Page, {});
    for (const module of rows.flat()) {
      const strip = Locator.inside(
        Locator.attr("data-rack-module", module.id),
        Locator.attr("data-rack-grip"),
      );
      s.expect(
        Locator.inside(strip, HtmlLocator.role("button", { name: `Move ${module.label}` })),
      ).toHaveAttributes({ "data-rack-move": module.id, type: "button" });
    }
    // The hand behind the faces is the rack's own, given the same rows.
    s.childEmit(RackHand, "hand", RackEvent.Moved({ id: "osc", row: 0, index: 1 }));
  }),
);

it.effect("says what the hand does, and passes on the moves it makes", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(RackHand, { rows, room });
    const said = "Oscillator is first in row 1.";
    const status = () => Locator.textOf(s.get(HtmlLocator.role("status")));
    s.expectMount(Steer({ rows, room })).mounted(Steer, { _tag: "Said", text: said });
    expect(status()).toBe(said);
    // Said again, it is still news: it changes by a space a screen reader does not read.
    s.mounted(Steer, { _tag: "Said", text: said });
    expect(status()).toBe(`${said}\u00a0`);
    s.mounted(Steer, { _tag: "Said", text: said });
    expect(status()).toBe(said);
    s.mounted(Steer, { _tag: "Moved", id: "osc", row: 0, index: 1 }).emitted(
      RackEvent.Moved({ id: "osc", row: 0, index: 1 }),
    );
  }),
);

const Full = Html.component({ name: "Full", message: RackEvent, model: Schema.Null }).make({
  init: () => null,
  update: ($) => $.set(null),
  view: (h) =>
    Rack(h, { rows: [[osc, filter, env]], room: 28, onMoved: (moved) => moved }, (module, grip) =>
      SynthPanel(h, { title: module.label, width: module.width, grip }),
    ),
});

it.effect("draws no blank in a row with no room left", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Full, {});
    s.expect(Locator.attr("data-rack-blank")).toHaveCount(0);
    s.expect(HtmlLocator.role("group", { name: "Rack" })).toExist();
  }),
);
