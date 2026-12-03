import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "vite";
import type { renderMixes } from "../../../verification/dj-mode/offline-audio";

declare global {
  interface Window {
    djAudioVerification: { renderMixes: typeof renderMixes };
  }
}

test("renders isolated four-channel cue, exact neutral endpoints and an equal-power midpoint", async ({
  page,
}) => {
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
  await page.addScriptTag({ content: chunk.code });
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
