import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import {
  holdOver,
  holdPeak,
  litSegments,
  Meter,
  meterFall,
  meterText,
  meterTravel,
  notOver,
  overHoldMs,
} from "./meter.ts";

it("places a level on a decibel scale, with silence at the bottom and full scale at the top", () => {
  expect(meterTravel(0)).toBe(0);
  expect(meterTravel(1)).toBe(1);
  expect(meterTravel(4)).toBe(1);
  // Half the amplitude is about 6 dB down, an eighth of a 48 dB scale.
  expect(meterTravel(0.5)).toBeCloseTo(1 - 6.02 / 48, 3);
  // Anything quieter than the bottom of the scale lights nothing.
  expect(meterTravel(0.001)).toBe(0);
  expect(meterTravel(Number.NaN)).toBe(0);
});

it("lights whole segments, the first as soon as there is any signal on the scale", () => {
  expect(litSegments(0, 12)).toBe(0);
  expect(litSegments(0.01, 12)).toBe(1);
  expect(litSegments(0.5, 12)).toBe(6);
  expect(litSegments(1, 12)).toBe(12);
});

it("says the level in decibels, and silence in words", () => {
  expect(meterText(1)).toBe("0.0 dB");
  expect(meterText(0.5)).toBe("-6.0 dB");
  expect(meterText(0)).toBe("silent");
});

it("holds a peak, then lets it fall, and takes a higher one at once", () => {
  let peak = holdPeak({ level: 0, age: 0 }, 0.8, 16);
  expect(peak.level).toBe(0.8);
  // The signal drops; the marker stays for the hold time.
  for (let frame = 0; frame < 30; frame++) peak = holdPeak(peak, 0.1, 16);
  expect(peak.level).toBe(0.8);
  for (let frame = 0; frame < 200; frame++) peak = holdPeak(peak, 0.1, 16);
  expect(peak.level).toBeCloseTo(0.1, 6);
  expect(holdPeak(peak, 0.9, 16)).toEqual({ level: 0.9, age: 0 });
});

it("rises with the signal at once and falls back gradually, as a meter's needle does", () => {
  expect(meterFall(0.2, 0.9, 16)).toBe(0.9);
  // The signal has gone quiet between two hits: the reading sinks, it does not drop.
  const sinking = meterFall(0.9, 0, 16);
  expect(sinking).toBeLessThan(0.9);
  expect(sinking).toBeGreaterThan(0.8);
  let level = 0.9;
  for (let frame = 0; frame < 200; frame++) level = meterFall(level, 0, 16);
  expect(level).toBe(0);
  // It never falls below what is actually there.
  expect(meterFall(0.9, 0.5, 5000)).toBe(0.5);
});

it("latches its over lamp at full scale and holds it after the last such sample", () => {
  // Under full scale, however close, nothing is over.
  expect(holdOver(notOver, 0.999, 16)).toEqual(notOver);
  expect(holdOver(notOver, Number.NaN, 16)).toEqual(notOver);
  // One sample at full scale lights it, though it is gone by the next look.
  let over = holdOver(notOver, 1, 16);
  expect(over).toEqual({ lit: true, age: 0 });
  const frames = Math.floor(overHoldMs / 16) - 1;
  for (let frame = 0; frame < frames; frame++) over = holdOver(over, 0.2, 16);
  expect(over.lit).toBe(true);
  // It goes out the hold time after the last over, not the first.
  over = holdOver(over, 1.4, 16);
  expect(over).toEqual({ lit: true, age: 0 });
  for (let frame = 0; frame < frames; frame++) over = holdOver(over, 0, 16);
  expect(over.lit).toBe(true);
  for (let frame = 0; frame < 3; frame++) over = holdOver(over, 0, 16);
  expect(over).toEqual(notOver);
  // Long enough to be seen across a room, short enough to say when it happened.
  expect(overHoldMs).toBeGreaterThanOrEqual(1000);
  expect(overHoldMs).toBeLessThanOrEqual(3000);
  // Time does not run backwards.
  expect(holdOver({ lit: true, age: 100 }, 0, -50)).toEqual({ lit: true, age: 100 });
});

const Hot = Html.component({ name: "Hot", message: Schema.Never, model: Schema.Null }).make({
  init: () => null,
  update: {},
  view: (h) =>
    h.div(
      Meter(h, {
        label: "Over",
        level: 0.25,
        peak: 1,
        over: true,
        segments: 12,
        orientation: "Vertical",
      }),
      Meter(h, { label: "Under", level: 0.25, over: false, segments: 12, orientation: "Vertical" }),
    ),
});

it.effect("keeps its top lamp lit while over, above a level that has fallen, and says so", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Hot, {});
    s.expect(HtmlLocator.role("meter", { name: "Over" })).toHaveAttributes({
      "aria-valuetext": "-12.0 dB, over",
      "data-over": "",
    });
    s.expect(HtmlLocator.role("meter", { name: "Under" })).toHaveAttribute(
      "aria-valuetext",
      "-12.0 dB",
    );
    // A quarter amplitude lights nine of twelve on each; the over lamp is one more, and
    // it is the top one, which the held peak then leaves alone.
    expect(s.all(Locator.attr("data-lit"))).toHaveLength(19);
    const latched = s.all(Locator.attr("data-over-lamp"));
    expect(latched).toHaveLength(1);
    expect(latched[0]?.attrs?.["data-lit"]).toBe("");
    expect(latched[0]?.attrs?.["data-lamp"]).toBe("Segment");
    expect(s.all(Locator.attr("data-peak"))).toHaveLength(0);
  }),
);

const Pair = Html.component({ name: "Pair", message: Schema.Never, model: Schema.Null }).make({
  init: () => null,
  update: {},
  view: (h) =>
    h.div(
      Meter(h, { label: "Left", level: 0.5, peak: 1, segments: 12, orientation: "Vertical" }),
      Meter(h, { label: "Right", level: 0, segments: 12, orientation: "Horizontal" }),
    ),
});

it.effect("reads as a meter with its level in decibels, and lights the segments below it", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Pair, {});
    s.expect(HtmlLocator.role("meter", { name: "Left" })).toHaveAttributes({
      "aria-valuemin": "0",
      "aria-valuemax": "100",
      "aria-valuenow": "87",
      "aria-valuetext": "-6.0 dB",
    });
    s.expect(HtmlLocator.role("meter", { name: "Right" })).toHaveAttribute(
      "aria-valuetext",
      "silent",
    );
    // Half amplitude is 87% of the way up, which rounds to ten of twelve segments;
    // nothing is lit on the silent one.
    expect(s.all(Locator.attr("data-lit"))).toHaveLength(10);
    // The held peak marks the top segment, which the level itself has not reached.
    expect(s.all(Locator.attr("data-peak"))).toHaveLength(1);
  }),
);
