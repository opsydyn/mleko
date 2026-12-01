import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect, Boolean as Bool } from "effect";

import { Wheel } from "./control.ts";
import { Knob } from "./knob.ts";
import { markAngle, scaleMarks } from "./scale.ts";

const gain = { min: -12, max: 12, taper: "Linear" as const };
const filter = { min: 20, max: 20000, taper: "Log" as const };

it("spaces marks evenly round the dial, which on a Log knob is evenly in octaves", () => {
  expect(scaleMarks(gain, 5).map((mark) => mark.value)).toEqual([-12, -6, 0, 6, 12]);
  const decades = scaleMarks(filter, 4).map((mark) => Math.round(mark.value));
  expect(decades).toEqual([20, 200, 2000, 20000]);
});

it("prints each mark with the caller's wording, or not at all", () => {
  const plain = scaleMarks(gain, 3);
  expect(plain.every((mark) => mark.label === undefined)).toBe(true);
  const worded = scaleMarks(
    gain,
    3,
    (value) => Bool.match(value > 0, { onTrue: () => "+", onFalse: () => "" }) + value,
  );
  expect(worded.map((mark) => mark.label)).toEqual(["-12", "0", "+12"]);
  // A single mark sits at the bottom of the range rather than dividing by zero.
  expect(scaleMarks(gain, 1).map((mark) => mark.value)).toEqual([-12]);
});

it("puts a mark where the pointer is when the knob reads that value", () => {
  // The knob sweeps 270 degrees, centred on straight up.
  expect(markAngle(gain, -12)).toBe(-135);
  expect(markAngle(gain, 0)).toBe(0);
  expect(markAngle(gain, 12)).toBe(135);
  expect(markAngle(filter, 632.4555)).toBeCloseTo(0, 3);
  // A mark outside the range is held at the nearest stop.
  expect(markAngle(gain, 99)).toBe(135);
});

const props = {
  label: "Gain",
  valueText: "0.0 dB",
  value: 0,
  rest: 0,
  ...gain,
};
const dial = HtmlLocator.role("slider");

it.effect("draws a tick for every mark and a number for those that have one", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Knob, {
      ...props,
      scale: [
        { value: -12, label: "-12" },
        { value: -6 },
        { value: 0, label: "0" },
        { value: 6 },
        { value: 12, label: "+12" },
      ],
    });
    s.expectMount(Wheel());
    expect(s.all(Locator.attr("data-mark"))).toHaveLength(5);
    s.expect(Locator.text("+12")).toExist();
    s.expect(Locator.text("-12")).toExist();
    // The scale is printing, not content: the knob still speaks its own value.
    s.expect(dial).toHaveAttribute("aria-valuetext", "0.0 dB");
    expect(s.all(Locator.attr("data-scale"))).toHaveLength(1);
    expect(s.query(Locator.attr("data-scale"))?.attrs?.["aria-hidden"]).toBe("true");
  }),
);

it.effect("leaves a knob with no scale exactly as it was", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Knob, props);
    s.expectMount(Wheel());
    expect(s.all(Locator.attr("data-mark"))).toHaveLength(0);
    expect(s.all(Locator.attr("data-scale"))).toHaveLength(0);
  }),
);
