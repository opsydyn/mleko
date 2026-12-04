// Copy to apps/playground/browser in a disposable checkout with browser.patch applied.
import { test, expect } from "@playwright/test";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { writeFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { PNG } from "pngjs";
import { observeGpu } from "./gpu-probe";
import { compare } from "./pixels";

const observations = JSON.parse(readFileSync(process.env.DRAW_OBSERVATIONS));
const manifest = JSON.parse(readFileSync(process.env.DRAW_MANIFEST));
const stages = [
  "previous",
  "motion",
  "warp",
  ...[0, 1, 2, 3].map((n) => "shape-" + n),
  ...[0, 1, 2, 3].map((n) => "wave-" + n),
  "wave",
  "border",
];
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
function rgb(image) {
  expect([image.width, image.height]).toEqual([640, 400]);
  const bytes = Buffer.alloc(768000);
  for (let i = 0, j = 0; i < image.data.length; i += 4, j += 3)
    bytes.set(image.data.subarray(i, i + 3), j);
  return bytes;
}
function ppm(dir, frame) {
  const bytes = readFileSync(join(dir, frame + ".ppm"));
  const header = Buffer.from("P6\n640 400\n255\n");
  expect(bytes.subarray(0, header.length)).toEqual(header);
  expect(bytes.length).toBe(header.length + 768000);
  return bytes.subarray(header.length);
}
function compareAttachment(actual, native) {
  expect(actual.byteLength).toBe(1024000);
  expect(native.byteLength).toBe(actual.byteLength);
  let sum = 0,
    out = 0,
    alpha = 0;
  for (let i = 0; i < actual.length; i += 4) {
    let peak = 0;
    for (let c = 0; c < 3; c++) {
      const error = Math.abs(actual[i + c] - native[i + c]);
      sum += error;
      peak = Math.max(peak, error);
    }
    if (peak > 16) out++;
    if (actual[i + 3] !== native[i + 3]) alpha++;
  }
  return { mae: sum / 768000, out, alpha };
}
async function load(browser, job, opts) {
  const page = await browser.newPage({
    viewport: { width: 960, height: 640 },
    deviceScaleFactor: 1,
  });
  await page.addInitScript(observeGpu);
  await page.goto(process.env.DRAW_ORIGIN + "/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page.evaluate((options) => {
    if (options.inject)
      options.inject.data = Uint8Array.from(atob(options.inject.data), (v) => v.charCodeAt(0));
    window.singleTrace = { ...options, draws: {} };
  }, opts);
  await page.getByLabel("MilkDrop preset").setInputFiles(job.file);
  await expect(page.getByRole("status")).toHaveText("Loaded " + basename(job.file));
  expect(await page.evaluate(() => window.widmoProbe.stats.fallback)).toBe(false);
  return page;
}
const step = (page, n) =>
  page.evaluate((frame) => {
    while (window.widmoGraph.stats().tick < frame) {
      if (window.singleTrace) window.singleTrace.draws = {};
      window.widmoGraph.step();
    }
  }, n);
const attachment = async (page, key) =>
  Buffer.from(await page.evaluate((k) => window.singleTrace.draws[k](), key), "base64");
const screen = async (page) => PNG.sync.read(await page.locator("canvas").screenshot());

for (const row of observations) {
  test(row.name + " draw census", async ({ browser }) => {
    test.setTimeout(180000);
    const job = manifest.find((j) => j.sha256 === row.sha256);
    expect(digest(readFileSync(job.file))).toBe(row.sha256);
    const dir = mkdtempSync(join(tmpdir(), "widmo-draw-"));
    const run = (frame, extra = {}) =>
      execFileSync(process.env.DRAW_REFERENCE, [job.file, dir], {
        env: {
          ...process.env,
          ORB_FRAME: String(frame),
          WIDMO_ORB_DRAWS: dir,
          WIDMO_TRACE: join(dir, "signals"),
          ...extra,
        },
        encoding: "utf8",
        maxBuffer: 16e6,
        stdio: ["ignore", "pipe", "pipe"],
      });
    try {
      const log = run(row.frame, { WIDMO_TRACE_DIGESTS: "1", WIDMO_ALL_FRAMES: "1" });
      const native = {};
      for (const line of log.split("\n"))
        if (line.startsWith("digest ")) {
          const [, frame, key, value] = line.split(" ");
          (native[frame] ??= {})[key] = value;
        }
      const page = await load(browser, job, { frame: row.frame });
      let observed;
      for (let frame = 1; frame <= row.frame && !observed; frame++) {
        await step(page, frame);
        const draws = await page.evaluate(async () =>
          Object.fromEntries(
            await Promise.all(
              Object.entries(window.singleTrace.draws).map(async ([k, fn]) => [k, await fn()]),
            ),
          ),
        );
        let previous;
        for (const key of stages) {
          if (frame === 1 && key === "motion") continue;
          expect(native[frame][key]).toBeTruthy();
          previous = draws[key] ?? previous;
          if (previous !== native[frame][key]) {
            observed = { frame, stage: key, native: native[frame][key], widmo: previous };
            break;
          }
        }
        if (!observed) {
          const a = digest(rgb(await screen(page))),
            b = digest(ppm(dir, frame));
          if (a !== b) observed = { frame, stage: "composite", native: b, widmo: a };
        }
      }
      expect(observed).toBeTruthy();
      await page.evaluate(() => {
        window.singleTrace = null;
      });
      await step(page, row.frame);
      const golden = new PNG({ width: 640, height: 400 }),
        pixels = ppm(dir, row.frame);
      for (let i = 0; i < 256000; i++) {
        golden.data.set(pixels.subarray(i * 3, i * 3 + 3), i * 4);
        golden.data[i * 4 + 3] = 255;
      }
      expect(compare(await screen(page), golden, "rgb")).toEqual(row.ordinary);
      await page.close();
      run(row.frame);
      expect(digest(ppm(dir, row.frame))).toBe(digest(rgb(golden)));
      const matched = await load(browser, job, {
        frame: row.frame,
        pixels: true,
        inject: {
          key: "previous",
          data: readFileSync(join(dir, "previous.rgba")).toString("base64"),
        },
      });
      await step(matched, row.frame);
      const labels = await matched.evaluate(() => Object.keys(window.singleTrace.draws));
      const metrics = {};
      let previous;
      for (const key of stages) {
        if (row.frame === 1 && key === "motion") continue;
        if (labels.includes(key)) previous = await attachment(matched, key);
        metrics[key] = compareAttachment(previous, readFileSync(join(dir, key + ".rgba")));
      }
      const matchedScreen = compare(await screen(matched), golden, "rgb");
      writeFileSync(
        join(process.env.REPORTS, row.sha256 + ".json"),
        JSON.stringify({
          ...row,
          first: observed,
          matchedHistory: { stages: metrics, screen: matchedScreen },
        }),
      );
      await matched.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
