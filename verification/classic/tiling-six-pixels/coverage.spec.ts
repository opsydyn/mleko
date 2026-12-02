import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { expect, test } from "@playwright/test";
import { PNG } from "pngjs";
import { observeGpu } from "./gpu-probe";

test("measures smooth outline coverage over black", async ({ page }, info) => {
  const preset = process.env.WIDMO_COVERAGE_PRESET!;
  const native = process.env.WIDMO_COVERAGE_NATIVE!;
  const points = [
    [2, 308, 27],
    [52, 556, 4],
    [57, 564, 12],
    [57, 565, 12],
    [57, 566, 12],
    [58, 584, 13],
    [58, 585, 13],
  ] as const;
  const samples = [];
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page.getByLabel("MilkDrop preset").setInputFiles(preset);
  await expect(status).toHaveText("Loaded " + basename(preset));
  const gpu = await page.evaluate(() => window.widmoProbe.stats);
  expect(gpu.adapter).toBeTruthy();
  expect(gpu.fallback).toBe(false);

  for (const frame of [2, 52, 57, 58]) {
    await page.evaluate((target) => {
      while (window.widmoGraph.stats().tick < target) window.widmoGraph.step();
    }, frame);
    const capture = PNG.sync.read(await page.locator("canvas").screenshot());
    expect([capture.width, capture.height]).toEqual([640, 400]);
    const reference = await readFile(join(native, frame + "-shapes.rgba"));
    expect(reference.length).toBe(640 * 400 * 4);
    for (const [tick, x, y] of points) {
      if (tick !== frame) continue;
      const pixel = 4 * (640 * y + x);
      const n = reference[pixel]!;
      const w = capture.data[pixel]!;
      expect([...reference.subarray(pixel, pixel + 3)]).toEqual([n, n, n]);
      expect([...capture.data.subarray(pixel, pixel + 3)]).toEqual([w, w, w]);
      samples.push({ frame, x, y, nativeCoverageLevel: n, widmoCoverageLevel: w });
    }
  }

  const fixtureSha256 = createHash("sha256")
    .update(await readFile(preset))
    .digest("hex");
  await writeFile(
    info.outputPath("outline-coverage.json"),
    JSON.stringify({ fixtureSha256, samples }, null, 2) + "\n",
  );
});
