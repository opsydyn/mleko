import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import {
  filterName,
  formatFrequency,
  idealResponse,
  ResponseCurve,
  responseFrequencies,
  responsePoints,
} from "./response.ts";

const at = (filter: Parameters<typeof idealResponse>[0], hz: number) =>
  idealResponse(filter, [hz])[0]!;
const lowpass = { mode: "Lowpass", cutoff: 1000, resonance: 0, poles: 2 } as const;
const between = (minimum: number, maximum: number) =>
  Schema.Finite.check(Schema.isBetween({ minimum, maximum }));

it("spaces its frequencies evenly to the ear, from 20 Hz to 20 kHz", () => {
  const frequencies = responseFrequencies();
  expect(frequencies).toHaveLength(128);
  expect(frequencies[0]).toBeCloseTo(20);
  expect(frequencies.at(-1)).toBeCloseTo(20000);
  // Each step is the same ratio, as an octave is to the ear.
  const ratio = frequencies[1]! / frequencies[0]!;
  expect(frequencies[100]! / frequencies[99]!).toBeCloseTo(ratio);
});

it("cuts as a filter of its order does: 12 dB an octave for two poles, 24 for four", () => {
  // Two poles with no resonance are 3 dB down at the cutoff, and flat well below it.
  expect(at(lowpass, 1000)).toBeCloseTo(-3, 0);
  expect(Math.abs(at(lowpass, 20))).toBeLessThan(0.1);
  // A decade above the cutoff: about 40 dB down for two poles, 80 for four.
  expect(at(lowpass, 10000)).toBeLessThan(-38);
  expect(at(lowpass, 10000)).toBeGreaterThan(-42);
  expect(at({ ...lowpass, poles: 4 }, 10000)).toBeLessThan(-76);
  // A high-pass is the mirror image.
  const highpass = { ...lowpass, mode: "Highpass" } as const;
  expect(at(highpass, 1000)).toBeCloseTo(-3, 0);
  expect(at(highpass, 100)).toBeLessThan(-38);
  expect(Math.abs(at(highpass, 20000))).toBeLessThan(0.1);
  // A band-pass passes its cutoff and falls away on both sides.
  const bandpass = { ...lowpass, mode: "Bandpass", resonance: 0.5 } as const;
  expect(Math.abs(at(bandpass, 1000))).toBeLessThan(0.1);
  expect(at(bandpass, 100)).toBeLessThan(-15);
  expect(at(bandpass, 10000)).toBeLessThan(-15);
});

it("rises to a peak at the cutoff as resonance is turned up", () => {
  const peaks = [0, 0.25, 0.5, 0.75, 1].map((resonance) =>
    Math.max(...idealResponse({ ...lowpass, resonance })),
  );
  for (const [lower, higher] of peaks.slice(1).map((peak, i) => [peaks[i]!, peak]))
    expect(higher).toBeGreaterThan(lower!);
  expect(peaks.at(-1)).toBeGreaterThan(20);
});

it("loses bass as a four-pole ladder does when its resonance is turned up", () => {
  const ladder = { ...lowpass, cutoff: 2000, poles: 4 } as const;
  expect(Math.abs(at(ladder, 20))).toBeLessThan(0.1);
  expect(at({ ...ladder, resonance: 1 }, 20)).toBeLessThan(-10);
});

it.prop(
  "always gives a finite level for every frequency, whatever it is set to",
  {
    cutoff: Schema.Number,
    resonance: Schema.Number,
    mode: Schema.Literals(["Lowpass", "Highpass", "Bandpass"]),
    poles: Schema.Literals([2, 4]),
  },
  ({ cutoff, resonance, mode, poles }) => {
    const response = idealResponse({ mode, cutoff, resonance, poles });
    expect(response).toHaveLength(128);
    expect(response.every(Number.isFinite)).toBe(true);
  },
);

it("reads a cutoff it cannot use as 1 kHz, and silence as its floor, not minus infinity", () => {
  expect(idealResponse({ ...lowpass, cutoff: Number.NaN })).toEqual(idealResponse(lowpass));
  expect(idealResponse({ ...lowpass, resonance: Number.NaN })).toEqual(idealResponse(lowpass));
  // A high-pass passes nothing at 0 Hz: the bottom of the scale, a finite number.
  expect(idealResponse({ ...lowpass, mode: "Highpass" }, [0])).toEqual([-120]);
});

it.prop(
  "draws across the whole screen, and never more than a tenth off its top or bottom",
  { levels: Schema.Array(Schema.Number).check(Schema.isMinLength(2)), width: between(40, 800) },
  ({ levels, width }) => {
    const points = responsePoints(levels, { width, height: 100 });
    expect(points[0]!.x).toBe(0);
    expect(points.at(-1)!.x).toBeCloseTo(width);
    expect(points.every((point) => point.y >= -10 - 1e-9 && point.y <= 110 + 1e-9)).toBe(true);
  },
);

it("puts 0 dB where the scale says, and lets a deep cut fall off the bottom", () => {
  // +18 dB to -48 dB: 0 dB is 18 parts of 66 down.
  expect(responsePoints([0, 0], { width: 100, height: 66 })[0]!.y).toBeCloseTo(18);
  expect(responsePoints([18, -48], { width: 100, height: 66 }).map((p) => p.y)).toEqual([0, 66]);
  // Past the bottom of the scale the line keeps falling, out of sight, not along the edge.
  const [deep, deeper] = responsePoints([-60, -120], { width: 100, height: 66 });
  expect(deep!.y).toBeGreaterThan(66);
  expect(deeper!.y).toBeCloseTo(66 * 1.1);
});
it("names the filter in words, its cutoff as a panel would print it", () => {
  expect(filterName({ mode: "Lowpass", cutoff: 1240, resonance: 0.4, poles: 4 })).toBe(
    "Low-pass filter, 24 dB per octave, cutoff 1.2 kHz, resonance 40%",
  );
  expect(formatFrequency(80)).toBe("80 Hz");
  expect(formatFrequency(999.7)).toBe("1 kHz");
  expect(formatFrequency(12000)).toBe("12 kHz");
  expect(formatFrequency(440.4)).toBe("440 Hz");
});

const Screen = Html.component({ name: "Screen", message: Schema.Never, model: Schema.Null }).make({
  init: () => null,
  update: ($) => $.set(null),
  view: (h) =>
    h.div.children(
      ResponseCurve(h, { response: idealResponse(lowpass), label: filterName(lowpass) }),
      ResponseCurve(h, {
        response: idealResponse(lowpass),
        measured: idealResponse({ ...lowpass, cutoff: 900 }),
        label: "Measured filter",
      }),
    ),
});

it.effect("is one picture to a screen reader, and shows a measured trace only when given", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Screen, {});
    const part = (name: string) =>
      Locator.and(Locator.tag("path"), Locator.attr("data-part", name));
    s.expect(
      HtmlLocator.role("img", {
        name: "Low-pass filter, 12 dB per octave, cutoff 1 kHz, resonance 0%",
      }),
    )
      .toHaveCount(1)
      .expect(part("response"))
      .toHaveCount(2)
      .expect(part("measured"))
      .toHaveCount(1);
  }),
);
