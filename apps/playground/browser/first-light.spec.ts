import { test, expect, type Page } from "@playwright/test";
import { writeFile, mkdir, readFile } from "node:fs/promises";
import { PNG } from "pngjs";
import { observeGpu } from "./gpu-probe";
import { compare } from "./pixels";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const evidence = new URL("../test-results/first-light-evidence/", import.meta.url);
const allFrames = process.env.WIDMO_REFERENCE_DIR;
const referenceDir = allFrames
  ? pathToFileURL(resolve(allFrames) + "/")
  : new URL("../../../verification/reference/", import.meta.url);
declare global {
  interface Window {
    widmoGraph: {
      step(): void;
      stats(): {
        tick: number;
        running: boolean;
        width: number;
        height: number;
        pipelines: number;
        history: number;
        intervals: number[];
      };
    };
  }
}
async function open(page: Page, query: string) {
  await page.goto("/?probe&clock=manual&" + query);
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
}
async function advance(page: Page, frame: number) {
  await page.evaluate((n) => {
    const g = window.widmoGraph;
    const start = g.stats().tick;
    for (let i = start; i < n; i++) g.step();
  }, frame);
  await expect.poll(() => page.evaluate(() => window.widmoGraph.stats().tick)).toBe(frame);
  return page.locator("canvas").screenshot();
}
test("qualifies both signal paths and four discriminating controls", async ({ page }) => {
  test.setTimeout(120000);
  await mkdir(evidence, { recursive: true });
  const checkpoints = allFrames
    ? Array.from({ length: 120 }, (_, i) => i + 1)
    : [1, 30, 60, 90, 120];
  const baseline = new Map<number, Buffer>();
  const report: Record<string, ReturnType<typeof compare>> = {};
  for (const source of ["pcm", "recorded"]) {
    await open(page, "source=" + source);
    for (const tick of checkpoints) {
      const png = await advance(page, tick);
      await writeFile(new URL(source + "-" + tick + ".png", evidence), png);
      if (source === "pcm" && (tick === 30 || tick === 60)) baseline.set(tick, png);
      const reference = await readFile(new URL(tick + ".png", referenceDir));
      report[source + "-" + tick] = compare(PNG.sync.read(png), PNG.sync.read(reference));
    }
  }
  await writeFile(new URL("comparison.json", evidence), JSON.stringify(report, null, 2) + "\n");
  const controls: Record<string, ReturnType<typeof compare>> = {};
  for (const control of ["clear", "swap", "freeze", "tint"]) {
    await open(page, "control=" + control);
    for (const tick of control === "tint" ? [30, 60] : [60]) {
      const actual = await advance(page, tick);
      controls[control + "-" + tick] = compare(
        PNG.sync.read(actual),
        PNG.sync.read(baseline.get(tick)!),
      );
    }
  }
  await writeFile(new URL("controls.json", evidence), JSON.stringify(controls, null, 2) + "\n");
  for (const k of ["clear-60", "swap-60", "freeze-60", "tint-30"])
    expect(controls[k]!.changed, k).toBeGreaterThan(0.001);
  expect(controls["tint-60"]!.mae).toBe(0);
  for (const [id, r] of Object.entries(report)) {
    expect.soft(r.mae, id).toBeLessThanOrEqual(3);
    expect.soft(r.changed, id).toBeLessThanOrEqual(0.03);
    expect.soft(r.precision ?? 1, id).toBeGreaterThanOrEqual(0.9);
    expect.soft(r.recall ?? 1, id).toBeGreaterThanOrEqual(0.9);
  }
});
test("measures native 1080p cadence and session lifetime", async ({ page }, info) => {
  test.setTimeout(60000);
  await mkdir(evidence, { recursive: true });
  await page.addInitScript(observeGpu);
  await page.setViewportSize({ width: 1920, height: 1200 });
  await open(page, "");
  await page.addStyleTag({
    content:
      "main{padding:0;gap:0;grid-template-rows:50px 1080px 70px}canvas{position:static;width:1920px;height:1080px}",
  });
  await page.getByRole("button", { name: "Resume" }).click();
  await expect
    .poll(() => page.evaluate(() => window.widmoGraph.stats().tick), { timeout: 30000 })
    .toBeGreaterThanOrEqual(600);
  await page.getByRole("button", { name: "Pause" }).click();
  const s = await page.evaluate(() => window.widmoGraph.stats());
  expect([s.width, s.height, s.history, s.pipelines]).toEqual([1920, 1080, 2, 4]);
  await page.waitForTimeout(110);
  expect(await page.evaluate(() => window.widmoGraph.stats().tick)).toBe(s.tick);
  await page.addStyleTag({ content: "canvas{width:960px;height:540px}" });
  await page.getByRole("button", { name: "Step" }).click();
  const resized = await page.evaluate(() => window.widmoGraph.stats());
  expect([resized.width, resized.height, resized.tick]).toEqual([960, 540, s.tick + 1]);
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  expect(await page.evaluate(() => window.widmoGraph.stats().tick)).toBe(1);
  await page.getByRole("button", { name: "Resume" }).click();
  await expect.poll(() => page.evaluate(() => window.widmoGraph.stats().tick)).toBeGreaterThan(2);
  await page.getByRole("button", { name: "Close session" }).click();
  await expect(page.getByRole("status")).toHaveText("Session closed");
  const resources = await page.evaluate(() => window.widmoProbe.stats);
  const times = s.intervals.sort((a, b) => a - b),
    quant = (v: number) => times[Math.ceil(times.length * v) - 1];
  await writeFile(
    new URL("performance.json", evidence),
    JSON.stringify(
      {
        browser: page.context().browser()?.version(),
        width: s.width,
        height: s.height,
        samples: times.length,
        p50: quant(0.5),
        p95: quant(0.95),
        p99: quant(0.99),
        estimatedMissedRefreshes: times.reduce(
          (sum, t) => sum + Math.max(0, Math.round(t / (1000 / 60)) - 1),
          0,
        ),
        resources,
      },
      null,
      2,
    ) + "\n",
  );
  expect(resources).toMatchObject({
    fallback: false,
    buffers: 2,
    destroyedBuffers: 2,
    textures: 6,
    destroyedTextures: 6,
    pipelines: 4,
    destroyedDevices: 1,
    unconfigured: 1,
  });
  await info.attach("timing", { path: new URL("performance.json", evidence).pathname });
});
