// node verification/audio-sync/long-browser.mjs BUILD OUTPUT [seconds-per-route] [file,line]
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { extname, resolve, sep } from "node:path";

const [build, output, durationArg = "600", routesArg = "file,line"] = process.argv.slice(2);
const duration = Number(durationArg);
const routes = routesArg.split(",");
if (
  !build ||
  !output ||
  !Number.isInteger(duration) ||
  duration < 6 ||
  routes.some((x) => !["file", "line"].includes(x))
)
  throw Error("Expected build, output path, optional whole seconds >= 6, optional file,line");
const root = resolve(build);
const sha = (data) => createHash("sha256").update(data).digest("hex");
const tapCode = readFileSync(new URL("./audio-tap.js", import.meta.url), "utf8");
const preset = readFileSync(new URL("./long-preset.milk", import.meta.url));
const fixtures = await mkdtemp(resolve(tmpdir(), "widmo-long-signal-"));
const file = resolve(fixtures, "pulses.mp3");
const server = createServer((req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  const target = resolve(root, "." + (path === "/" ? "/index.html" : path));
  if (!target.startsWith(root + sep) || !existsSync(target)) return res.writeHead(404).end();
  const mime = {
    ".js": "application/javascript",
    ".css": "text/css",
    ".html": "text/html",
    ".jpg": "image/jpeg",
  };
  res.setHeader("Content-Type", mime[extname(target)] || "application/octet-stream");
  createReadStream(target).pipe(res);
});
let browser;

function instrument() {
  const NativeContext = window.AudioContext;
  window.AudioContext = class extends NativeContext {
    constructor(options) {
      super({ ...options, sinkId: { type: "none" } });
    }
  };
  navigator.mediaDevices.getUserMedia = async () => {
    const context = new NativeContext({ sampleRate: 48000, sinkId: { type: "none" } });
    const oscillator = context.createOscillator(),
      gate = context.createGain();
    const out = context.createMediaStreamDestination();
    oscillator.frequency.value = 1000;
    gate.gain.value = 0;
    oscillator.connect(gate).connect(out);
    oscillator.start();
    await context.resume();
    window.startLine = (duration) => {
      const base = context.currentTime;
      for (let i = 0; 0.43 + i * 1.0137 + 0.052 < duration; i++) {
        const at = base + 0.43 + i * 1.0137;
        gate.gain.setValueAtTime(0.65, at);
        gate.gain.setValueAtTime(0, at + 0.052);
      }
    };
    return out.stream;
  };
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (...args) {
    if (this instanceof GainNode && args[0] === this.context.destination)
      window.playbackGain = this;
    if (this instanceof MediaStreamAudioSourceNode) window.lineSource = this;
    return Reflect.apply(connect, this, args);
  };
  const configure = GPUCanvasContext.prototype.configure;
  GPUCanvasContext.prototype.configure = function (options) {
    window.gpuProbeDevice = options.device;
    return configure.call(this, {
      ...options,
      usage: (options.usage ?? GPUTextureUsage.RENDER_ATTACHMENT) | GPUTextureUsage.COPY_SRC,
    });
  };
  let surface;
  const getTexture = GPUCanvasContext.prototype.getCurrentTexture;
  GPUCanvasContext.prototype.getCurrentTexture = function () {
    surface = getTexture.call(this);
    return surface;
  };
  let armed;
  const write = GPUQueue.prototype.writeBuffer;
  GPUQueue.prototype.writeBuffer = function (...args) {
    const s = window.longRun;
    if (s && args[0].usage & GPUBufferUsage.STORAGE && args[2] instanceof Float32Array)
      armed = args[2][0] >= 0.5;
    return Reflect.apply(write, this, args);
  };
  const submit = GPUQueue.prototype.submit;
  GPUQueue.prototype.submit = function (commands) {
    const s = window.longRun;
    if (!s || !surface || armed === undefined || !s.running) return submit.call(this, commands);
    const started = performance.now(),
      frameStamp = document.timeline.currentTime;
    // Capture the first visible patch change and an independent heartbeat every two seconds.
    const edge = s.last !== armed,
      heartbeat = started - s.checked > 2000;
    const expected = armed;
    const buf = (edge || heartbeat) && s.free.pop();
    if ((edge || heartbeat) && !buf) s.skippedReadbacks++;
    if (buf) {
      s.checked = started;
      const encoder = window.gpuProbeDevice.createCommandEncoder();
      encoder.copyTextureToBuffer(
        {
          texture: surface,
          origin: [Math.floor(surface.width / 2), Math.floor(surface.height / 2), 0],
        },
        { buffer: buf },
        { width: 1, height: 1, depthOrArrayLayers: 1 },
      );
      commands = [...commands, encoder.finish()];
    }
    const result = submit.call(this, commands);
    const audioTime = s.node.context.currentTime;
    const n = s.frameStamps.push(frameStamp) - 1;
    if (buf) {
      const redByteOffset = surface.format.startsWith("bgra") ? 2 : 0;
      const row = { n, expected, edge, audioTime, red: null, readyAudioTime: null };
      s.reads.push(row);
      buf
        .mapAsync(GPUMapMode.READ)
        .then(() => {
          row.red = new Uint8Array(buf.getMappedRange())[redByteOffset];
          row.readyAudioTime = s.node.context.currentTime;
          buf.unmap();
          s.free.push(buf);
        })
        .catch((err) => s.errors.push(String(err)));
    }
    s.last = expected;
    surface = undefined;
    return result;
  };
}

async function routeRun(route) {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1280 },
    deviceScaleFactor: 1,
  });
  page.on("pageerror", (e) => console.error("page error", e.message));
  await page.addInitScript(instrument);
  await page.goto("http://127.0.0.1:" + server.address().port + "/?probe&clock=manual");
  await page.getByRole("status").filter({ hasText: "Ready" }).waitFor();
  await page.addStyleTag({
    content: "canvas{width:1920px!important;height:1080px!important;pointer-events:none}",
  });
  if (route === "file") {
    await page.getByLabel("MP3 audio").setInputFiles(file);
    await page
      .getByRole("status")
      .filter({ hasText: /pulses\.mp3 ready/i })
      .waitFor({ timeout: 120000 });
  } else {
    await page.getByRole("switch", { name: /^Line in/ }).click();
    await page.getByRole("status").filter({ hasText: "Listening" }).waitFor();
  }
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles({ name: "long-preset.milk", mimeType: "text/plain", buffer: preset });
  await page.getByRole("status").filter({ hasText: "Loaded long-preset.milk" }).waitFor();
  await page.evaluate(
    async ({ tapCode, route }) => {
      const node = route === "file" ? window.playbackGain : window.lineSource;
      const context = node.context;
      const url = URL.createObjectURL(new Blob([tapCode], { type: "application/javascript" }));
      await context.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      const tap = new AudioWorkletNode(context, "widmo-measure-pulse");
      const s = (window.longRun = {
        node,
        audio: [],
        frameStamps: [],
        reads: [],
        errors: [],
        skippedReadbacks: 0,
        checked: -Infinity,
        free: Array.from({ length: 4 }, () =>
          window.gpuProbeDevice.createBuffer({
            size: 4,
            usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
          }),
        ),
      });
      tap.port.onmessage = ({ data }) => s.audio.push(data);
      node.connect(tap);
      tap.connect(context.destination);
    },
    { tapCode, route },
  );
  if (route === "file") await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.evaluate(
    ({ route, duration }) => {
      const s = window.longRun;
      s.running = true;
      s.started = performance.now();
      s.audioStart = s.node.context.currentTime;
      if (route === "line") window.startLine(duration);
    },
    { route, duration },
  );
  console.log(new Date().toISOString(), route, "started", duration, "seconds");
  for (let elapsed = 0; elapsed < duration; elapsed += 60) {
    const until = Math.min(duration, elapsed + 60);
    await page.waitForFunction(
      (until) => performance.now() >= window.longRun.started + until * 1000,
      until,
      { timeout: 65000, polling: 250 },
    );
    console.log(
      new Date().toISOString(),
      route,
      until,
      await page.evaluate(() => ({
        pulses: window.longRun.audio.length,
        reads: window.longRun.reads.length,
        frames: window.longRun.frameStamps.length,
      })),
    );
  }
  const raw = await page.evaluate(async () => {
    const s = window.longRun;
    s.running = false;
    const end = performance.now();
    await window.gpuProbeDevice.queue.onSubmittedWorkDone();
    await new Promise((resolve) => setTimeout(resolve, 80));
    const stats = window.widmoGraph.stats();
    const info = window.gpuProbeDevice.adapterInfo;
    return {
      audio: s.audio,
      frames: s.frameStamps,
      readbacks: s.reads,
      errors: s.errors,
      skippedReadbacks: s.skippedReadbacks,
      start: s.started,
      audioStart: s.audioStart,
      duration: (end - s.started) / 1000,
      sink: s.node.context.sinkId.type,
      sampleRate: s.node.context.sampleRate,
      adapter: info && {
        vendor: info.vendor,
        architecture: info.architecture,
        description: info.description,
      },
      graph: {
        width: stats.width,
        height: stats.height,
        pipelines: stats.pipelines,
        history: stats.history,
        tick: stats.tick,
        running: stats.running,
      },
      state: document.visibilityState,
    };
  });
  await page.close();
  return raw;
}

try {
  execFileSync("ffmpeg", [
    "-hide_banner",
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "aevalsrc=0.65*sin(2*PI*1000*t)*between(mod(t+0.5837\\,1.0137)\\,0\\,0.052):s=48000:d=" +
      (duration + 2),
    "-ac",
    "2",
    "-c:a",
    "libmp3lame",
    "-b:a",
    "64k",
    file,
  ]);
  const listening = once(server, "listening");
  server.listen(0, "127.0.0.1");
  await listening;
  browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--enable-gpu", "--mute-audio"],
    timeout: 45000,
  });
  const report = {
    started: new Date().toISOString(),
    chrome: browser.version(),
    duration,
    presetSha256: sha(preset),
    fileSha256: sha(readFileSync(file)),
    bundles: Object.fromEntries(
      readdirSync(resolve(root, "assets"))
        .filter((x) => x.endsWith(".js"))
        .map((x) => [x, sha(readFileSync(resolve(root, "assets", x)))]),
    ),
    routes: {},
  };
  for (const route of routes) {
    const raw = await routeRun(route);
    // Retain the full per-frame cadence at its observed 0.1 ms resolution using delta encoding.
    const { frames, start, ...rest } = raw;
    report.routes[route] = {
      ...rest,
      firstFrameMs: Math.round((frames[0] - start) * 10) / 10,
      intervalTenthsMs: frames.slice(1).map((v, i) => Math.round((v - frames[i]) * 10)),
    };
    writeFileSync(output, JSON.stringify(report) + "\n");
    console.log(
      "saved",
      route,
      "frames",
      frames.length,
      "pixel mismatches",
      raw.readbacks.filter((x) => x.expected !== x.red >= 128).length,
      "errors",
      raw.errors,
      raw.graph,
    );
  }
} finally {
  await browser?.close();
  if (server.listening) server.close();
  await rm(fixtures, { recursive: true, force: true });
}
