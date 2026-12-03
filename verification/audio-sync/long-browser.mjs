// node verification/audio-sync/long-browser.mjs BUILD OUTPUT [seconds-per-route] [file,line]
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { link, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { extname, resolve, sep } from "node:path";

const [build, output, durationArg = "600", routesArg = "file,line"] = process.argv.slice(2);
const duration = Number(durationArg);
const routes = routesArg.split(",");
// Diagnostic runs keep the release fixture lengths and shorten only the spacing between swaps.
const quickSwaps = routesArg === "dj-set" && process.env.WIDMO_QUICK_SWAPS === "1";
const bufferUpload = quickSwaps && process.env.WIDMO_BUFFER_UPLOAD === "1";
const cadence = quickSwaps ? 5 : 60;
const firstSwap = quickSwaps ? 5 : 600;
if (
  !build ||
  !output ||
  !Number.isInteger(duration) ||
  duration < 6 ||
  routes.some((x) => !["file", "line", "dj", "dj-set", "dj-disco"].includes(x))
)
  throw Error(
    "Expected build, output path, optional whole seconds >= 6, optional file,line,dj,dj-set,dj-disco",
  );
const root = resolve(build);
const sha = (data) => createHash("sha256").update(data).digest("hex");
const tapCode = readFileSync(new URL("./audio-tap.js", import.meta.url), "utf8");
const preset = readFileSync(new URL("./long-preset.milk", import.meta.url));
const fixtures = await mkdtemp(resolve(tmpdir(), "widmo-long-signal-"));
const file = resolve(fixtures, "pulses.mp3");
const replacement = resolve(fixtures, "replacement.mp3");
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
  let surface,
    passes = 0;
  const begin = GPUCommandEncoder.prototype.beginRenderPass;
  GPUCommandEncoder.prototype.beginRenderPass = function (...args) {
    if (window.longRun?.running) passes++;
    return Reflect.apply(begin, this, args);
  };
  const getTexture = GPUCanvasContext.prototype.getCurrentTexture;
  GPUCanvasContext.prototype.getCurrentTexture = function () {
    surface = getTexture.call(this);
    return surface;
  };
  let armed,
    previousDeck,
    programMix = 0;
  const write = GPUQueue.prototype.writeBuffer;
  GPUQueue.prototype.writeBuffer = function (...args) {
    const s = window.longRun;
    if (s && args[2] instanceof Float32Array) {
      if (args[0].usage & GPUBufferUsage.STORAGE) {
        previousDeck = armed;
        armed = args[2][0] >= 0.5;
      }
      if (surface && s.passCounts && args[2].length === 4) programMix = args[2][2];
    }
    return Reflect.apply(write, this, args);
  };
  const submit = GPUQueue.prototype.submit;
  GPUQueue.prototype.submit = function (commands) {
    const s = window.longRun;
    if (!s || !surface || armed === undefined || !s.running) {
      surface = undefined;
      return submit.call(this, commands);
    }
    s.lastPassCount = passes;
    if (s.passCounts) s.passCounts[passes] = (s.passCounts[passes] ?? 0) + 1;
    passes = 0;
    const started = performance.now(),
      frameStamp = document.timeline.currentTime;
    // Capture the first visible patch change and an independent heartbeat every two seconds.
    const expected = s.passCounts
      ? (previousDeck ? 1 - programMix : 0) + (armed ? programMix : 0) >= 0.216
      : armed;
    const edge = s.last !== expected,
      heartbeat = started - s.checked > 2000;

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
  const disco = route === "dj-disco";
  const page = await browser.newPage({
    viewport: { width: 1920, height: disco ? 1080 : 1280 },
    deviceScaleFactor: 1,
  });
  const pageErrors = [];
  page.on("pageerror", (e) => {
    pageErrors.push(e.message);
    console.error("page error", e.message);
  });
  const profile =
    quickSwaps && process.env.WIDMO_PROFILE ? await page.context().newCDPSession(page) : null;
  await page.addInitScript(instrument);
  await page.goto("http://127.0.0.1:" + server.address().port + "/?probe&clock=manual");
  await page.getByRole("status").filter({ hasText: "Ready" }).waitFor();
  if (!disco)
    await page.addStyleTag({
      content: "canvas{width:1920px!important;height:1080px!important;pointer-events:none}",
    });
  if (route.startsWith("dj")) {
    await page.getByRole("button", { name: "DJ", exact: true }).click();
    await page.locator("#dj-program-slot canvas").waitFor();
    for (const side of ["A", "B"]) {
      await page.getByLabel("Load track for deck " + side).setInputFiles(file);
      await page
        .locator(".dj-summary[data-side=" + side + "]")
        .getByText("pulses.mp3", { exact: true })
        .waitFor({ timeout: 120000 });
      await page.getByLabel("Load preset for deck " + side).setInputFiles({
        name: "stress-" + side + ".milk",
        mimeType: "text/plain",
        buffer: preset,
      });
      await page
        .getByRole("status")
        .filter({ hasText: "Loaded stress-" + side + ".milk" })
        .waitFor();
    }
    const fader = page.getByRole("slider", { name: "Crossfader", exact: true });
    await fader.dblclick();
    const mix = Number(await fader.getAttribute("aria-valuenow"));
    if (!(mix === 0.5)) throw Error("Both decks must contribute: " + mix);
  } else if (route === "file") {
    await page.getByLabel("MP3 audio").setInputFiles(file);
    await page
      .getByRole("status")
      .filter({ hasText: /pulses\.mp3 ready/i })
      .waitFor({ timeout: 120000 });
  } else {
    await page.getByRole("switch", { name: /^Line in/ }).click();
    await page.getByRole("status").filter({ hasText: "Listening" }).waitFor();
  }
  if (!route.startsWith("dj")) {
    await page
      .getByLabel("MilkDrop preset")
      .setInputFiles({ name: "long-preset.milk", mimeType: "text/plain", buffer: preset });
    await page.getByRole("status").filter({ hasText: "Loaded long-preset.milk" }).waitFor();
  }
  await page.evaluate(
    async ({ tapCode, route }) => {
      const node = route !== "line" ? window.playbackGain : window.lineSource;
      const context = node.context;
      const url = URL.createObjectURL(new Blob([tapCode], { type: "application/javascript" }));
      await context.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      const tap = new AudioWorkletNode(context, "widmo-measure-pulse");
      const s = (window.longRun = {
        node,
        passCounts: route.startsWith("dj") ? {} : undefined,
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
  if (disco) {
    await page.getByRole("button", { name: "Disco mode", exact: true }).click();
    await page.waitForFunction(
      () =>
        document.fullscreenElement?.matches(".dj-program") &&
        document.querySelector("#dj-program-slot canvas").width === 1920,
    );
  }
  if (route.startsWith("dj")) {
    await page.evaluate(() => {
      for (const side of ["A", "B"])
        document.querySelector('button[aria-label="Play deck ' + side + '"]').click();
    });
  }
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
  await page.waitForTimeout(1500);
  const initial = await page.evaluate(() => ({
    frames: window.longRun.frameStamps.length,
    status: document.querySelector("#status").textContent,
    errors: window.longRun.errors,
  }));
  if (initial.frames < 10 || initial.errors.length)
    throw Error("Program capture failed: " + JSON.stringify(initial));
  if (profile) {
    await profile.send("Profiler.enable");
    await profile.send("Profiler.start");
  }
  const actions = [];
  const stamp = () => page.evaluate(() => performance.now() - window.longRun.started);
  let previousFrames = 0;
  console.log(new Date().toISOString(), route, "started", duration, "seconds");
  const checkpoint = disco ? 10 : cadence;
  for (let elapsed = 0; elapsed < duration; elapsed += checkpoint) {
    const until = Math.min(duration, elapsed + checkpoint);
    await page.waitForFunction(
      (until) => performance.now() >= window.longRun.started + until * 1000,
      until,
      { timeout: 65000, polling: 250 },
    );
    const health = await page.evaluate(() => ({
      frames: window.longRun.frameStamps.length,
      errors: window.longRun.errors,
      status: document.querySelector("#status").textContent,
    }));
    if (health.frames <= previousFrames || health.errors.length || pageErrors.length)
      throw Error("Capture stalled: " + JSON.stringify({ health, pageErrors }));
    previousFrames = health.frames;
    if (disco && until < duration) {
      await page.keyboard.press("h");
      const controls = (until / checkpoint) % 2 === 1 ? "hidden" : "shown";
      await page.waitForFunction(
        (expected) => document.querySelector("main").dataset.disco === expected,
        controls,
      );
      actions.push({ second: until, controls });
    }
    if (route === "dj-set" && until === firstSwap && !quickSwaps) {
      const snapshot = await capture(page, route, false);
      writeFileSync(
        output + ".steady.json",
        JSON.stringify({
          chrome: browser.version(),
          duration: 600,
          routes: { dj: encode(snapshot) },
        }) + "\n",
      );
    }
    if (route === "dj-set" && until >= firstSwap && until < duration) {
      const side = (until / cadence) % 2 === 1 ? "A" : "B";
      const fader = page.getByRole("slider", { name: "Crossfader", exact: true });
      await fader.press(side === "A" ? "End" : "Home");
      const name = "take-" + until + ".mp3";
      const input = page.getByLabel("Load track for deck " + side);
      const audioStart = await stamp();
      if (bufferUpload) {
        // Profiling control: Playwright constructs the File from bytes on the rendering thread.
        await input.setInputFiles({
          name,
          mimeType: "audio/mpeg",
          buffer: readFileSync(replacement),
        });
      } else {
        const diskFile = resolve(fixtures, name);
        await link(replacement, diskFile);
        await input.setInputFiles(diskFile);
      }
      await page
        .locator(".dj-summary[data-side=" + side + "]")
        .getByText(name, { exact: true })
        .waitFor();
      const presetStart = await stamp();
      const presetName = "set-" + until + ".milk";
      await page
        .getByLabel("Load preset for deck " + side)
        .setInputFiles({ name: presetName, mimeType: "text/plain", buffer: preset });
      await page
        .getByRole("status")
        .filter({ hasText: "Loaded " + presetName })
        .waitFor();
      const controlsStart = await stamp();
      const rate = page.getByRole("slider", { name: "Deck " + side + " tempo", exact: true });
      await rate.dblclick();
      await rate.press(side === "A" ? "ArrowRight" : "ArrowLeft");
      const position = page.getByRole("slider", {
        name: "Deck " + side + " position",
        exact: true,
      });
      await position.press("ArrowRight");
      await page.getByRole("button", { name: "Play deck " + side, exact: true }).click();
      await fader.dblclick();
      actions.push({
        second: until,
        audioStart,
        presetStart,
        controlsStart,
        end: await stamp(),
        side,
        track: name,
        preset: presetName,
        pitch: await rate.getAttribute("aria-valuenow"),
      });
    }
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
  const raw = await capture(page, route, true);
  if (profile)
    writeFileSync(
      process.env.WIDMO_PROFILE,
      JSON.stringify((await profile.send("Profiler.stop")).profile),
    );
  await page.close();
  return { ...raw, actions, pageErrors };
}

function capture(page, route, stop) {
  return page.evaluate(
    async ({ route, stop }) => {
      const s = window.longRun;
      if (stop) s.running = false;
      const end = performance.now();
      await window.gpuProbeDevice.queue.onSubmittedWorkDone();
      await new Promise((resolve) => setTimeout(resolve, 80));
      const canvas = document.querySelector("#dj-program-slot canvas");
      const stats = route.startsWith("dj")
        ? {
            width: canvas.width,
            height: canvas.height,
            renderPasses: s.lastPassCount,
            tick: s.frameStamps.length,
            running: true,
          }
        : window.widmoGraph.stats();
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
          renderPasses: stats.renderPasses,
          passCounts: s.passCounts,
          history: stats.history,
          tick: stats.tick,
          running: stats.running,
        },
        state: document.visibilityState,
      };
    },
    { route, stop },
  );
}

function encode(raw) {
  const { frames, start, ...rest } = raw;
  return {
    ...rest,
    firstFrameMs: Math.round((frames[0] - start) * 10) / 10,
    intervalTenthsMs: frames.slice(1).map((v, i) => Math.round((v - frames[i]) * 10)),
  };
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
      (routes.every((r) => r === "dj-set")
        ? quickSwaps
          ? 750
          : Math.min(duration + 2, 750)
        : duration + 2),
    "-ac",
    "2",
    "-c:a",
    "libmp3lame",
    "-b:a",
    "64k",
    file,
  ]);
  if (routes.includes("dj-set"))
    execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-i",
      file,
      "-t",
      "180",
      "-c",
      "copy",
      replacement,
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
    ...(routes.includes("dj-set") && {
      deckReplacements: {
        trackSelection: bufferUpload ? "injected-bytes" : "local-file",
        firstSwapSeconds: firstSwap,
        intervalSeconds: cadence,
      },
    }),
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
    report.routes[route] = encode(raw);
    writeFileSync(output, JSON.stringify(report) + "\n");
    console.log(
      "saved",
      route,
      "frames",
      raw.frames.length,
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
