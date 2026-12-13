import { expect, test } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { observeGpu } from "../../../apps/playground/browser/gpu-probe";

for (const frame of [4, 5, 6, 7, 8])
  for (const mode of ["ordinary", "width-offset", "native"]) {
    test(frame + " " + mode, async ({ page }, info) => {
      const dir = process.env.MLEKO_NATIVE_DIR!,
        preset = process.env.MLEKO_STAGE_PRESET!;
      const file = (suffix: string) => readFile(join(dir, frame + "-" + suffix));
      const native = Buffer.concat(
        await Promise.all([0, 1, 2, 3].map((i) => file("copy-" + i + ".f32"))),
      );
      expect(native.length).toBe(4 * 31 * 8 * 4);
      const vertices = Array.from({ length: native.length / 4 }, (_, i) =>
        native.readFloatLE(i * 4),
      );
      const warp = await file("warp.rgba");
      await page.addInitScript(observeGpu);
      await page.goto("/?probe&clock=manual");
      await expect(page.getByRole("status")).toHaveText("Ready");
      await page.addStyleTag({
        content: "canvas{position:fixed;top:0;left:0;width:640px;height:400px}",
      });
      await page.getByLabel("MilkDrop preset").setInputFiles(preset);
      await expect(page.getByRole("status")).toHaveText("Loaded " + basename(preset));
      expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
      const read = await page.evaluate(
        async ({ frame, mode, vertices, warp }) => {
          Object.assign(window, {
            peak: frame,
            waveMode: mode,
            vertices: new Float32Array(vertices),
            replace: { warp: Uint8Array.from(atob(warp), (c) => c.charCodeAt(0)) },
          });
          while (window.mlekoGraph.stats().tick < frame) window.mlekoGraph.step();
          const { captures } = window as unknown as {
            captures: Record<string, () => Promise<string>>;
          };
          return Promise.all(["warp", "vertices", "custom"].map((k) => captures[k]!()));
        },
        {
          frame,
          mode: ["ordinary", "width-offset", "native"].indexOf(mode),
          vertices,
          warp: warp.toString("base64"),
        },
      );
      expect(Buffer.from(read[0]!, "base64").equals(warp)).toBe(true);
      const table = Buffer.from(read[1]!, "base64");
      expect(table.length).toBe(64 * 4 * 4 * 4);
      const copies = Array.from({ length: 4 }, (_, copy) => {
        let dx = 0,
          dy = 0,
          color = 0,
          zw = 0;
        for (let i = 0; i < 31; i++)
          for (let k = 0; k < 8; k++) {
            const value = table.readFloatLE(4 * (copy * 256 + i * 8 + k));
            const d = Math.abs(value - vertices[(copy * 31 + i) * 8 + k]!);
            if (k === 0) dx = Math.max(dx, d * 320);
            else if (k === 1) dy = Math.max(dy, d * 200);
            else if (k <= 3) zw = Math.max(zw, d);
            else color = Math.max(color, d);
          }
        return { dx, dy, zw, color };
      });
      if (mode === "native")
        for (const c of copies) expect(c).toEqual({ dx: 0, dy: 0, zw: 0, color: 0 });
      const before = await file("custom.rgba"),
        after = Buffer.from(read[2]!, "base64");
      expect(after.length).toBe(640 * 400 * 4);
      expect(before.length).toBe(after.length);
      let changed = 0,
        over16 = 0,
        max = 0,
        sum = 0;
      for (let i = 0; i < after.length; i += 4) {
        let peak = 0;
        for (let c = 0; c < 3; c++) {
          const d = Math.abs(after[i + c]! - before[i + c]!);
          peak = Math.max(peak, d);
          sum += d;
        }
        if (peak) changed++;
        if (peak > 16) over16++;
        max = Math.max(max, peak);
      }
      await writeFile(
        info.outputPath("metrics.json"),
        JSON.stringify({ frame, mode, copies, changed, over16, max, mae: sum / (640 * 400 * 3) }),
      );
    });
  }
