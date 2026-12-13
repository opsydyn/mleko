// node verification/rack-view/three-presets.mjs BUILD OUTPUT [seconds-three] [seconds-two]
//
// The Rack view's three-preset gate. On the rack test scene, three Milks run DJ mode's
// demanding blur preset at 1920 × 1080, mixed on Main and shown on both monitors, then C
// sleeps and two run. It records each frame interval and the render passes per frame.
import { chromium } from "@playwright/test";
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import { extname, resolve, sep } from "node:path";

const [build, output, threeArg = "120", twoArg = "60"] = process.argv.slice(2);
const phases = [
  { name: "three", seconds: Number(threeArg), cables: [] },
  // Monitor 2 shows A instead of C, so nothing reaches C and it sleeps.
  { name: "two", seconds: Number(twoArg), cables: [{ from: "milk-a-out", to: "monitor-2-in" }] },
];
if (!build || !output || phases.some((p) => !Number.isInteger(p.seconds) || p.seconds < 10))
  throw Error("Expected build, output path, and optional whole seconds >= 10 for each phase");
const root = resolve(build);
const sha = (data) => createHash("sha256").update(data).digest("hex");
const preset = readFileSync(new URL("../audio-sync/long-preset.milk", import.meta.url), "utf8");

const server = createServer((req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  const target = resolve(root, "." + (path === "/" ? "/index.html" : path));
  if (!target.startsWith(root + sep) || !existsSync(target)) return res.writeHead(404).end();
  const mime = { ".js": "application/javascript", ".css": "text/css", ".html": "text/html" };
  res.setHeader("Content-Type", mime[extname(target)] || "application/octet-stream");
  createReadStream(target).pipe(res);
});

// Counts render passes, so a sleeping Milk's share can be seen to go.
function countPasses() {
  window.rackPasses = 0;
  const begin = GPUCommandEncoder.prototype.beginRenderPass;
  GPUCommandEncoder.prototype.beginRenderPass = function (...args) {
    window.rackPasses++;
    return Reflect.apply(begin, this, args);
  };
}

const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
function summary(intervals) {
  const sorted = [...intervals].sort((a, b) => a - b);
  const round = (v) => Math.round(v * 10) / 10;
  return {
    frames: intervals.length + 1,
    medianMs: round(quantile(sorted, 0.5)),
    p95Ms: round(quantile(sorted, 0.95)),
    p99Ms: round(quantile(sorted, 0.99)),
    longestMs: round(sorted.at(-1)),
    over25Ms: intervals.filter((v) => v >= 25).length,
  };
}

let browser;
try {
  const listening = once(server, "listening");
  server.listen(0, "127.0.0.1");
  await listening;
  browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--enable-gpu", "--mute-audio"],
    timeout: 45000,
  });
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  await page.addInitScript(countPasses);
  await page.goto(`http://127.0.0.1:${server.address().port}/?scene=rack`);
  await page.getByRole("status").filter({ hasText: "Ready" }).waitFor();
  // Main at 1080p, as DJ mode's Program was measured; the monitors a third of that.
  await page.addStyleTag({
    content:
      'canvas[aria-label="Main"]{width:1920px!important;height:1080px!important}' +
      'canvas[aria-label^="Monitor"]{width:640px!important;height:360px!important}',
  });
  await page.evaluate(
    (text) => Promise.all(["A", "B", "C"].map((milk) => window.mlekoRack.load(milk, text))),
    preset,
  );
  // Both sides of the Mix drawn on Main, every frame.
  await page.evaluate(() => window.mlekoRack.mix(0.5));
  const report = {
    started: new Date().toISOString(),
    chrome: browser.version(),
    presetSha256: sha(preset),
    main: [1920, 1080],
    monitors: [640, 360],
    bundles: Object.fromEntries(
      readdirSync(resolve(root, "assets"))
        .filter((x) => x.endsWith(".js"))
        .map((x) => [x, sha(readFileSync(resolve(root, "assets", x)))]),
    ),
    phases: {},
  };
  for (const phase of phases) {
    await page.evaluate((cables) => window.mlekoRack.patch(cables), phase.cables);
    // Let the dissolve and any resize settle before counting.
    await page.waitForTimeout(2000);
    const before = await page.evaluate(() => ({
      stats: window.mlekoRack.stats(),
      passes: window.rackPasses,
    }));
    const intervals = [];
    let seen = before.stats.samples;
    // The program keeps a minute of intervals: collect them every 20 seconds.
    for (let left = phase.seconds; left > 0; left -= 20) {
      await page.waitForTimeout(Math.min(20, left) * 1000);
      const { samples, intervals: last } = await page.evaluate(() => window.mlekoRack.stats());
      intervals.push(...last.slice(last.length - (samples - seen)));
      seen = samples;
    }
    const after = await page.evaluate(() => ({
      stats: window.mlekoRack.stats(),
      passes: window.rackPasses,
    }));
    const frames = after.stats.frames - before.stats.frames;
    const steps = Object.fromEntries(
      ["A", "B", "C"].map((m) => [m, after.stats.steps[m] - before.stats.steps[m]]),
    );
    report.phases[phase.name] = {
      seconds: phase.seconds,
      awake: after.stats.awake,
      size: [after.stats.width, after.stats.height],
      ...summary(intervals),
      passesPerFrame: Math.round(((after.passes - before.passes) / frames) * 100) / 100,
      steps,
      intervalTenthsMs: intervals.map((v) => Math.round(v * 10)),
    };
    writeFileSync(output, JSON.stringify(report) + "\n");
    const shown = { ...report.phases[phase.name], intervalTenthsMs: undefined };
    console.log(phase.name, JSON.stringify(shown));
  }
  report.pageErrors = pageErrors;
  writeFileSync(output, JSON.stringify(report) + "\n");
  console.log("page errors", pageErrors);
} finally {
  await browser?.close();
  if (server.listening) server.close();
}
