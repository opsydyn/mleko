import { Html } from "@effect/ui/html";
import { HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { Icon, iconNames, iconPaths } from "./icons.ts";

// Every number written in a path, in the order it appears.
const numbers = (d: string) => (d.match(/-?\d*\.?\d+/g) ?? []).map(Number);
// The absolute points a path names. Relative segments are the round ends of cuts,
// which stay within three quarters of a unit of a point already named.
const absolute = (d: string) =>
  d
    .replace(/[a-z][^A-Za-z]*/g, " ")
    // A whole arc is given by its radii, three flags and where it ends: keep the end.
    .replace(/A[\d.]+ [\d.]+ 0 [01] [01] /g, " ");

it("names every icon once, and draws each as closed shapes", () => {
  expect(new Set(iconNames).size).toBe(iconNames.length);
  expect(Object.keys(iconPaths).sort()).toEqual([...iconNames].sort());
  for (const name of iconNames) {
    const d = iconPaths[name];
    // A stamped piece has no open lines: every subpath starts with a move and is closed.
    expect(d, name).toMatch(/^M/);
    expect(d, name).toMatch(/Z$/);
    expect((d.match(/M/g) ?? []).length, name).toBe((d.match(/Z/g) ?? []).length);
    // Only the commands the set is drawn with.
    expect(d, name).toMatch(/^[MLHVCAZa\d\s.,-]+$/);
  }
});

it("keeps every icon on the one canvas, inside its live area", () => {
  for (const name of iconNames) {
    for (const value of numbers(absolute(iconPaths[name]))) {
      expect(value, name).toBeGreaterThanOrEqual(1);
      expect(value, name).toBeLessThanOrEqual(23);
    }
  }
});

it("cuts every detail at the one width, with a round end", () => {
  // A cut's end is a half-circle of radius 0.75: the cut is 1.5 units wide.
  const ends = iconNames.flatMap((name) => iconPaths[name].match(/a[^A-Za-z]*/g) ?? []);
  expect(ends.length).toBeGreaterThan(iconNames.length / 2);
  for (const end of ends) expect(end).toMatch(/^a\.75\.75 0 0 [01] ?(0 ?-?1\.5|-?1\.5 0)$/);
});

const Sample = Html.component({
  name: "IconSample",
  props: Schema.Struct({ name: Schema.Literals(iconNames) }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: () => null,
  view: (h) => h.div.children(Icon(h, h.props.name)),
});

it.effect("draws an icon in the colour of the text beside it, and hides it from a reader", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Sample, { name: "play" });
    s.expect(Locator.tag("svg"))
      .toHaveAttributes({
        viewBox: "0 0 24 24",
        fill: "currentColor",
        "aria-hidden": "true",
        "data-icon": "play",
      })
      .expect(Locator.tag("path"))
      .toHaveAttribute("d", iconPaths.play);
  }),
);
