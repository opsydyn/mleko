import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { PNG } from "pngjs";
import { observeGpu } from "./gpu-probe";
import { compare } from "./pixels";

const jobs = JSON.parse(readFileSync(process.env.MLEKO_TRACE_JOBS, "utf8"));
const modes = process.env.MLEKO_CHECKPOINT_CONTROLS
  ? ["control", "previous", "warp", "precomp"]
  : ["onset"];
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

for (const job of jobs.filter((j) => j.observed.frame > 1))
  for (const mode of modes) {
    test(job.name + " " + mode, async ({ page }) => {
      const first = job.observed.firstHistoryDifference;
      const frame = mode === "onset" ? first.frame : job.observed.frame;
      const key = mode === "onset" ? first.key : mode;
      await page.addInitScript(observeGpu);
      await page.goto("/?probe&clock=manual");
      await expect(page.getByRole("status")).toHaveText("Ready");
      await page.addStyleTag({
        content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
      });
      let nativeHash;
      if (mode !== "control") {
        const name = mode === "precomp" ? "border" : mode;
        const pixels = gunzipSync(readFileSync(join(job.dir, name + ".gz")));
        nativeHash = digest(pixels);
        if (mode === "onset") expect(nativeHash).toBe(first.native);
        await page.evaluate(
          ({ frame, key, bytes }) => {
            window.singleTrace = {
              frame,
              pixels: true,
              draws: {},
              inject: { key, data: Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0)) },
            };
          },
          { frame, key, bytes: pixels.toString("base64") },
        );
      }
      await page.getByLabel("MilkDrop preset").setInputFiles(job.file);
      await expect(page.getByRole("status")).toHaveText("Loaded " + job.name + ".milk");
      expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
      await page.evaluate((n) => {
        while (window.mlekoGraph.stats().tick < n) window.mlekoGraph.step();
      }, frame);
      if (mode !== "control") {
        expect(await page.evaluate(() => window.singleTrace.applied)).toBe(true);
        const bytes = await page.evaluate((key) => window.singleTrace.draws[key](), key);
        expect(digest(Buffer.from(bytes, "base64"))).toBe(nativeHash);
      }
      await page.evaluate((n) => {
        while (window.mlekoGraph.stats().tick < n) window.mlekoGraph.step();
      }, job.observed.frame);
      const image = PNG.sync.read(await page.locator("canvas").screenshot());
      const reference = PNG.sync.read(
        readFileSync(join(job.reference, job.observed.frame + ".png")),
      );
      writeFileSync(
        join(job.dir, mode + ".json"),
        JSON.stringify(compare(image, reference, "rgb")),
      );
    });
  }
