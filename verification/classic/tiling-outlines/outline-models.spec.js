import { expect, test } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { PNG } from "pngjs";
import { observeGpu } from "./gpu-probe";
const original = process.env.MLEKO_STAGE_PRESET;
const fixture = new URL(
  "../../../verification/classic/tiling-six-pixels/coverage-fixture.milk",
  import.meta.url,
).pathname;
const coords = new Map([
  [2, [[308, 27]]],
  [52, [[556, 4]]],
  [
    57,
    [
      [564, 12],
      [565, 12],
      [566, 12],
    ],
  ],
  [
    58,
    [
      [584, 13],
      [585, 13],
    ],
  ],
]);
const native = PNG.sync.read(
  await readFile(
    new URL("../../../verification/classic/shader-polar/tiling-native-60.png", import.meta.url),
  ),
);
const finals = [
  [342, 176],
  [343, 177],
  [344, 180],
  [346, 183],
  [298, 203],
  [296, 204],
];
const pixel = (raw, x, y) => [...raw.subarray((y * 640 + x) * 4, (y * 640 + x) * 4 + 4)];
async function load(page, preset, v, frames) {
  await page.addInitScript(observeGpu);
  await page.addInitScript(
    ({ v, frames }) => Object.assign(window, { outlineVariant: v, outlineFrames: frames }),
    { v, frames },
  );
  await page.goto("/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page.getByLabel("MilkDrop preset").setInputFiles(preset);
  await expect(page.getByRole("status")).toHaveText("Loaded " + basename(preset));
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
}
async function step(page, n, capture = true) {
  await page.evaluate(
    ({ n, capture }) => {
      Object.assign(window, { peak: capture ? n : -1 });
      while (window.mlekoGraph.stats().tick < n) window.mlekoGraph.step();
    },
    { n, capture },
  );
}
for (const v of (
  process.env.MLEKO_CANDIDATES ??
  "original,round8,floor8,floor256,round256,floor256over256,half,snap8,floorSnap8,direct,roundColor,floorColor"
).split(",")) {
  for (const frames of (process.env.MLEKO_ACTIVE ?? "0")
    .split(";")
    .map((e) => (e === "0" ? [] : e.split(",").map(Number)))) {
    test(
      "outline " + v + (frames.length ? " only " + frames.join("-") : ""),
      async ({ page }, info) => {
        const readings = {};
        for (const [kind, p] of [
          ["white", fixture],
          ["original", original],
        ]) {
          await load(page, p, v, frames);
          readings[kind] = {};
          for (const [n, pts] of coords.entries()) {
            await step(page, n, kind === "original");
            const buf =
              kind === "original"
                ? Buffer.from(await page.evaluate(() => window.captures.overlay()), "base64")
                : PNG.sync.read(await page.locator("canvas").screenshot()).data;
            readings[kind][n] = pts.map(([x, y]) => pixel(buf, x, y).slice(0, 3));
          }
          if (kind === "original") {
            await step(page, 60);
            const raw = PNG.sync.read(
              await page.locator("canvas").screenshot({ path: info.outputPath("60.png") }),
            ).data;
            const exceeded = [];
            let over = 0,
              sum = 0,
              max = 0;
            for (let i = 0; i < 640 * 400; i++) {
              let m = 0;
              for (let j = 0; j < 3; j++) {
                const d = Math.abs(raw[i * 4 + j] - native.data[i * 4 + j]);
                m = Math.max(m, d);
                sum += d;
              }
              if (m > 16) {
                over++;
                const x = i % 640,
                  y = Math.floor(i / 640);
                exceeded.push({
                  x,
                  y,
                  reference: pixel(native.data, x, y).slice(0, 3),
                  mleko: pixel(raw, x, y).slice(0, 3),
                });
              }
              max = Math.max(max, m);
            }
            readings.exceeded = exceeded;
            readings.screen = {
              over,
              mae: sum / (640 * 400 * 3),
              max,
              pixels: finals.map(([x, y]) => pixel(raw, x, y).slice(0, 3)),
            };
          }
        }
        await writeFile(
          info.outputPath("metrics.json"),
          JSON.stringify({ v, frames, ...readings }, null, 2),
        );
      },
    );
  }
}
for (const v of (
  process.env.MLEKO_CANDIDATES ??
  "original,direct,round8,floor8,direct+round8,direct+floor8,direct+floor256,direct+snap8,direct+floorSnap8"
).split(",")) {
  test("phase " + v, async ({ page }, info) => {
    await load(
      page,
      new URL("../../../verification/classic/tiling-outlines/phase.milk", import.meta.url).pathname,
      v,
      [],
    );
    await step(page, 1, false);
    const png = await page.locator("canvas").screenshot({ path: info.outputPath("1.png") });
    const img = PNG.sync.read(png).data;
    const expected = PNG.sync.read(await readFile(process.env.MLEKO_PHASE_PNG)).data;
    const errs = {};
    for (const [k, x, y] of [
      ["h0", 20, 8],
      ["h1", 20, 9],
      ["v0", 24, 13],
      ["v1", 25, 13],
    ]) {
      let nonzero = 0,
        sum = 0,
        max = 0,
        channels = [0, 0, 0],
        bias = [0, 0, 0];
      const points = [];
      for (let i = 0; i < 256; i++) {
        const dx = x + (i % 16) * 40,
          dy = y + Math.floor(i / 16) * 24;
        const got = pixel(img, dx, dy).slice(0, 3);
        const reference = pixel(expected, dx, dy);
        const ds = got.map((x, c) => x - reference[c]);
        if (ds.some((z) => z !== 0)) nonzero++;
        ds.forEach((d, c) => {
          channels[c] += Number(d !== 0);
          bias[c] += d;
          sum += Math.abs(d);
          max = Math.max(max, Math.abs(d));
        });
        points.push(got);
      }
      errs[k] = { nonzero, sum, max, channels, bias, points };
    }
    await writeFile(info.outputPath("colors.json"), JSON.stringify({ v, errs }));
  });
}
