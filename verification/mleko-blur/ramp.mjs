import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { PNG } from "pngjs";
import assert from "node:assert/strict";
import { join } from "node:path";

const out = process.argv[2];
const stacked = new PNG({ width: 640, height: 800 });
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu"] });
const readings = [];
try {
  for (const [index, port] of [48769, 48768].entries()) {
    const page = await browser.newPage({
      viewport: { width: 960, height: 640 },
      deviceScaleFactor: 1,
    });
    await page.goto("http://127.0.0.1:" + port + "/?probe&clock=manual&profile=enhanced");
    await page.getByRole("status").filter({ hasText: "Ready" }).waitFor();
    await page.getByLabel("MilkDrop preset").setInputFiles({
      name: "blur-ramp.milk",
      mimeType: "text/plain",
      buffer: readFileSync(new URL("./blur-ramp.milk", import.meta.url)),
    });
    await page.getByRole("status").filter({ hasText: "Loaded blur-ramp.milk" }).waitFor();
    await page.addStyleTag({
      content:
        "canvas{position:fixed!important;left:0;top:0;width:640px!important;height:400px!important}",
    });
    await page.evaluate(() => {
      window.mlekoGraph.step();
      window.mlekoGraph.step();
    });
    const image = PNG.sync.read(await page.locator("canvas").screenshot());
    assert.equal(image.width, 640);
    assert.equal(image.height, 400);
    PNG.bitblt(image, stacked, 0, 0, 640, 400, 0, index * 400);
    readings.push(
      [0, 1, 2].map((channel) => {
        const row = Array.from(
          { length: 640 },
          (_, x) => image.data[(200 * 640 + x) * 4 + channel],
        );
        return {
          levels: new Set(row).size,
          min: Math.min(...row),
          max: Math.max(...row),
          mid: row[320],
        };
      }),
    );
    await page.close();
  }
} finally {
  await browser.close();
}
writeFileSync(join(out, "ramp.png"), PNG.sync.write(stacked));
writeFileSync(join(out, "ramp.json"), JSON.stringify(readings, null, 2) + "\n");
console.log(readings);
