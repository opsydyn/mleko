// node verification/rack-view/audio-sync.mjs BUILD OUTPUT
//
// Audio onset to picture in the Rack view, by the method of ../audio-sync/browser.mjs. A
// generated MP3 of 39 short pulses plays on deck A in the running session, shown in the
// Rack at 1080p. A tap on the master hears each pulse; each GPU submission records when
// the waveform its Milks upload first carries it. Each pulse is paired with its upload.
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { extname, resolve, sep } from "node:path";

const [build, output] = process.argv.slice(2);
if (!build || !output) throw Error("Expected the playground build directory and result JSON path");
const root = resolve(build);
const sha = (data) => createHash("sha256").update(data).digest("hex");
const tapCode = readFileSync(new URL("../audio-sync/audio-tap.js", import.meta.url), "utf8");
const fixtures = await mkdtemp(resolve(tmpdir(), "rack-sync-"));
const pulses = resolve(fixtures, "pulses.mp3");
// The same pulses as the Player's probe: 52 ms of 1 kHz every 0.6137 s.
execFileSync("ffmpeg", [
  ...["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i"],
  "aevalsrc=0.65*sin(2*PI*1000*t)*between(mod(t+0.1723\\,0.6137)\\,0.0\\,0.052):s=48000:d=24",
  ...["-ac", "2", "-c:a", "libmp3lame", "-b:a", "256k", pulses],
]);

const server = createServer((req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  const target = resolve(root, "." + (path === "/" ? "/index.html" : path));
  if (!target.startsWith(root + sep) || !existsSync(target)) return res.writeHead(404).end();
  const mime = { ".js": "application/javascript", ".css": "text/css", ".html": "text/html" };
  res.setHeader("Content-Type", mime[extname(target)] || "application/octet-stream");
  createReadStream(target).pipe(res);
});

// Runs in the page before it loads: a silent sink, the master and the end of the track
// found, and each submission's waveform peak recorded against the audio clock.
function instrument() {
  const NativeContext = window.AudioContext;
  window.AudioContext = class extends NativeContext {
    constructor(options) {
      super({ ...options, sinkId: { type: "none" } });
    }
  };
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (...args) {
    if (this instanceof GainNode && args[0] === this.context.destination)
      window.playbackGain = this;
    if (this instanceof AudioWorkletNode && !this.measured) {
      this.measured = true;
      this.port.addEventListener("message", ({ data }) => {
        if (data?.ended === true || data?._tag === "Ended") window.sawEnd = true;
      });
      this.port.start();
    }
    return Reflect.apply(connect, this, args);
  };
  const write = GPUQueue.prototype.writeBuffer,
    submit = GPUQueue.prototype.submit;
  GPUQueue.prototype.writeBuffer = function (...args) {
    const data = args[2],
      run = window.measurement;
    // Each Milk uploads the samples it hears as 960 floats; all three hear deck A.
    if (run && data instanceof Float32Array && data.length === 960) {
      let peak = 0;
      for (const value of data) peak = Math.max(peak, Math.abs(value));
      run.wave = Math.max(run.wave ?? 0, peak);
    }
    return Reflect.apply(write, this, args);
  };
  GPUQueue.prototype.submit = function (...args) {
    const result = Reflect.apply(submit, this, args),
      run = window.measurement;
    if (!run || run.wave === undefined) return result;
    const time = run.node.context.currentTime;
    if (run.wave > 0.025) {
      if (run.last === undefined || time - run.last > 0.26) run.video.push(time);
      run.last = time;
    }
    run.wave = undefined;
    return result;
  };
}

function summary(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q) => Number(sorted[Math.max(0, Math.ceil(sorted.length * q) - 1)].toFixed(2));
  return { min: at(0), p50: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1) };
}

let browser;
try {
  const listening = once(server, "listening");
  server.listen(0, "127.0.0.1");
  await listening;
  browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--enable-gpu"] });
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1280 },
    deviceScaleFactor: 1,
  });
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  await page.addInitScript(instrument);
  await page.goto(`http://127.0.0.1:${server.address().port}/?probe&clock=manual`);
  await page.locator("#status").filter({ hasText: "Ready" }).waitFor();
  await page.getByLabel("MP3 audio").setInputFiles(pulses);
  await page.locator("#status").filter({ hasText: "ready" }).waitFor();
  await page.getByRole("button", { name: "Rack", exact: true }).click();
  await page.locator("#status").filter({ hasText: "Rack ready" }).waitFor();
  // Main at 1080p, as the Player and DJ were measured; the monitors a third of that.
  await page.addStyleTag({
    content:
      'canvas[aria-label="Main picture"]{width:1920px!important;height:1080px!important}' +
      'canvas[aria-label^="Monitor"]{width:640px!important;height:360px!important}',
  });
  await page.waitForTimeout(1000);
  await page.evaluate(async (tapCode) => {
    const node = window.playbackGain;
    const context = node.context;
    const url = URL.createObjectURL(new Blob([tapCode], { type: "application/javascript" }));
    await context.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    const tap = new AudioWorkletNode(context, "mleko-measure-pulse");
    const run = (window.measurement = { node, audio: [], video: [] });
    tap.port.onmessage = ({ data }) => run.audio.push(data);
    node.connect(tap);
    tap.connect(context.destination);
  }, tapCode);
  const before = await page.evaluate(() => window.mlekoRackSession.stats().samples);
  await page.locator('[data-rack-module="track"]').getByRole("button", { name: "Play" }).click();
  await page.waitForFunction(() => window.sawEnd, {}, { timeout: 60000 });
  const r = await page.evaluate(() => {
    const { audio, video, node } = window.measurement;
    const stats = window.mlekoRackSession.stats();
    return { audio, video, stats, sink: node.context.sinkId.type };
  });
  // The program keeps its last minute of intervals: the run's are the newest.
  const intervals = r.stats.intervals.slice(-(r.stats.samples - before));
  // Pulses are over half a second apart: pair each only with a unique near neighbour.
  const pairs = r.audio.map((t) => r.video.filter((v) => Math.abs(t - v) < 0.2));
  const offsets = pairs.flatMap((events, i) =>
    events.length === 1 ? [(events[0] - r.audio[i]) * 1000] : [],
  );
  const report = {
    started: new Date().toISOString(),
    chrome: browser.version(),
    pulsesSha256: sha(readFileSync(pulses)),
    main: [r.stats.width, r.stats.height],
    awake: r.stats.awake,
    sink: r.sink,
    audio: r.audio.length,
    visual: r.video.length,
    matched: pairs.filter((events) => events.length === 1).length,
    offsetMs: summary(offsets),
    frameIntervals: intervals.length,
    intervalMs: summary(intervals),
    estimatedMissed: intervals.reduce(
      (sum, v) => sum + Math.max(0, Math.round((v * 60) / 1000) - 1),
      0,
    ),
    bundles: Object.fromEntries(
      readdirSync(resolve(root, "assets"))
        .filter((x) => x.endsWith(".js"))
        .map((x) => [x, sha(readFileSync(resolve(root, "assets", x)))]),
    ),
    pageErrors,
  };
  writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({ ...report, bundles: undefined }, null, 2));
} finally {
  await browser?.close();
  if (server.listening) server.close();
  await rm(fixtures, { recursive: true, force: true });
}
