// Read pixels only after drawing. Run separately from all timed tests.
import { chromium } from "@playwright/test";
import { PNG } from "pngjs";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { strict as assert } from "node:assert";
const out = process.argv[2];
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu"] });
const rows = [];
const sheet = new PNG({ width: 1024, height: 320 });
try {
  for (const [label, port] of [
    ["reference", 48769],
    ["geometry", 48768],
  ]) {
    const page = await browser.newPage({
      viewport: { width: 3840, height: 2160 },
      deviceScaleFactor: 1,
    });
    await page.goto(
      "http://127.0.0.1:" +
        port +
        "/?probe&clock=manual&profile=enhanced&scale=reference" +
        (label === "geometry" ? "&geometry=native" : ""),
    );
    await page.getByRole("status").filter({ hasText: "Ready" }).waitFor();
    await page
      .getByLabel("MilkDrop preset")
      .setInputFiles(new URL("native.milk", import.meta.url).pathname);
    await page.getByRole("status").filter({ hasText: "Loaded native.milk" }).waitFor();
    await page.locator("canvas").evaluate((canvas) => {
      canvas.style.cssText =
        "position:fixed!important;z-index:2147483647;left:0;top:0;width:3840px!important;height:2160px!important;max-width:none!important;max-height:none!important";
      window.mlekoGraph.step();
    });
    const image = PNG.sync.read(await page.locator("canvas").screenshot());
    const { width, height, data } = image;
    assert.equal(width, 3840);
    assert.equal(height, 2160);
    let partial = 0,
      red = 0,
      green = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] > 5 && data[i] < 250) partial++;
      if (data[i] === 255) red++;
      green += data[i + 1] / 255;
    }
    // Find a sloping polygon boundary and a wave crossing away from the endpoints.
    for (const [y, channel] of [
      [880, 0],
      [1080, 1],
    ]) {
      let x = channel === 0 ? 300 : 2300;
      while (x < width && data[(width * y + x) * 4 + channel] < 100) x++;
      assert(x < width - 128);
      if (label === "reference") rows.push({ x, y, channel });
      const region = rows[channel];
      PNG.bitblt(
        image,
        sheet,
        region.x - 128,
        region.y - 160,
        256,
        320,
        (label === "geometry" ? 512 : 0) + channel * 256,
        0,
      );
    }
    rows.push({ label, partial, red, greenPerWidth: green / width });
    await page.close();
  }
  writeFileSync(join(out, "edges.png"), PNG.sync.write(sheet), { flag: "wx" });
  writeFileSync(join(out, "edges.json"), JSON.stringify(rows, null, 2) + "\n", { flag: "wx" });
} finally {
  await browser.close();
}
