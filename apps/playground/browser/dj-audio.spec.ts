import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "vite";
import type { Page } from "@playwright/test";
import type { renderColours, renderMixes } from "../../../verification/dj-mode/offline-audio";

declare global {
  interface Window {
    djAudioVerification: { renderMixes: typeof renderMixes; renderColours: typeof renderColours };
  }
}

let verification: Promise<string> | undefined;
async function installVerification(page: Page) {
  verification ??= (async () => {
    const entry = fileURLToPath(
      new URL("../../../verification/dj-mode/offline-audio.ts", import.meta.url),
    );
    const result = await build({
      configFile: false,
      logLevel: "silent",
      build: { write: false, lib: { entry, formats: ["iife"], name: "djAudioVerification" } },
    });
    const [bundle] = Array.isArray(result) ? result : [result];
    if (!bundle || !("output" in bundle))
      throw new Error("Expected offline audio verification bundle");
    const chunk = bundle.output.find((item) => item.type === "chunk");
    if (!chunk) throw new Error("Missing offline audio verification entry");
    return chunk.code;
  })();
  await page.addScriptTag({ content: await verification });
}

test("echoes three quarters of a beat behind and rings on after the knob returns; gates on the sixteenths", async ({
  page,
}) => {
  await installVerification(page);
  const { echo, gate } = await page.evaluate(() => window.djAudioVerification.renderColours());
  await test.info().attach("dj-colours-offline.json", {
    body: JSON.stringify({ echo, gate }, null, 2),
    contentType: "application/json",
  });
  const [echoed, plain] = echo;
  if (!echoed || !plain) throw new Error("Expected both echo renders");
  // Each repeat comes 0.3 s after the last, and nothing sounds between them.
  for (const quiet of echoed.between) expect(quiet).toBeLessThan(0.01 * echoed.burst);
  const [first, second, third] = echoed.repeats as [number, number, number];
  // The first repeat comes back at 0.7 of the sound, each next at 0.6 of the last. The
  // knob went back to centre before any of them, so these are the tail ringing on.
  expect(first / echoed.burst).toBeGreaterThan(0.6);
  expect(first / echoed.burst).toBeLessThan(0.8);
  for (const [later, earlier] of [
    [second, first],
    [third, second],
  ] as const) {
    expect(later / earlier).toBeGreaterThan(0.5);
    expect(later / earlier).toBeLessThan(0.7);
  }
  // The plain filter, turned the same, leaves no echo.
  expect(plain.burst).toBeCloseTo(echoed.burst, 3);
  for (const level of [...plain.between, ...plain.repeats]) expect(level).toBeLessThan(1e-4);
  const [full, half] = gate;
  if (!full || !half) throw new Error("Expected both gate renders");
  // Half a turn: shut for the second half of every sixteenth. A quarter: half shut.
  expect(full.open).toBeGreaterThan(0.17);
  expect(full.shut / full.open).toBeLessThan(0.01);
  expect(half.shut / half.open).toBeGreaterThan(0.45);
  expect(half.shut / half.open).toBeLessThan(0.55);
});

test("renders isolated four-channel cue, exact neutral endpoints and an equal-power midpoint", async ({
  page,
}) => {
  await installVerification(page);
  const measurements = await page.evaluate(() => window.djAudioVerification.renderMixes());
  await test.info().attach("dj-mixer-offline.json", {
    body: JSON.stringify(measurements, null, 2),
    contentType: "application/json",
  });
  expect(measurements).toHaveLength(6);
  for (const row of measurements) {
    expect(row.cueEnabled, row.scene).toBe(row.scene === "four-channel cue");
    expect(row.maxAbsoluteError).toHaveLength(row.channels);
    for (const error of row.maxAbsoluteError) {
      if (row.scene === "middle") expect(error).toBeLessThan(6e-8);
      else expect(error, row.scene).toBe(0);
    }
  }
});
