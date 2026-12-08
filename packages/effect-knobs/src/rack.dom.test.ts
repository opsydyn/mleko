// @vitest-environment happy-dom
import { afterEach, expect, it } from "@effect/vitest";

import type { Rows } from "./arrange.ts";
import { rackSteering } from "./rack.ts";

const rows: Rows = [
  [
    { id: "osc", label: "Oscillator", width: 8 },
    { id: "filter", label: "Filter", width: 12 },
  ],
];

// A rack as `Rack` draws it, cut down to what the hand looks for.
const cellOf = (id: string) => {
  const cell = document.createElement("div");
  cell.dataset.rackModule = id;
  const strip = document.createElement("div");
  strip.dataset.rackGrip = "";
  const key = document.createElement("button");
  key.dataset.rackMove = id;
  strip.append(key);
  cell.append(strip);
  return cell;
};
const build = () => {
  const rack = document.createElement("div");
  const box = document.createElement("div");
  box.dataset.rackRows = "";
  const row = document.createElement("div");
  row.dataset.rackRow = "0";
  row.append(cellOf("osc"), cellOf("filter"));
  box.append(row);
  const status = document.createElement("div");
  const outside = document.createElement("button");
  rack.append(box, status);
  document.body.append(rack, outside);
  const out: Array<{ readonly _tag: string }> = [];
  const hand = rackSteering(status, { rows, room: 20 }, (message) => out.push(message));
  const keyOf = (id: string) => rack.querySelector<HTMLElement>(`[data-rack-move="${id}"]`)!;
  return { rack, row, box, outside, out, hand, keyOf };
};
const press = (target: HTMLElement, key: string) => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
};

afterEach(() => {
  document.body.replaceChildren();
});

it("lifts a module by its key, marks it, and keeps the arrows from scrolling the page", () => {
  const { rack, out, keyOf, hand } = build();
  keyOf("osc").focus();
  keyOf("osc").click();
  expect(rack.querySelector('[data-rack-module="osc"]')!.hasAttribute("data-rack-lifted")).toBe(
    true,
  );
  expect(out.at(-1)).toMatchObject({ _tag: "Said" });
  const arrow = press(keyOf("osc"), "ArrowRight");
  expect(arrow.defaultPrevented).toBe(true);
  expect(out).toContainEqual(expect.objectContaining({ _tag: "Moved", id: "osc", index: 1 }));
  // Tab is the page's, lifted or not.
  expect(press(keyOf("osc"), "Tab").defaultPrevented).toBe(false);
  hand.stop();
});

it("keeps the focus on a lifted module's key when the rack draws it afresh", () => {
  const { row, keyOf, hand } = build();
  keyOf("osc").focus();
  keyOf("osc").click();
  press(keyOf("osc"), "ArrowRight");
  // The caller sends the new order back, and the module is drawn again in its new place.
  row.replaceChildren(cellOf("filter"), cellOf("osc"));
  expect(document.activeElement).toBe(document.body);
  hand.update({ rows: [[rows[0]![1]!, rows[0]![0]!]], room: 20 });
  expect(document.activeElement).toBe(keyOf("osc"));
  expect(row.lastElementChild!.hasAttribute("data-rack-lifted")).toBe(true);
  hand.stop();
});

it("keeps the focus on the key when the module is dropped before it is drawn afresh", () => {
  const { row, keyOf, hand, outside } = build();
  keyOf("osc").focus();
  keyOf("osc").click();
  // Keys come faster than the caller draws: the module is down before its new place shows.
  press(keyOf("osc"), "ArrowRight");
  // Enter on a button is its click, which drops the module.
  keyOf("osc").click();
  row.replaceChildren(cellOf("filter"), cellOf("osc"));
  hand.update({ rows: [[rows[0]![1]!, rows[0]![0]!]], room: 20 });
  expect(document.activeElement).toBe(keyOf("osc"));
  expect(row.lastElementChild!.hasAttribute("data-rack-lifted")).toBe(false);
  // Once the person has gone elsewhere, a later redraw leaves the focus where they put it.
  outside.focus();
  outside.blur();
  row.replaceChildren(cellOf("osc"), cellOf("filter"));
  hand.update({ rows, room: 20 });
  expect(document.activeElement).toBe(document.body);
  hand.stop();
});

it("drops the module when focus leaves the rack, and takes no keys once it is down", () => {
  const { out, keyOf, outside, rack, hand } = build();
  keyOf("osc").focus();
  keyOf("osc").click();
  outside.focus();
  expect(out.at(-1)).toEqual({ _tag: "Said", text: "Dropped Oscillator, row 1, position 1 of 2." });
  expect(rack.querySelector("[data-rack-lifted]")).toBeNull();
  expect(press(keyOf("osc"), "ArrowRight").defaultPrevented).toBe(false);
  hand.stop();
});

it("leaves the unit to the fallback until the rack has a width, and lets go when stopped", () => {
  const { box, keyOf, rack, out, hand } = build();
  // Not laid out, as here, the rack has no width to share between its units.
  expect(box.style.getPropertyValue("--rack-unit")).toBe("");
  keyOf("osc").click();
  hand.stop();
  expect(rack.querySelector("[data-rack-lifted]")).toBeNull();
  const before = out.length;
  keyOf("filter").click();
  expect(out).toHaveLength(before);
});

it("tells the cables when a dragged module moves, so they follow its ports", () => {
  const { rack, hand } = build();
  let heard = 0;
  rack.addEventListener("rack-moved", () => (heard += 1));
  const strip = rack.querySelector<HTMLElement>('[data-rack-module="osc"] [data-rack-grip]')!;
  const pointer = (type: string, x: number) =>
    strip.dispatchEvent(
      new PointerEvent(type, { bubbles: true, button: 0, clientX: x, clientY: 0, pointerId: 1 }),
    );
  pointer("pointerdown", 0);
  pointer("pointermove", 2);
  // A press that has not yet become a drag moves nothing.
  expect(heard).toBe(0);
  pointer("pointermove", 30);
  pointer("pointermove", 60);
  expect(heard).toBeGreaterThanOrEqual(2);
  hand.stop();
});

it("says once why a module cannot go where it is dragged, however long it is held there", () => {
  const rack = document.createElement("div");
  const box = document.createElement("div");
  box.dataset.rackRows = "";
  const top = document.createElement("div");
  top.dataset.rackRow = "0";
  top.append(cellOf("osc"));
  const bottom = document.createElement("div");
  bottom.dataset.rackRow = "1";
  bottom.append(cellOf("filter"));
  box.append(top, bottom);
  const status = document.createElement("div");
  rack.append(box, status);
  document.body.append(rack);
  const out: Array<{ readonly _tag: string }> = [];
  const narrow: Rows = [
    [{ id: "osc", label: "Oscillator", width: 8 }],
    [{ id: "filter", label: "Filter", width: 12 }],
  ];
  const hand = rackSteering(status, { rows: narrow, room: 12 }, (message) => out.push(message));
  const strip = rack.querySelector<HTMLElement>('[data-rack-module="filter"] [data-rack-grip]')!;
  const pointer = (type: string, x: number) =>
    strip.dispatchEvent(
      new PointerEvent(type, { bubbles: true, button: 0, clientX: x, clientY: 0, pointerId: 1 }),
    );
  pointer("pointerdown", 0);
  // Unlaid, every row is at the top: the pointer is over row 1, which has 4 units free.
  for (const x of [20, 30, 40, 50]) pointer("pointermove", x);
  expect(out.filter((message) => message._tag === "Said")).toEqual([
    { _tag: "Said", text: "Row 1 has 4 units free. Filter needs 12." },
  ]);
  hand.stop();
});
