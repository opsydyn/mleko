import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { observeGpu } from "../../apps/playground/browser/gpu-probe.ts";
const [dir, pack, index, width, length] = process.argv.slice(2);
const w = Number(width),
  h = (w * 9) / 16,
  count = Number(length);
const sha = (b) => createHash("sha256").update(b).digest("hex");
const report = JSON.parse(readFileSync(join(dir, "manifest.json")));
const row = report.cases[Number(index)];
const music = readFileSync(join(dir, "music.f32"));
const file = join(pack, row.name);
assert.equal(sha(music), report.music);
assert.equal(sha(readFileSync(file)), row.sha256);
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-gpu", "--mute-audio"],
});
try {
  const page = await browser.newPage({
    viewport: { width: w, height: h + 100 },
    deviceScaleFactor: 1,
  });
  page.on("pageerror", (err) => {
    throw err;
  });
  await page.addInitScript(observeGpu);
  await page.addInitScript(
    ({ data, video }) => {
      window.score = new Float32Array(Uint8Array.fromBase64(data).buffer);
      window.blocks = 0;
      const proto = GPUCanvasContext.prototype,
        configure = proto.configure,
        texture = proto.getCurrentTexture;
      proto.configure = function (d) {
        window.dev = d.device;
        if (video)
          d = {
            ...d,
            usage: (d.usage ?? GPUTextureUsage.RENDER_ATTACHMENT) | GPUTextureUsage.COPY_SRC,
          };
        return configure.call(this, d);
      };
      proto.getCurrentTexture = function () {
        return (window.surface = texture.call(this));
      };
    },
    { data: music.toString("base64"), video: count === 480 },
  );
  await page.route("**/index-*.js", async (route) => {
    const response = await route.fetch();
    const body = await response.body();
    assert.equal(sha(body), "a45ab10956009291d8dc49be90d901152286d86cf1d8c064c522be96ffb74d5c");
    let src = body.toString();
    // Inject only PCM at the fixture site and expose the existing reset for frame zero.
    for (const [from, to] of [
      ["k3(m,we)", "(we.set(window.score.subarray(e*1600,e*1600+1600)),window.blocks++)"],
      ["widmoGraph:{step:ye.step", "widmoGraph:{reset:ye.reset,step:ye.step"],
    ]) {
      assert.equal(src.split(from).length, 2);
      src = src.replace(from, to);
    }
    await route.fulfill({ response, body: src });
  });
  await page.goto("http://127.0.0.1:48768/?probe&clock=manual&profile=authentic");
  await page.getByRole("status").filter({ hasText: "Ready" }).waitFor();
  await page.addStyleTag({
    content:
      "canvas{position:fixed!important;top:0;left:0;width:" +
      w +
      "px!important;height:" +
      h +
      "px!important;pointer-events:none}",
  });
  await page.getByLabel("MilkDrop preset").setInputFiles(file);
  await page
    .getByRole("status")
    .filter({ hasText: "Loaded " + row.name.split("/").pop() })
    .waitFor();
  await page.exposeFunction(
    "save",
    (base64) =>
      new Promise((resolve) =>
        process.stdout.write(Buffer.from(base64, "base64"), () => resolve()),
      ),
  );
  const result = await page.evaluate(
    async ({ w, h, count }) => {
      const graph = window.widmoGraph,
        dev = window.dev;
      await dev.queue.onSubmittedWorkDone();
      graph.reset();
      window.blocks = 0;
      const times = [];
      const buf =
        count === 480
          ? dev.createBuffer({
              size: w * h * 4,
              usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
            })
          : null;
      const rgb = new Uint8Array(320 * 180 * 3);
      for (let n = 0; n < count; n++) {
        const start = performance.now();
        graph.step();
        if (!buf) {
          await dev.queue.onSubmittedWorkDone();
          times.push(performance.now() - start);
        } else if (n % 4 === 0) {
          const tex = window.surface,
            enc = dev.createCommandEncoder();
          enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: w * 4 }, [w, h]);
          dev.queue.submit([enc.finish()]);
          await buf.mapAsync(GPUMapMode.READ);
          const px = new Uint8Array(buf.getMappedRange()),
            step = w / 320,
            bgra = tex.format === "bgra8unorm";
          let j = 0;
          for (let y = step / 2; y < h; y += step)
            for (let x = step / 2; x < w; x += step) {
              const i = (y * w + x) * 4;
              rgb[j++] = px[i + (bgra ? 2 : 0)];
              rgb[j++] = px[i + 1];
              rgb[j++] = px[i + (bgra ? 0 : 2)];
            }
          buf.unmap();
          await window.save(rgb.toBase64());
        }
      }
      await dev.queue.onSubmittedWorkDone();
      buf?.destroy();
      return { times, blocks: window.blocks, ...graph.stats(), ...window.widmoProbe.stats };
    },
    { w, h, count },
  );
  const { times, ...meta } = result;
  console.error(JSON.stringify({ chrome: browser.version(), ...meta }));
  assert.equal(meta.blocks, count);
  assert.equal(meta.tick, count);
  assert.equal(meta.width, w);
  assert.equal(meta.height, h);
  assert.equal(meta.fallback, false);
  if (times.length) console.log(times.join("\n"));
} finally {
  await browser.close();
}
