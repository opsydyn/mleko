import { expect, test } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { observeGpu } from "./gpu-probe";
import { compare } from "./pixels";
const manifest = JSON.parse(readFileSync(process.env.MLEKO_HOLDOUT, "utf8"));
for (const variant of (process.env.MLEKO_CHOICE ?? "original,direct").split(","))
  for (const item of manifest) {
    test("rotated holdout " + variant + " " + item.name, async ({ page }, info) => {
      await page.addInitScript(observeGpu);
      await page.addInitScript((v) => Object.assign(window, { outlineVariant: v }), variant);
      await page.goto("/?probe&clock=manual");
      await expect(page.getByRole("status")).toHaveText("Ready");
      await page.addStyleTag({
        content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
      });
      await page.getByLabel("MilkDrop preset").setInputFiles(item.file);
      await expect(page.getByRole("status")).toHaveText("Loaded " + item.name + ".milk");
      expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
      const frames = {};
      for (const tick of [1, 30, 60, 90, 120]) {
        await page.evaluate((n) => {
          while (window.mlekoGraph.stats().tick < n) window.mlekoGraph.step();
        }, tick);
        const img = PNG.sync.read(
          await page.locator("canvas").screenshot({ path: info.outputPath(tick + ".png") }),
        );
        const ref = PNG.sync.read(readFileSync(join(item.reference, tick + ".png")));
        const stats = compare(img, ref, "rgb");
        let exact = 0,
          max = 0;
        for (let i = 0; i < 640 * 400; i++) {
          const diff = Math.max(
            ...[0, 1, 2].map((c) => Math.abs(img.data[i * 4 + c] - ref.data[i * 4 + c])),
          );
          if (diff === 0) exact++;
          max = Math.max(max, diff);
        }
        frames[tick] = { ...stats, differentPixels: 640 * 400 - exact, max };
      }
      writeFileSync(
        info.outputPath("holdout.json"),
        JSON.stringify({ variant, preset: item.name, sha256: item.sha256, frames }, null, 2),
      );
    });
  }
