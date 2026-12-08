import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import {
  EnvelopeCurve,
  envelopeAt,
  envelopeName,
  envelopePoints,
  formatTime,
  stageWidths,
} from "./envelope.ts";

const box = { width: 240, height: 120 };
const pluck = { attack: 10, decay: 200, sustain: 0.6, release: 400 };
const between = (minimum: number, maximum: number) =>
  Schema.Finite.check(Schema.isBetween({ minimum, maximum }));
const Settings = Schema.Struct({
  attack: between(0, 10000),
  decay: between(0, 10000),
  sustain: between(0, 1),
  release: between(0, 10000),
  width: between(40, 800),
  height: between(20, 400),
});

it("says the envelope in words, its times as an engineer would write them", () => {
  expect(envelopeName(pluck)).toBe(
    "Envelope: attack 10 ms, decay 200 ms, sustain 60%, release 400 ms",
  );
  expect(formatTime(2.5)).toBe("2.5 ms");
  expect(formatTime(0)).toBe("0 ms");
  expect(formatTime(999.6)).toBe("1 s");
  expect(formatTime(1240)).toBe("1.2 s");
  expect(formatTime(4000)).toBe("4 s");
  expect(formatTime(12500)).toBe("13 s");
});

it.prop(
  "starts and ends at silence, peaks where the attack ends, and holds its sustain level",
  { settings: Settings },
  ({ settings }) => {
    const { width, height, ...envelope } = settings;
    const points = envelopePoints(envelope, { width, height });
    const [attack, decay] = stageWidths(envelope, width);
    expect(points[0]).toEqual({ x: 0, y: height });
    expect(points.at(-1)).toEqual({ x: width, y: height });
    // The corners sit exactly where the values put them.
    expect(points).toContainEqual({ x: attack, y: 0 });
    expect(points).toContainEqual({ x: attack + decay, y: height * (1 - envelope.sustain) });
    for (const [before, after] of points.slice(1).map((point, i) => [points[i]!, point] as const))
      expect(after.x).toBeGreaterThanOrEqual(before.x);
    for (const point of points) {
      expect(point.y).toBeGreaterThanOrEqual(0);
      expect(point.y).toBeLessThanOrEqual(height);
    }
  },
);

it("gives a click and a swell room enough to read, and the sustain a fixed hold", () => {
  const [attack, decay, hold, release] = stageWidths(
    { attack: 2, decay: 50, sustain: 0.5, release: 4000 },
    240,
  );
  // A 2 ms attack is still drawn as a slope, not a wall...
  expect(attack).toBeGreaterThan(8);
  // ...and a 4 s release, two thousand times longer, does not push it off the screen.
  expect(release / attack).toBeLessThan(6);
  expect(hold).toBeCloseTo(240 * 0.22);
  expect(attack + decay + hold + release).toBeCloseTo(240);
});

it("bends as a capacitor charges and drains, not in straight lines", () => {
  const envelope = { attack: 100, decay: 100, sustain: 0.2, release: 100 };
  const [attack] = stageWidths(envelope, box.width);
  const half = envelopeAt(envelope, box, { stage: "Attack", progress: 0.5 });
  // Halfway through the attack it is already well over half way up: the curve is concave.
  expect(half.x).toBeCloseTo(attack / 2);
  expect(half.y).toBeLessThan(box.height * 0.4);
  // Halfway through the decay most of the fall is done.
  const falling = envelopeAt(envelope, box, { stage: "Decay", progress: 0.5 });
  expect(falling.y).toBeGreaterThan(box.height * (1 - 0.2) * 0.7);
});

it("puts the playhead on the curve, and keeps it there however far it is pushed", () => {
  expect(envelopeAt(pluck, box, { stage: "Attack", progress: 1 }).y).toBe(0);
  expect(envelopeAt(pluck, box, { stage: "Sustain", progress: 0.5 }).y).toBeCloseTo(
    box.height * 0.4,
  );
  expect(envelopeAt(pluck, box, { stage: "Release", progress: 7 })).toEqual({
    x: box.width,
    y: box.height,
  });
  expect(envelopeAt(pluck, box, { stage: "Attack", progress: Number.NaN })).toEqual({
    x: 0,
    y: box.height,
  });
});

const Screen = Html.component({ name: "Screen", message: Schema.Never, model: Schema.Null }).make({
  init: () => null,
  update: ($) => $.set(null),
  view: (h) =>
    h.div.children(
      EnvelopeCurve(h, { envelope: pluck }),
      EnvelopeCurve(h, {
        envelope: { ...pluck, sustain: 1 },
        playhead: { stage: "Decay", progress: 0.3 },
        label: "Filter envelope",
      }),
    ),
});

it.effect("is one picture to a screen reader, named for its values", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Screen, {});
    const playhead = Locator.and(Locator.tag("circle"), Locator.attr("data-part", "playhead"));
    s.expect(
      HtmlLocator.role("img", {
        name: "Envelope: attack 10 ms, decay 200 ms, sustain 60%, release 400 ms",
      }),
    )
      .toHaveCount(1)
      .expect(
        HtmlLocator.role("img", {
          name: "Filter envelope: attack 10 ms, decay 200 ms, sustain 100%, release 400 ms",
        }),
      )
      .toHaveCount(1)
      // Only the one given a playhead shows it.
      .expect(playhead)
      .toHaveCount(1);
  }),
);
