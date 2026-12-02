import { expect, test } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { PNG } from "pngjs";
import { observeGpu } from "../../../apps/playground/browser/gpu-probe";
import { compare } from "../../../apps/playground/browser/pixels";

const preset = process.env.WIDMO_STAGE_PRESET!;
const native = process.env.WIDMO_NATIVE_DIR!;
const width = 640;
const height = 400;
const header = Buffer.from("P6\n640 400\n255\n");

async function reference(frame: number) {
  const ppm = await readFile(join(native, frame + ".ppm"));
  expect(ppm.subarray(0, header.length)).toEqual(header);
  expect(ppm.length).toBe(header.length + width * height * 3);
  const image = new PNG({ width, height });
  for (let i = 0; i < width * height; i++) {
    ppm.copy(image.data, 4 * i, header.length + 3 * i, header.length + 3 * i + 3);
    image.data[4 * i + 3] = 255;
  }
  return image;
}

for (const mode of ["untouched", "native-history"]) {
  test(mode, async ({ page }, info) => {
    test.setTimeout(120_000);
    const history = await readFile(join(native, "1-overlay.rgba"));
    expect(history.length).toBe(width * height * 4);
    await page.addInitScript(observeGpu);
    await page.goto("/?probe&clock=manual");
    await expect(page.getByRole("status")).toHaveText("Ready");
    await page.addStyleTag({
      content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
    });
    await page.evaluate(
      (bytes) => {
        const replace = bytes
          ? { overlay: Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0)) }
          : {};
        Object.assign(window, { peak: 1, replace });
      },
      mode === "native-history" ? history.toString("base64") : "",
    );
    await page.getByLabel("MilkDrop preset").setInputFiles(preset);
    await expect(page.getByRole("status")).toHaveText("Loaded " + basename(preset));
    expect(await page.evaluate(() => window.widmoProbe.stats.fallback)).toBe(false);
    const readback = await page.evaluate(async () => {
      if (window.widmoGraph.stats().tick !== 1) throw Error("Unexpected import frame");
      const probe = window as unknown as {
        peak?: number;
        replace?: object;
        captures: Record<string, () => Promise<string>>;
      };
      delete probe.peak;
      delete probe.replace;
      return probe.captures.overlay!();
    });
    const actual = Buffer.from(readback, "base64");
    expect(actual.length).toBe(history.length);
    if (mode === "native-history") expect(actual.equals(history)).toBe(true);
    await writeFile(info.outputPath("history.rgba"), actual);
    const rows = [];
    for (const frame of Array.from({ length: 120 }, (_, i) => i + 1)) {
      await page.evaluate((target) => {
        while (window.widmoGraph.stats().tick < target) window.widmoGraph.step();
        if (window.widmoGraph.stats().tick !== target) throw Error("Unexpected capture frame");
      }, frame);
      const screenshot = await page.locator("canvas").screenshot();
      if (frame === 120) await writeFile(info.outputPath(frame + ".png"), screenshot);
      const metrics = compare(PNG.sync.read(screenshot), await reference(frame), "rgb");
      rows.push({ frame, ...metrics });
    }
    await writeFile(info.outputPath("metrics.json"), JSON.stringify(rows, null, 2));
  });
}
