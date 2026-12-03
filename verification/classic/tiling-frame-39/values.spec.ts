import { expect, test } from "@playwright/test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { observeGpu } from "./gpu-probe";
const probes = process.env.WIDMO_TAP_PROBES!;
const frame = Number(process.env.WIDMO_TAP_FRAME ?? 39);
if (!Number.isInteger(frame) || frame < 1 || frame > 120) throw Error("Expected frame 1–120");
for (const name of readdirSync(probes).filter((n) => n.endsWith(".milk"))) {
  test(`frame ${frame} sampled values ${name}`, async ({ page }) => {
    await page.addInitScript(observeGpu);
    await page.goto("/?probe&clock=manual");
    const status = page.getByRole("status");
    await expect(status).toHaveText("Ready");
    await page.addStyleTag({
      content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
    });
    await page.getByLabel("MilkDrop preset").setInputFiles(join(probes, name));
    await expect(status).toHaveText("Loaded " + name);
    expect(await page.evaluate(() => window.widmoProbe.stats.fallback)).toBe(false);
    await page.evaluate((target) => {
      while (window.widmoGraph.stats().tick < target) window.widmoGraph.step();
    }, frame);
    await page
      .locator("canvas")
      .screenshot({ path: join(process.env.WIDMO_TAP_OUT!, name + ".png") });
  });
}
