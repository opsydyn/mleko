import { expect, test } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { observeGpu } from "../../../apps/playground/browser/gpu-probe";

function summarize(before: Buffer, after: Buffer) {
  expect(before.length).toBe(640 * 400 * 4);
  expect(after.length).toBe(before.length);
  let changed = 0;
  for (let i = 0; i < before.length; i += 4) {
    if ([0, 1, 2].some((c) => before[i + c] !== after[i + c])) changed++;
  }
  return {
    changed,
    cornerBefore: [...before.subarray(0, 3)],
    cornerAfter: [...after.subarray(0, 3)],
  };
}

for (const preset of ["original", "constant", "constant-no-blur"]) {
  for (const frame of [1, 2]) {
    test(preset + " frame " + frame, async ({ page }, info) => {
      const root = process.env.MLEKO_BORDER_DIR!;
      await page.addInitScript(observeGpu);
      await page.goto("/?probe&clock=manual");
      await expect(page.getByRole("status")).toHaveText("Ready");
      await page.addStyleTag({
        content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
      });
      await page.evaluate((peak) => Object.assign(window, { peak }) && undefined, frame);
      await page
        .getByLabel("MilkDrop preset")
        .setInputFiles(join(root, "controls", preset + ".milk"));
      await expect(page.getByRole("status")).toHaveText("Loaded " + preset + ".milk");
      expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
      const result = await page.evaluate(async (target) => {
        while (window.mlekoGraph.stats().tick < target) window.mlekoGraph.step();
        if (window.mlekoGraph.stats().tick !== target) throw Error("Unexpected frame");
        const probe = window as unknown as {
          observedBorder: number[];
          captures: Record<string, () => Promise<string>>;
        };
        return {
          rgba: probe.observedBorder,
          before: await probe.captures.basic!(),
          after: await probe.captures.overlay!(),
        };
      }, frame);
      const nativeFile = (stage: string) =>
        readFile(join(root, preset, frame + "-" + stage + ".rgba"));
      const nativeBorder = await nativeFile("border");
      expect(nativeBorder.equals(await nativeFile("overlay"))).toBe(true);
      const log = (await readFile(join(root, preset, "log"), "utf8")).split("\n");
      function fields(tag: string) {
        const entries = log.filter((line) => line.startsWith(tag + " " + frame + " "));
        expect(entries).toHaveLength(1);
        return entries[0]!.split(" ").slice(2).map(Number);
      }
      const [drawFramebuffer, ...nativeRgba] = fields("border");
      expect(result.rgba).toHaveLength(4);
      expect(nativeRgba).toHaveLength(4);
      const record = {
        preset,
        frame,
        native: {
          rgba: nativeRgba,
          preBlurFramebuffer: fields("preblur")[0],
          drawFramebuffer,
          ...summarize(await nativeFile("basic"), nativeBorder),
        },
        mleko: {
          rgba: result.rgba,
          ...summarize(Buffer.from(result.before, "base64"), Buffer.from(result.after, "base64")),
        },
      };
      await writeFile(info.outputPath("record.json"), JSON.stringify(record));
    });
  }
}
