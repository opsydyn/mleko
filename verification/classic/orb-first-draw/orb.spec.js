import { test, expect } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PNG } from "pngjs";
import { compare } from "./pixels";
import { observeGpu } from "./gpu-probe";
for (const name of ["Dark Omen", "Lava Lamp", "Magma Pool", "Temporal Rift"]) {
  test(name, async ({ page }) => {
    const dir = join(process.env.ORB_TRACE, name);
    const captureFrame = Number(process.env.ORB_FRAME || 1);
    const file = "ORB - " + name + ".milk";
    await mkdir(join(dir, "browser" + captureFrame), { recursive: true });
    await page.addInitScript(observeGpu);
    await page.goto("/?probe&clock=manual");
    await expect(page.getByRole("status")).toHaveText("Ready");
    await page.addStyleTag({
      content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
    });
    await page.evaluate((n) => {
      window.orbDraws = [];
      window.orbFrame = n;
    }, captureFrame);
    await page.getByLabel("MilkDrop preset").setInputFiles(join(process.env.ORB_PRESETS, file));
    await expect(page.getByRole("status")).toHaveText("Loaded " + file);
    expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
    const metrics = [];
    for (let frame = 1; frame <= 30; frame++) {
      await page.evaluate((n) => {
        while (window.mlekoGraph.stats().tick < n) window.mlekoGraph.step();
      }, frame);
      expect(await page.evaluate(() => window.mlekoGraph.stats().tick)).toBe(frame);
      if (frame === captureFrame) {
        const count = await page.evaluate(() => window.orbDraws.length);
        expect(count).toBeGreaterThanOrEqual(7);
        for (let i = 0; i < count; i++) {
          const bytes = await page.evaluate((i) => window.orbDraws[i](), i);
          await writeFile(
            join(dir, "browser" + captureFrame, i + ".rgba"),
            Buffer.from(bytes, "base64"),
          );
        }
      }
      const screen = PNG.sync.read(await page.locator("canvas").screenshot());
      const ppm = await readFile(join(dir, frame + ".ppm"));
      const header = Buffer.from("P6\n640 400\n255\n");
      expect(ppm.subarray(0, header.length)).toEqual(header);
      const ref = new PNG({ width: 640, height: 400 });
      for (let i = 0; i < 640 * 400; i++)
        ppm.copy(ref.data, i * 4, header.length + i * 3, header.length + i * 3 + 3);
      metrics.push(compare(screen, ref, "rgb"));
    }
    await writeFile(join(dir, "sequence.json"), JSON.stringify(metrics));
  });
}
