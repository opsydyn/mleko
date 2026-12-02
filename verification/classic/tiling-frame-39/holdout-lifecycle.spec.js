import { expect, test } from "@playwright/test";
import { PNG } from "pngjs";
import { writeFileSync } from "node:fs";
import { observeGpu } from "./gpu-probe";
test("holds and releases inverted warp attachment across mismatched aspect and preset changes", async ({
  page,
}) => {
  test.setTimeout(120000);
  const dir = process.env.WIDMO_HOLDOUT_DIR;
  const data = {};
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  const stats = async () =>
    page.evaluate(() => {
      const s = window.widmoProbe.stats;
      const g = window.widmoGraph.stats();
      return {
        textures: s.textures,
        freed: s.destroyedTextures,
        buffers: s.buffers,
        destroyedBuffers: s.destroyedBuffers,
        pipelines: s.pipelines,
        tick: g.tick,
        width: g.width,
        height: g.height,
        fallback: s.fallback,
        adapter: s.adapter,
        unconfigured: s.unconfigured,
        destroyedDevices: s.destroyedDevices,
      };
    });
  const step = async (n) =>
    page.evaluate((n) => {
      for (let i = 0; i < n; ++i) window.widmoGraph.step();
    }, n);
  const dims = async (w, h) =>
    page.locator("canvas").evaluate(
      (e, xy) => {
        e.style.setProperty("pointer-events", "none");
        e.style.setProperty("position", "fixed");
        e.style.setProperty("left", "0");
        e.style.setProperty("top", "0");
        e.style.setProperty("width", xy[0] + "px", "important");
        e.style.setProperty("height", xy[1] + "px", "important");
      },
      [w, h],
    );
  const scan = async (w, h) => {
    const img = PNG.sync.read(await page.locator("canvas").screenshot());
    expect([img.width, img.height]).toEqual([w, h]);
    const p = (x, y) => Array.from(img.data.subarray(4 * (y * w + x), 4 * (y * w + x) + 3));
    const corners = [
      p(Math.floor(w * 0.25), Math.floor(h * 0.25)),
      p(Math.floor(w * 0.75), Math.floor(h * 0.75)),
    ];
    expect(corners[0][0]).toBeGreaterThan(60);
    expect(corners[0][0]).toBeLessThan(68);
    expect(corners[0][1]).toBeGreaterThan(60);
    expect(corners[0][1]).toBeLessThan(68);
    expect(corners[1][0]).toBeGreaterThan(188);
    expect(corners[1][0]).toBeLessThan(196);
    expect(corners[1][1]).toBeGreaterThan(188);
    expect(corners[1][1]).toBeLessThan(196);
    return corners;
  };
  await dims(641, 397);
  await page.getByLabel("MilkDrop preset").setInputFiles(dir + "/orientation.milk");
  await expect(status).toHaveText("Loaded orientation.milk");
  await step(1);
  data.start = await stats();
  data.landscapeRGB = await scan(641, 397);
  await step(120);
  data.steady = await stats();
  expect([data.steady.textures, data.steady.freed, data.steady.pipelines]).toEqual([
    data.start.textures,
    data.start.freed,
    data.start.pipelines,
  ]);
  await dims(0, 0);
  await step(3);
  data.zero = await stats();
  expect(data.zero.tick).toBe(data.steady.tick);
  await dims(401, 639);
  await step(1);
  data.resize = await stats();
  data.portraitRGB = await scan(401, 639);
  expect(data.resize.textures - data.resize.freed).toBe(data.start.textures - data.start.freed);
  await page.getByRole("button", { name: "Reset", exact: true }).dispatchEvent("click");
  data.reset = await stats();
  expect(data.reset.tick).toBe(1);
  await page.getByLabel("MilkDrop preset").setInputFiles(dir + "/bad-shader.milk");
  await expect(status).toContainText("bad-shader.milk ·");
  await step(2);
  data.rejected = await stats();
  expect(data.rejected.tick).toBe(data.reset.tick + 2);
  await page.getByLabel("MilkDrop preset").setInputFiles(dir + "/per-pixel.milk");
  await expect(status).toHaveText("Loaded per-pixel.milk");
  await step(121);
  data.newPreset = await stats();
  expect(data.newPreset.textures - data.newPreset.freed).toBe(
    data.start.textures - data.start.freed,
  );
  await page.getByRole("button", { name: "Close session" }).dispatchEvent("click");
  await expect(status).toHaveText("Session closed");
  data.close = await page.evaluate(() => window.widmoProbe.stats);
  data.pageErrors = errors;
  writeFileSync(dir + "/lifecycle.json", JSON.stringify(data, null, 2));
  expect(data.close.textures).toBe(data.close.destroyedTextures);
  expect(data.close.buffers).toBe(data.close.destroyedBuffers);
  expect(data.close.fallback).toBe(false);
  expect(data.close.adapter).toBeTruthy();
  expect(data.close.destroyedDevices).toBe(1);
  expect(errors).toEqual([]);
});
