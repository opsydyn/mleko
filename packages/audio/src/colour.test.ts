import { expect, it } from "@effect/vitest";
import fc from "fast-check";
import { colours, colourSetting, echoDelay, gateCurve, gateLevel, gatePulses } from "./colour";
import { filterSetting } from "./local-track";

// A test that `check` holds for every value fast-check draws from `values`.
const prop = <T>(name: string, values: fc.Arbitrary<T>, check: (value: T) => void) =>
  it(name, () => fc.assert(fc.property(values, check)));
const knob = fc.double({ min: -1, max: 1, noNaN: true });
const colour = fc.constantFrom(...colours);

prop(
  "filters the same whichever colour is chosen, so a colour only ever adds its effect",
  fc.record({ colour, value: knob }),
  ({ colour, value }) => {
    expect(colourSetting(colour, value).filter).toEqual(filterSetting(value));
  },
);

prop(
  "brings in only the chosen effect: Filter none, Echo no gate, Gate no echo",
  fc.record({ colour, value: knob }),
  ({ colour, value }) => {
    const { echo, gate } = colourSetting(colour, value);
    if (colour !== "Echo") expect(echo).toBe(0);
    if (colour !== "Gate") expect(gate).toBe(0);
  },
);

it("adds nothing at centre, all of it from half a turn either way, and half at a quarter", () => {
  for (const effect of ["Echo", "Gate"] as const) {
    const amount = (value: number) => {
      const setting = colourSetting(effect, value);
      return effect === "Echo" ? setting.echo : setting.gate;
    };
    expect(amount(0)).toBe(0);
    expect(amount(-0.25)).toBeCloseTo(0.5, 12);
    expect(amount(0.25)).toBeCloseTo(0.5, 12);
    for (const full of [-1, -0.5, 0.5, 0.75, 1]) expect(amount(full)).toBe(1);
  }
});

prop(
  "turns the effect up as the knob turns away from centre, on either side alike",
  fc.record({ a: knob, b: knob, effect: fc.constantFrom("Echo" as const, "Gate" as const) }),
  ({ a, b, effect }) => {
    const amount = (value: number) => {
      const setting = colourSetting(effect, value);
      return effect === "Echo" ? setting.echo : setting.gate;
    };
    if (Math.abs(a) <= Math.abs(b)) expect(amount(a)).toBeLessThanOrEqual(amount(b));
    expect(amount(a)).toBe(amount(-a));
  },
);

it("treats a knob past either end as at that end", () => {
  expect(colourSetting("Echo", 5)).toEqual(colourSetting("Echo", 1));
  expect(colourSetting("Gate", -5)).toEqual(colourSetting("Gate", -1));
});

it("opens the gate on each sixteenth and closes it for the second half, with short edges", () => {
  expect(gatePulses).toBe(4);
  expect(gateLevel(0)).toBe(1);
  expect(gateLevel(0.25)).toBe(1);
  expect(gateLevel(0.49)).toBe(1);
  expect(gateLevel(0.6)).toBe(0);
  expect(gateLevel(0.9)).toBe(0);
  // The edges take a few percent of the pulse: milliseconds, so they do not click.
  expect(gateLevel(0.52)).toBeGreaterThan(0);
  expect(gateLevel(0.52)).toBeLessThan(1);
  expect(gateLevel(0.98)).toBeGreaterThan(0);
  expect(gateLevel(0.98)).toBeLessThan(1);
});

prop(
  "keeps the gate between shut and open, and the same on every pulse",
  fc.record({ phase: fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }) }),
  ({ phase }) => {
    const level = gateLevel(phase);
    expect(level).toBeGreaterThanOrEqual(0);
    expect(level).toBeLessThanOrEqual(1);
    expect(gateLevel(phase + 3)).toBeCloseTo(level, 9);
  },
);

it("shapes a beat's phase, 0 up to 1, into four pulses, open again where the beat begins", () => {
  const curve = gateCurve();
  // A wave shaper reads its curve from input -1 to 1. The phase uses the upper half.
  const at = (input: number) => {
    const index = ((input + 1) / 2) * (curve.length - 1);
    const below = Math.floor(index);
    const next = curve[Math.min(curve.length - 1, below + 1)]!;
    return curve[below]! + (index - below) * (next - curve[below]!);
  };
  for (let pulse = 0; pulse < gatePulses; pulse++) {
    const start = pulse / gatePulses;
    expect(at(start + 0.1 / gatePulses)).toBe(1);
    expect(at(start + 0.75 / gatePulses)).toBe(0);
  }
  // The beat's end is the next beat's start, so the gate is open there too.
  expect(curve[curve.length - 1]).toBe(1);
  expect(at(0)).toBe(1);
  // Nothing on the beat input reads as the start of a beat: open.
  expect(at(-0.5)).toBe(1);
  for (const level of curve) {
    expect(level).toBeGreaterThanOrEqual(0);
    expect(level).toBeLessThanOrEqual(1);
  }
});

it("echoes three quarters of a beat behind, within what the delay line can hold", () => {
  expect(echoDelay(0.5)).toBeCloseTo(0.375, 12);
  expect(echoDelay(60 / 124)).toBeCloseTo(0.75 * (60 / 124), 12);
  expect(echoDelay(10)).toBe(1.5);
  expect(echoDelay(0.01)).toBe(0.05);
});
