import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { parseMilk } from "./milk";
const fixture = readFileSync(
  new URL("../../../verification/fixtures/first-light.milk", import.meta.url),
  "utf8",
);
it("reads the original preset and applies its numbered equations to time and audio", () => {
  const p = parseMilk(fixture);
  expect(p.values.fdecay).toBe(0.97);
  expect(p.frame.zoom(0, 4)).toBeCloseTo(1.014);
  expect(p.frame.wave_r(1, 0)).toBeCloseTo(0.75 + 0.25 * Math.sin(0.7));
  const blue = parseMilk(fixture.replace("wave_b=0.030000", "wave_b=0.88"));
  expect(blue.frame.wave_b(0, 1)).toBe(0.88);
});
it("diagnoses unsupported features and invalid numbers before replacing the scene", () => {
  for (const [text, error] of [
    [fixture + "warp_1=shader body", /warp_1/i],
    [fixture.replace("nWaveMode=7", "nWaveMode=4"), /mode/i],
    [fixture.replace("bass_att", "window.alert(1)"), /expression|token|symbol/i],
    [fixture.replace("0.970000", "1e999"), /decay/i],
    ["broken", /preset00/i],
  ] as const)
    expect(() => parseMilk(text)).toThrow(error);
});

it("diagnoses composite shader requirements in a versioned MilkDrop header", () => {
  const header = "MILKDROP_PRESET_VERSION=201\nPSVERSION_WARP=0\nPSVERSION_COMP=";
  expect(() => parseMilk(header + "4\n" + fixture)).toThrow(/composite shader/i);
  expect(parseMilk(header + "0\n" + fixture).values.badditivewaves).toBe(1);
});
