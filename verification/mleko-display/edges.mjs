import { chromium } from "@playwright/test";
import { PNG } from "pngjs";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { join } from "node:path";

const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu"] });
const out = process.argv[2];
const images = [];
const report = [];
try {
  for (const [port, profile, suffix] of [
    [48769, "enhanced", ""],
    [48768, "enhanced", ""],
    [48768, "authentic", "&aa=display"],
    [48768, "enhanced", "&aa=display"],
  ]) {
    const page = await browser.newPage({
      viewport: { width: 960, height: 640 },
      deviceScaleFactor: 1,
    });
    await page.goto(
      "http://127.0.0.1:" + port + "/?probe&clock=manual&profile=" + profile + suffix,
    );
    await page.getByRole("status").filter({ hasText: "Ready" }).waitFor();
    await page.addStyleTag({
      content:
        "canvas{position:fixed!important;left:0;top:0;width:640px!important;height:400px!important}",
    });
    await page
      .getByLabel("MilkDrop preset")
      .setInputFiles(new URL("../mleko-aa/edges.milk", import.meta.url).pathname);
    await page.getByRole("status").filter({ hasText: "Loaded edges.milk" }).waitFor();
    await page.evaluate(() => window.mlekoGraph.step());
    const image = PNG.sync.read(await page.locator("canvas").screenshot());
    assert.equal(image.width, 640);
    assert.equal(image.height, 400);
    images.push(image);
    const readings = [0, 1].map((channel) => {
      let partial = 0,
        sum = 0,
        max = 0;
      for (let i = channel; i < image.data.length; i += 4) {
        const n = image.data[i];
        if (n > 8 && n < 247) partial++;
        sum += n;
        max = Math.max(n, max);
      }
      return { partial, sum, max };
    });
    report.push({ port, profile, suffix, readings });
    await page.close();
  }
} finally {
  await browser.close();
}
assert(images[0].data.equals(images[1].data));
const comparison = new PNG({ width: 1280, height: 400 });
for (const [index, image] of [images[0], images[3]].entries()) {
  PNG.bitblt(image, comparison, 0, 0, 640, 400, index * 640, 0);
}
writeFileSync(join(out, "edges.png"), PNG.sync.write(comparison));
writeFileSync(join(out, "edges.json"), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report));
