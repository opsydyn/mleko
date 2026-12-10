import { Html } from "effect/ui/html";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { markText, markTravel, meterMarks, MeterScale } from "./meter-scale.ts";
import { litSegments, meterTravel } from "./meter.ts";

it("places each figure where a signal at that level reaches on the meter", () => {
  expect(markTravel(0)).toBe(1);
  // 6 dB down is half the amplitude, an eighth of the way down a 48 dB scale.
  expect(markTravel(-6)).toBeCloseTo(meterTravel(0.5), 2);
  expect(markTravel(-24)).toBeCloseTo(0.5, 6);
  // Below the bottom of the scale there is nowhere to print.
  expect(markTravel(-60)).toBe(0);
  // A level at a mark lights the ladder up to the mark: -12 dB lights 9 of 12.
  expect(litSegments(markTravel(-12), 12)).toBe(9);
});

it("prints levels as a mixer does, without their sign", () => {
  expect(markText(0)).toBe("0");
  expect(markText(-6)).toBe("6");
  expect(markText(-40)).toBe("40");
});

it("orders the usual figures from quiet to full scale, closer together near the top", () => {
  expect([...meterMarks].sort((a, b) => a - b)).toEqual([...meterMarks]);
  expect(meterMarks.at(-1)).toBe(0);
});

const Scales = Html.component({ name: "Scales", message: Schema.Never, model: Schema.Null }).make({
  init: () => null,
  update: {},
  view: (h) =>
    h.div(
      MeterScale(h, { orientation: "Vertical" }),
      MeterScale(h, { orientation: "Horizontal", marks: [-20, -6, 0] }),
    ),
});

it.effect("is printing only: hidden from assistive technology, one figure for each mark", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Scales, {});
    expect(s.all(Locator.attr("aria-hidden", "true"))).toHaveLength(2);
    s.expect(Locator.attr("data-meter-scale", "Vertical")).toHaveText("40302010630");
    s.expect(Locator.attr("data-meter-scale", "Horizontal")).toHaveText("2060");
  }),
);
