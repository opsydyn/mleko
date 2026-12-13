// Run from the worktree root. Fixture generation and reproduction are described in RESULTS.md.
import { chromium } from "@playwright/test";
import { PNG } from "pngjs";
import { createServer } from "node:http";
import { createReadStream, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, extname, sep } from "node:path";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { mkdtemp, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";

const [build, output] = process.argv.slice(2);
if (!build || !output) throw Error("Expected the playground build directory and result JSON path");
const root = resolve(build);
const mime = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".jpg": "image/jpeg",
};
const tapCode = readFileSync(new URL("./audio-tap.js", import.meta.url), "utf8");
const fixtures = await mkdtemp(resolve(tmpdir(), "mleko-signal-"));
function mp3(name, source) {
  const file = resolve(fixtures, name + ".mp3");
  execFileSync("ffmpeg", [
    "-hide_banner",
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    source,
    "-ac",
    "2",
    "-c:a",
    "libmp3lame",
    "-b:a",
    "256k",
    file,
  ]);
  return file;
}
const pulses = mp3(
  "pulses",
  "aevalsrc=0.65*sin(2*PI*1000*t)*between(mod(t+0.1723\\,0.6137)\\,0.0\\,0.052):s=48000:d=24",
);
const tone = mp3("tone", "aevalsrc=0.65*sin(2*PI*1000*t):s=48000:d=20");
const server = createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  const file = resolve(root, "." + (url.pathname === "/" ? "/index.html" : url.pathname));
  if (!file.startsWith(root + sep) || !existsSync(file)) return res.writeHead(404).end();
  res.setHeader("Content-Type", mime[extname(file)] ?? "application/octet-stream");
  createReadStream(file).pipe(res);
});
const listening = once(server, "listening");
server.listen(0, "127.0.0.1");
await listening;
let browser;
function summary(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return Object.fromEntries(
    [
      ["min", 0],
      ["p50", 0.5],
      ["p95", 0.95],
      ["p99", 0.99],
      ["max", 1],
    ].map(([key, q]) => [
      key,
      Number(sorted[Math.max(0, Math.ceil(sorted.length * q) - 1)].toFixed(3)),
    ]),
  );
}
async function open() {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1280 },
    deviceScaleFactor: 1,
  });
  await page.addInitScript(() => {
    const NativeContext = window.AudioContext;
    window.AudioContext = class extends NativeContext {
      constructor(options) {
        super({ ...options, sinkId: { type: "none" } });
      }
    };
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new NativeContext({ sampleRate: 48000, sinkId: { type: "none" } });
      const oscillator = context.createOscillator(),
        out = context.createMediaStreamDestination();
      const gate = context.createGain();
      oscillator.frequency.value = 1000;
      gate.gain.value = 0;
      oscillator.connect(gate);
      gate.connect(out);
      oscillator.start();
      await context.resume();
      window.pulseTrain = () => {
        const base = context.currentTime + 0.4;
        for (let i = 0; i < 39; i++) {
          const start = base + i * 0.6137 + (i % 4) * 0.023;
          gate.gain.setValueAtTime(0.65, start);
          gate.gain.setValueAtTime(0, start + 0.052);
        }
      };
      return out.stream;
    };
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (...args) {
      if (this instanceof GainNode && args[0] === this.context.destination)
        window.playbackGain = this;
      if (this instanceof MediaStreamAudioSourceNode) window.lineSource = this;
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
      if (run && data instanceof Float32Array && data.length === 960) {
        let peak = 0;
        for (const value of data) peak = Math.max(peak, Math.abs(value));
        run.wave = peak;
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
      if (run.comparing) {
        run.level.getFloatTimeDomainData(run.buffer);
        let peak = 0;
        for (const value of run.buffer) peak = Math.max(peak, Math.abs(value));
        run.levels.push([peak, run.wave]);
      }
      return result;
    };
  });
  await page.goto("http://127.0.0.1:" + server.address().port + "/?probe&clock=manual");
  await page.getByRole("status").filter({ hasText: "Ready" }).waitFor();
  await page.addStyleTag({
    content: "canvas{width:1920px!important;height:1080px!important;pointer-events:none}",
  });
  return page;
}
async function load(page, file) {
  await page.getByLabel("MP3 audio").setInputFiles(file);
  await page
    .getByRole("status")
    .filter({ hasText: /ready|Listening/i })
    .waitFor();
}
const play = (page) => page.getByRole("button", { name: "Play", exact: true }).click();
const plug = async (page) => {
  await page.getByRole("switch", { name: /^Line in/ }).click();
  await page.getByRole("status").filter({ hasText: "Listening" }).waitFor();
};
async function attach(page, route) {
  await page.evaluate(
    async ({ route, tapCode }) => {
      const node = route === "file" ? window.playbackGain : window.lineSource;
      const context = node.context;
      const url = URL.createObjectURL(new Blob([tapCode], { type: "application/javascript" }));
      await context.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      const tap = new AudioWorkletNode(context, "mleko-measure-pulse");
      const run = (window.measurement = { node, audio: [], video: [], levels: [] });
      tap.port.onmessage = ({ data }) => run.audio.push(data);
      node.connect(tap);
      tap.connect(context.destination);
      run.level = context.createAnalyser();
      run.level.fftSize = 512;
      run.buffer = new Float32Array(run.level.fftSize);
      node.connect(run.level);
    },
    { route, tapCode },
  );
}
async function timing(route) {
  const page = await open();
  if (route === "file") await load(page, pulses);
  else await plug(page);
  await attach(page, route);
  if (route === "file") {
    await play(page);
    await page.waitForFunction(() => window.sawEnd, {}, { timeout: 45000 });
  } else {
    await page.evaluate(() => window.pulseTrain());
    await page.waitForTimeout(24600);
  }
  const r = await page.evaluate(() => {
    const { audio, video, node } = window.measurement;
    const { width, height, intervals } = window.mlekoGraph.stats();
    return { audio, video, intervals, width, height, sink: node.context.sinkId.type };
  });
  await page.close();
  // The pulse spacing exceeds half a second. Pair only a unique near neighbour of the same pulse.
  const pairs = r.audio.map((t) => r.video.filter((v) => Math.abs(t - v) < 0.2));
  const matched = pairs.filter((events) => events.length === 1).length;
  const offsets = pairs.flatMap((events, i) =>
    events.length === 1 ? [(events[0] - r.audio[i]) * 1000] : [],
  );
  return {
    resolution: [r.width, r.height],
    sink: r.sink,
    audio: r.audio.length,
    visual: r.video.length,
    matched,
    offsetMs: summary(offsets),
    frameIntervals: r.intervals.length,
    intervalMs: summary(r.intervals),
    estimatedMissed: r.intervals.reduce(
      (sum, v) => sum + Math.max(0, Math.round((v * 60) / 1000) - 1),
      0,
    ),
  };
}
async function levels(page) {
  await page.waitForTimeout(350);
  await page.evaluate(() => {
    window.measurement.levels = [];
    window.measurement.comparing = true;
  });
  await page.waitForTimeout(600);
  const rows = await page.evaluate(() => {
    window.measurement.comparing = false;
    return window.measurement.levels;
  });
  if (rows.length < 12) throw Error("Too few rendered waveforms for the signal test");
  return {
    frames: rows.length,
    audioPeak: summary(rows.map((r) => r[0])).p50,
    wavePeak: summary(rows.map((r) => r[1])).p50,
  };
}
async function trackControls() {
  const page = await open();
  await load(page, tone);
  await attach(page, "file");
  await play(page);
  await page.waitForTimeout(1300);
  const unity = await levels(page);
  const fader = page.getByRole("slider", { name: "Level", exact: true });
  await fader.press("Home");
  const mute = await levels(page);
  await fader.press("End");
  await page.getByRole("slider", { name: "Filter", exact: true }).press("Home");
  const lowpass = await levels(page);
  await page.close();
  return { unity, mute, lowpass };
}
async function programmableMute() {
  const page = await open();
  await load(page, tone);
  const preset = [
    "MILKDROP_PRESET_VERSION=201",
    "PSVERSION_WARP=2",
    "PSVERSION_COMP=2",
    "[preset00]",
    "fWaveAlpha=0",
    "per_frame_1=q1=bass;",
    "warp_1=`shader_body {",
    "warp_2=`ret=float3(0,0,0);",
    "warp_3=`}",
    "comp_1=`shader_body {",
    "comp_2=`ret=float3(q1,0,0);",
    "comp_3=`}",
  ].join("\n");
  await page.getByLabel("MilkDrop preset").setInputFiles({
    name: "signal.milk",
    mimeType: "text/plain",
    buffer: Buffer.from(preset),
  });
  await page.getByRole("status").filter({ hasText: "Loaded signal.milk" }).waitFor();
  await play(page);
  await page.waitForTimeout(1800);
  const pixel = async () => {
    const png = PNG.sync.read(await page.locator("canvas").screenshot());
    const index = 4 * (Math.floor(png.height / 2) * png.width + Math.floor(png.width / 2));
    return Array.from(png.data.subarray(index, index + 3));
  };
  const unity = await pixel();
  const fader = page.getByRole("slider", { name: "Level", exact: true });
  await fader.press("Home");
  await page.waitForTimeout(400);
  const mute = await pixel();
  await fader.press("End");
  await page.waitForTimeout(400);
  const restored = await pixel();
  await page.close();
  return { unity, mute, restored };
}
async function lineContinuity() {
  const page = await open();
  await plug(page);
  await load(page, resolve("apps/playground/browser/fixtures/left-tone.mp3"));
  await page.getByRole("button", { name: "Play", exact: true }).waitFor();
  const motion = async () => {
    const first = await page.evaluate(() => window.mlekoGraph.stats().tick);
    await page.waitForTimeout(500);
    return page.evaluate((first) => {
      const s = window.mlekoGraph.stats();
      return { running: s.running, frames: s.tick - first };
    }, first);
  };
  const afterLoad = await motion();
  await play(page);
  await page.waitForFunction(() => window.sawEnd, {}, { timeout: 10000 });
  const afterEnd = await motion();
  const active = await page.getByRole("switch", { name: /^Line in/ }).getAttribute("aria-checked");
  await page.close();
  return { lineActive: active === "true", afterLoad, afterEnd };
}
try {
  browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--enable-gpu", "--mute-audio"],
  });
  const report = {
    chrome: browser.version(),
    bundles: Object.fromEntries(
      readdirSync(resolve(root, "assets"))
        .filter((file) => file.endsWith(".js"))
        .map((file) => [
          file,
          createHash("sha256")
            .update(readFileSync(resolve(root, "assets", file)))
            .digest("hex"),
        ]),
    ),
    fileSha256: createHash("sha256").update(readFileSync(pulses)).digest("hex"),
  };
  if (process.argv[4] !== "--preset-only") {
    for (const route of ["file", "line"]) report[route] = await timing(route);
    report.controls = await trackControls();
    report.lineContinuity = await lineContinuity();
  }
  report.programmablePixel = await programmableMute();
  writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report));
} finally {
  await browser?.close();
  server.close();
  await rm(fixtures, { recursive: true, force: true });
}
