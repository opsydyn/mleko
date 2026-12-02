import { expect, test } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PNG } from "pngjs";
import { observeGpu } from "./gpu-probe";

const root = process.env.WIDMO_MATRIX!;
const plan = JSON.parse(readFileSync(join(root, "matrix.json"), "utf8")) as {
  poses: { frame: number; originalFrame: number; points: [number, number][] }[];
  controls: { label: string; fillRow: number; lineRow: number }[];
};
for (const file of readdirSync(root)
  .filter((n) => n.endsWith(".milk"))
  .sort()) {
  test("outline matrix " + file, async ({ page }, info) => {
    await page.addInitScript(observeGpu);
    await page.goto("/?probe&clock=manual");
    const status = page.getByRole("status");
    await expect(status).toHaveText("Ready");
    await page.addStyleTag({
      content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
    });
    await page.getByLabel("MilkDrop preset").setInputFiles(join(root, file));
    await expect(status).toHaveText("Loaded " + file);
    const gpu = await page.evaluate(() => window.widmoProbe.stats);
    expect(gpu.adapter).toBeTruthy();
    expect(gpu.fallback).toBe(false);
    const output = [];
    for (const { frame, originalFrame, points } of plan.poses) {
      await page.evaluate((t) => {
        while (window.widmoGraph.stats().tick < t) window.widmoGraph.step();
      }, frame);
      expect(await page.evaluate(() => window.widmoGraph.stats().tick)).toBe(frame);
      const image = PNG.sync.read(await page.locator("canvas").screenshot());
      expect([image.width, image.height]).toEqual([640, 400]);
      const pixel = (x: number, y: number) => [
        ...image.data.subarray(4 * (y * 640 + x), 4 * (y * 640 + x) + 3),
      ];
      for (const [x, y] of points) {
        output.push({
          frame,
          originalFrame,
          x,
          y,
          back: pixel(x, 390),
          edge: pixel(x, y),
          fill: plan.controls.map((c) => pixel(x, c.fillRow)),
          line: plan.controls.map((c) => pixel(x, c.lineRow)),
        });
      }
    }
    await writeFile(info.outputPath("samples.json"), JSON.stringify({ file, samples: output }));
  });
}
