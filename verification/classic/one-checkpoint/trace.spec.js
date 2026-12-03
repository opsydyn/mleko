import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { observeGpu } from "./gpu-probe";
import { compare } from "./pixels";
import { gunzipSync } from "node:zlib";
import { PNG } from "pngjs";

const jobs = JSON.parse(readFileSync(process.env.WIDMO_TRACE_JOBS, "utf8"));
const keys = [
  "previous",
  "motion",
  "warp",
  ...[0, 1, 2, 3].map((i) => "shape-" + i),
  ...[0, 1, 2, 3].map((i) => "wave-" + i),
  "wave",
  "border",
];

async function load(page, job, frame, pixels) {
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page.evaluate(
    (opts) => {
      window.singleTrace = { ...opts, draws: {} };
    },
    { frame, pixels },
  );
  await page.getByLabel("MilkDrop preset").setInputFiles(job.file);
  await expect(page.getByRole("status")).toHaveText("Loaded " + job.name + ".milk");
  expect(await page.evaluate(() => window.widmoProbe.stats.fallback)).toBe(false);
}

for (const job of jobs) {
  test(job.name + " first history difference", async ({ page }) => {
    const first = job.observed.firstHistoryDifference;
    await load(page, job, first.frame, false);
    const digests = JSON.parse(readFileSync(join(job.dir, "digests.json"), "utf8"));
    for (let frame = 1; frame <= first.frame; frame++) {
      if (frame > 1)
        await page.evaluate(() => {
          window.singleTrace.draws = {};
          window.widmoGraph.step();
        });
      const values = await page.evaluate(async () =>
        Object.fromEntries(
          await Promise.all(
            Object.entries(window.singleTrace.draws).map(async ([key, read]) => [
              key,
              await read(),
            ]),
          ),
        ),
      );
      let last;
      for (const key of keys) {
        if (!digests[frame][key]) continue;
        last = values[key] ?? last;
        if (last !== digests[frame][key]) {
          expect({ frame, key, native: digests[frame][key], widmo: last }).toEqual(first);
          return;
        }
      }
    }
    throw Error("No difference in measured history");
  });
  test(job.name + " checkpoint stages", async ({ page }) => {
    const frame = job.observed.frame;
    await load(page, job, frame, true);
    await page.evaluate((n) => {
      while (window.widmoGraph.stats().tick < n) window.widmoGraph.step();
    }, frame);
    const labels = await page.evaluate(() => Object.keys(window.singleTrace.draws));
    let previous;
    for (const key of keys) {
      const measured = job.observed.stages[key];
      if (!measured) continue;
      if (labels.includes(key)) {
        const raw = await page.evaluate((key) => window.singleTrace.draws[key](), key);
        previous = Buffer.from(raw, "base64");
      }
      const native = gunzipSync(readFileSync(join(job.dir, key + ".gz")));
      expect(previous.length).toEqual(native.length);
      let sum = 0,
        over16 = 0,
        alpha = 0,
        diff = 0,
        max = 0;
      for (let i = 0; i < native.length; i += 4) {
        let peak = 0;
        for (let c = 0; c < 3; c++) {
          const d = Math.abs(native[i + c] - previous[i + c]);
          sum += d;
          peak = Math.max(peak, d);
        }
        if (peak > 16) over16++;
        if (peak) diff++;
        max = Math.max(max, peak);
        if (native[i + 3] !== previous[i + 3]) alpha++;
      }
      expect({ mae: sum / ((native.length / 4) * 3), over16, diff, max, alpha }).toMatchObject(
        Object.fromEntries(["mae", "over16", "diff", "max", "alpha"].map((k) => [k, measured[k]])),
      );
    }
    const image = PNG.sync.read(await page.locator("canvas").screenshot());
    const golden = PNG.sync.read(readFileSync(join(job.reference, frame + ".png")));
    expect(compare(image, golden, "rgb")).toEqual(job.observed.display);
  });
}
