import { expect, test } from "@playwright/test";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { PNG } from "pngjs";
import { observeGpu } from "./gpu-probe";
const root = process.env.MLEKO_TRACE_WORK,
  native = process.env.MLEKO_NATIVE_DIR;
const preset = process.env.MLEKO_STAGE_PRESET;
const target = Number(process.env.MLEKO_FRAME || 39),
  width = 640,
  height = 400;
const names = ["warp", "fill", "shapes", "basic", "overlay", "blur1"];
async function load(page, first, control = {}) {
  await page.addInitScript(
    (control) => Object.assign(window, { fragmentProbe: control.fg, warpOracle: control.vertices }),
    control,
  );
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  if (first) await set(page, first.n, first.names, first.replacements);
  await page.getByLabel("MilkDrop preset").setInputFiles(preset);
  await expect(page.getByRole("status")).toHaveText("Loaded " + basename(preset));
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
}
async function step(page, n) {
  await page.evaluate((n) => {
    while (window.mlekoGraph.stats().tick < n) window.mlekoGraph.step();
  }, n);
  expect(await page.evaluate(() => window.mlekoGraph.stats().tick)).toBe(n);
}
async function set(page, n, names, repls = {}) {
  await page.evaluate(
    ({ n, names, repls }) =>
      Object.assign(window, {
        peak: n,
        stageNames: names,
        replace: Object.fromEntries(
          Object.entries(repls).map(([k, v]) => [
            k,
            Uint8Array.from(atob(v), (c) => c.charCodeAt(0)),
          ]),
        ),
      }),
    { n, names, repls },
  );
}
async function read(page, n) {
  return Buffer.from(await page.evaluate((k) => window.captures[k](), n), "base64");
}
function metrics(native, im) {
  const header = Buffer.from("P6\n640 400\n255\n");
  expect(native.subarray(0, header.length).equals(header)).toBe(true);
  const reference = native.subarray(header.length);
  expect(reference.length).toBe(width * height * 3);
  let total = 0,
    max = 0,
    diff = 0;
  const failed = [];
  for (let i = 0; i < width * height; i++) {
    let delta = 0;
    for (let j = 0; j < 3; j++) {
      const v = Math.abs(im[i * 4 + j] - reference[i * 3 + j]);
      delta = Math.max(v, delta);
      total += v;
    }
    max = Math.max(max, delta);
    diff += Number(delta > 0);
    if (delta > 16)
      failed.push([
        i % width,
        Math.floor(i / width),
        ...reference.subarray(3 * i, 3 * i + 3),
        ...im.subarray(4 * i, 4 * i + 3),
      ]);
  }
  return { over16: failed.length, different: diff, mae: total / (width * height * 3), max, failed };
}
const stageOutput = join(root, "browser-history");
for (const [label, frames] of [
  ["focus", [target]],
  ["sequence", Array.from({ length: target - 1 }, (_, i) => i + 1)],
]) {
  test("natural " + label, async ({ page }) => {
    test.setTimeout(240000);
    await mkdir(stageOutput, { recursive: true });
    await load(page, {
      n: frames[0],
      names: frames[0] === target ? [...names, "feedback", "prior1"] : names,
    });
    for (const f of frames) {
      const selected = f === target ? [...names, "feedback", "prior1"] : names;
      await set(page, f, selected);
      await step(page, f);
      for (const key of selected)
        await writeFile(join(stageOutput, f + "-" + key + ".rgba"), await read(page, key));
      if (f === target)
        await page.locator("canvas").screenshot({ path: join(stageOutput, f + ".png") });
    }
  });
}
const cases = process.env.MLEKO_CASE_FILE
  ? JSON.parse(await readFile(process.env.MLEKO_CASE_FILE, "utf8"))
  : [];
for (const row of cases) {
  test("isolate " + row.id, async ({ page }, info) => {
    const dest = join(root, process.env.MLEKO_BATCH || "interventions");
    await mkdir(dest, { recursive: true });
    const keys = Object.keys(row.input || {}),
      replacements = {};
    for (const key of keys) {
      const refFile = join(native, row.frame + "-" + row.input[key] + ".rgba");
      let data = await readFile(refFile);
      if (row.points) {
        const original = await readFile(join(stageOutput, row.frame + "-" + key + ".rgba"));
        for (const [x, y, ...channels] of row.points) {
          const offset = (y * width + x) * 4;
          for (const c of channels.length ? channels : [0, 1, 2, 3])
            original[offset + c] = data[offset + c];
        }
        data = original;
      }
      replacements[key] = data.toString("base64");
    }
    const extra = row.outputs || [];
    await load(page, { n: row.frame, names: [...new Set([...keys, ...extra])], replacements }, row);
    await step(page, row.frame);
    for (const key of [...new Set([...keys, ...extra])]) {
      const data = await read(page, key);
      if (keys.includes(key))
        expect(data.equals(Buffer.from(replacements[key], "base64")), key).toBe(true);
      if (extra.includes(key)) await writeFile(join(dest, row.id + "-" + key + ".rgba"), data);
    }
    if (row.debug) return;
    await step(page, target);
    const im = PNG.sync.read(await page.locator("canvas").screenshot()).data;
    const score = metrics(await readFile(join(native, target + ".ppm")), im);
    await writeFile(join(dest, row.id + ".json"), JSON.stringify({ case: row, score }));
  });
}
