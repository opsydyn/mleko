import { expect, test } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { observeGpu } from "./gpu-probe";
const root = process.env.WARP_STUDY,
  dir = join(root, process.env.WARP_MATCHED);
mkdirSync(dir, { recursive: true });
for (const job of JSON.parse(readFileSync(join(root, "jobs.json")))) {
  test(job.name, async ({ page }) => {
    const input = join(root, "native", job.sha256),
      read = (n) => readFileSync(join(input, n + ".rgba"));
    await page.addInitScript(observeGpu);
    await page.goto("/?probe&clock=manual");
    await expect(page.getByRole("status")).toHaveText("Ready");
    await page.addStyleTag({
      content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
    });
    const postMotion = process.env.WARP_POST_MOTION === "1";
    const key = postMotion ? "sampleInput" : "previous";
    const texture = read(postMotion ? "input" : "previous");
    await page.evaluate(
      ({ frame, data, key, coordinates }) => {
        window.singleTrace = {
          frame,
          uv: coordinates
            ? new Float32Array(Uint8Array.from(atob(coordinates), (c) => c.charCodeAt(0)).buffer)
            : undefined,
          pixels: true,
          inject: { key, data: Uint8Array.from(atob(data), (c) => c.charCodeAt(0)) },
          draws: {},
        };
      },
      {
        frame: job.frame,
        key,
        data: texture.toString("base64"),
        coordinates:
          process.env.WARP_UV === "1"
            ? readFileSync(join(input, "uv.f32")).toString("base64")
            : undefined,
      },
    );
    expect(createHash("sha256").update(readFileSync(job.file)).digest("hex")).toBe(job.sha256);
    await page.getByLabel("MilkDrop preset").setInputFiles(job.file);
    await expect(page.getByRole("status")).toHaveText("Loaded " + job.name + ".milk");
    expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
    await page.evaluate((n) => {
      while (window.mlekoGraph.stats().tick < n) window.mlekoGraph.step();
    }, job.frame);
    const fetch = async (k) =>
      Buffer.from(await page.evaluate((k) => window.singleTrace.draws[k](), k), "base64");
    expect((await fetch(key)).equals(texture)).toBe(true);
    const a = await fetch("warp"),
      b = read("warp");
    let sum = 0,
      out = 0,
      alpha = 0;
    for (let i = 0; i < a.length; i += 4) {
      let peak = 0;
      for (let c = 0; c < 3; c++) {
        const v = Math.abs(a[i + c] - b[i + c]);
        sum += v;
        peak = Math.max(peak, v);
      }
      if (peak > 16) out++;
      if (a[i + 3] !== b[i + 3]) alpha++;
    }
    const stats = { mae: sum / 768000, out, alpha };
    if (process.env.WARP_MATCHED === "matched-before") expect(stats).toEqual(job.baseline);
    writeFileSync(join(dir, job.sha256 + ".json"), JSON.stringify(stats));
  });
}
