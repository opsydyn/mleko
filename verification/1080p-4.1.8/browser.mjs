// Run with Node 24 against the production preview. No video recording or concurrent GPU work.
import { chromium } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { observeGpu } from "../../apps/playground/browser/gpu-probe.ts";
import { compare } from "../../apps/playground/browser/pixels.ts";

const [url, pack, folder] = process.argv.slice(2);
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const load = (path) => JSON.parse(readFileSync(path, "utf8"));
const native = load(join(folder, "native.json"));
const bundle = load(join(folder, "../long.json")).bundles;
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-gpu", "--mute-audio"],
});
const report = {
  chrome: browser.version(),
  profile: "authentic",
  width: 1920,
  height: 1080,
  presets: [],
};

async function open(row) {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1200 },
    deviceScaleFactor: 1,
  });
  page.on("pageerror", (e) => {
    throw e;
  });
  await page.addInitScript(observeGpu);
  await page.addInitScript(() => {
    const configure = GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure = function (d) {
      window.queue = d.device.queue;
      return configure.call(this, d);
    };
  });
  await page.goto(url + "/?probe&clock=manual&profile=authentic");
  await page.getByRole("status").filter({ hasText: "Ready" }).waitFor();
  const script = await page.locator('script[type="module"][src]').first().getAttribute("src");
  const name = script.split("/").pop();
  if (sha(await (await page.request.get(new URL(script, url).href)).body()) !== bundle[name])
    throw Error("Unexpected preview bundle");
  report.bundle = bundle[name];
  await page.addStyleTag({
    content:
      "canvas{position:fixed!important;left:0;top:0;width:1920px!important;height:1080px!important;pointer-events:none;z-index:9999}",
  });
  const file = join(pack, row.name);
  if (sha(readFileSync(file)) !== row.sha256) throw Error("Preset changed");
  await page.getByLabel("MilkDrop preset").setInputFiles(file);
  await page
    .getByRole("status")
    .filter({ hasText: "Loaded " + row.name.split("/").pop() })
    .waitFor();
  return page;
}

async function close(page) {
  await page.getByRole("button", { name: "Close session", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Session closed" }).waitFor();
  const result = await page.evaluate(() => window.mlekoProbe.stats);
  await page.close();
  return result;
}

async function measure(row, i) {
  const page = await open(row);
  const out = { name: row.name, sha256: row.sha256, frames: [] };
  for (const n of native.checkpoints) {
    const stats = await page.evaluate(async (n) => {
      const graph = window.mlekoGraph;
      for (let tick = graph.stats().tick; tick < n; tick++) {
        graph.step();
        if ((tick + 1) % 16 === 0) await window.queue.onSubmittedWorkDone();
      }
      await window.queue.onSubmittedWorkDone();
      const { tick, width, height, pipelines, history, running } = graph.stats();
      return { tick, width, height, pipelines, history, running, ...window.mlekoProbe.stats };
    }, n);
    if (
      stats.tick !== n ||
      stats.width !== 1920 ||
      stats.height !== 1080 ||
      stats.running ||
      stats.fallback
    )
      throw Error(JSON.stringify(stats));
    const png = await page.locator("canvas").screenshot();
    const image = PNG.sync.read(png);
    if (image.width !== 1920 || image.height !== 1080) throw Error("Screenshot size");
    const ppm = readFileSync(join(folder, String(i), n + ".ppm"));
    const header = Buffer.from("P6\n1920 1080\n255\n");
    if (
      !ppm.subarray(0, header.length).equals(header) ||
      ppm.length !== header.length + 1920 * 1080 * 3
    )
      throw Error("Invalid native frame");
    const reference = new PNG({ width: 1920, height: 1080 });
    for (let j = 0, k = header.length; j < reference.data.length; j += 4) {
      reference.data[j] = ppm[k++];
      reference.data[j + 1] = ppm[k++];
      reference.data[j + 2] = ppm[k++];
      reference.data[j + 3] = 255;
    }
    const m = compare(image, reference, "rgb");
    const pass =
      m.mae <= 3 &&
      m.changed <= 0.03 &&
      [m.precision, m.recall].every((v) => v === null || v >= 0.9);
    out.frames.push({ n, pass, ...m, stats, nativePpm: sha(ppm), browserPng: sha(png) });
    writeFileSync(join(folder, String(i), n + ".png"), png);
    console.log(i, n, pass, m.mae.toFixed(5), m.changed.toFixed(5));
  }
  out.closed = await close(page);
  report.presets.push(out);
  writeFileSync(join(folder, "feedback.json"), JSON.stringify(report, null, 2) + "\n");
}

async function live(row) {
  const page = await open(row);
  await page.evaluate(() => {
    const queue = window.queue;
    const submit = queue.submit;
    const log = (window.measurement = { frames: [], resources: [], sizes: {} });
    queue.submit = function (commands) {
      const result = submit.call(this, commands);
      const i = log.frames.push(document.timeline.currentTime);
      if (i % 600 === 1) log.resources.push({ frame: i, ...window.mlekoProbe.stats });
      const canvas = document.querySelector("canvas");
      const key = canvas.width + "x" + canvas.height;
      log.sizes[key] = (log.sizes[key] || 0) + 1;
      return result;
    };
  });
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  await page.waitForFunction(() => window.measurement.frames.length > 0);
  await page.waitForTimeout(60000);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  const data = await page.evaluate(async () => {
    await window.queue.onSubmittedWorkDone();
    const { frames, resources, sizes } = window.measurement;
    const { tick, pipelines, history } = window.mlekoGraph.stats();
    return {
      resources,
      sizes,
      tick,
      pipelines,
      history,
      state: document.visibilityState,
      intervals: frames.slice(1).map((v, i) => Math.round((v - frames[i]) * 10) / 10),
      beforeClose: window.mlekoProbe.stats,
    };
  });
  if (
    data.state !== "visible" ||
    data.beforeClose.fallback ||
    !data.sizes["1920x1080"] ||
    Object.keys(data.sizes).length !== 1 ||
    data.intervals.reduce((a, b) => a + b, 0) < 59000
  )
    throw Error("Invalid real-time run " + JSON.stringify(data.sizes));
  data.afterClose = await close(page);
  console.log(row.name, data.sizes, Math.max(...data.intervals));
  return { name: row.name, sha256: row.sha256, ...data };
}

try {
  if (native.presets.length !== 4) throw Error("Incomplete native run");
  if (process.argv[5] === "live") {
    for (const row of native.presets) {
      report.presets.push(await live(row));
      writeFileSync(join(folder, "live.json"), JSON.stringify(report) + "\n");
    }
  } else {
    for (const [i, row] of native.presets.entries()) await measure(row, i);
  }
} finally {
  await browser.close();
}
