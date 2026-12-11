// Runs each of Widmo's blur stages on projectM's own input for that pass and counts the stored
// values that differ from projectM's.
//
//   bun passes.ts ORIGINAL.milk CAPTURE_DIRECTORY
//
// CAPTURE_DIRECTORY holds what a reference built with WIDMO_BLUR_PROBE=1 and
// WIDMO_BLUR_SOURCE_PROBE=1 writes when WIDMO_BLUR_CAPTURE names it: native-FRAME-source, the
// 640x400 image the first pass read, and native-FRAME-PASS, each pass's RGBA8 texels.
import { chromium } from "@playwright/test";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { importMilk } from "../../../packages/widmo/src/import-milk";

const [original, captureDir] = process.argv.slice(2);
if (!original || !captureDir)
  throw new Error("Usage: bun passes.ts ORIGINAL.milk CAPTURE_DIRECTORY");
const preset = importMilk(await readFile(original, "utf8"));
if (preset.kind !== "graph") throw new Error("Expected a programmable render graph");
const canvas: [number, number] = [640, 400];
const targets = ["horizontal1", "blur1", "horizontal2", "blur2", "horizontal3", "blur3"];
const frames: number[] = [];
while (existsSync(join(captureDir, `native-${frames.length}-0`))) frames.push(frames.length);

// projectM's main image has its rows the other way from its blur textures.
const reversedRows = (bytes: Buffer, [width, height]: [number, number]) => {
  const out = Buffer.alloc(bytes.length);
  for (let y = 0; y < height; y++)
    bytes.copy(out, (height - 1 - y) * width * 4, y * width * 4, (y + 1) * width * 4);
  return out;
};

const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu"] });
try {
  const page = await browser.newPage();
  // WebGPU needs a secure context, and this page needs nothing else.
  await page.route("https://probe.test/", (route) =>
    route.fulfill({ body: "<html></html>", contentType: "text/html" }),
  );
  await page.goto("https://probe.test/");
  let source = canvas;
  for (const [index, target] of targets.entries()) {
    const stage = preset.scene.stages.find((entry) => entry.target === "target:" + target);
    if (!stage?.dimensions || !existsSync(join(captureDir, `native-0-${index}`))) break;
    const src = source;
    const dst: [number, number] = [...stage.dimensions(...canvas)];
    source = dst;
    const runner = await page.evaluateHandle(
      async ({ code, vertices, src, dst }) => {
        const adapter = await navigator.gpu.requestAdapter();
        if (!adapter || adapter.info.isFallbackAdapter)
          throw new Error("A hardware GPU is required");
        const device = await adapter.requestDevice();
        device.pushErrorScope("validation");
        const module = device.createShaderModule({ code });
        const pipeline = await device.createRenderPipelineAsync({
          layout: "auto",
          vertex: { module, entryPoint: "vertex" },
          fragment: { module, entryPoint: "fragment", targets: [{ format: "rgba8unorm" }] },
        });
        const error = await device.popErrorScope();
        if (error) throw new Error(error.message);
        const input = device.createTexture({
          size: src,
          format: "rgba8unorm",
          usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING,
        });
        const output = device.createTexture({
          size: dst,
          format: "rgba8unorm",
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
        });
        const view = output.createView();
        const group = device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            {
              binding: 1,
              resource: device.createSampler({ minFilter: "linear", magFilter: "linear" }),
            },
            { binding: 2, resource: input.createView() },
          ],
        });
        const stride = Math.ceil((dst[0] * 4) / 256) * 256;
        const readback = device.createBuffer({
          size: stride * dst[1],
          usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
        });
        const decode = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
        return {
          async differing(sourceBytes: string, expectedBytes: string) {
            const expected = decode(expectedBytes);
            device.queue.writeTexture(
              { texture: input },
              decode(sourceBytes),
              { bytesPerRow: src[0] * 4 },
              src,
            );
            const encoder = device.createCommandEncoder();
            const pass = encoder.beginRenderPass({
              colorAttachments: [
                { view, loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 1] },
              ],
            });
            pass.setPipeline(pipeline);
            pass.setBindGroup(0, group);
            pass.draw(vertices);
            pass.end();
            encoder.copyTextureToBuffer(
              { texture: output },
              { buffer: readback, bytesPerRow: stride },
              dst,
            );
            device.queue.submit([encoder.finish()]);
            await readback.mapAsync(GPUMapMode.READ);
            const actual = new Uint8Array(readback.getMappedRange());
            const found: [number, number, number, number, number][] = [];
            for (let y = 0; y < dst[1]; y++)
              for (let x = 0; x < dst[0]; x++)
                for (let c = 0; c < 3; c++) {
                  const widmo = actual[y * stride + x * 4 + c]!;
                  const native = expected[(y * dst[0] + x) * 4 + c]!;
                  if (widmo !== native) found.push([x, y, c, native, widmo]);
                }
            readback.unmap();
            return found;
          },
        };
      },
      { code: stage.code, vertices: stage.vertices ?? 3, src, dst },
    );
    let differing = 0;
    const examples: string[] = [];
    for (const frame of frames) {
      const input = index
        ? await readFile(join(captureDir, `native-${frame}-${index - 1}`))
        : reversedRows(await readFile(join(captureDir, `native-${frame}-source`)), canvas);
      const expected = await readFile(join(captureDir, `native-${frame}-${index}`));
      const found = await runner.evaluate(
        (run, [sourceBytes, expectedBytes]) => run.differing(sourceBytes, expectedBytes),
        [input.toString("base64"), expected.toString("base64")] as const,
      );
      differing += found.length;
      for (const [x, y, c, native, widmo] of found.slice(0, 4 - examples.length))
        examples.push(
          `frame ${frame + 1} (${x}, ${y}) ${"rgb"[c]}: projectM ${native}, Widmo ${widmo}`,
        );
    }
    console.log(
      `pass ${index} (${target}, ${dst.join("x")}): ${differing} of ${frames.length * dst[0] * dst[1] * 3} values differ` +
        (examples.length ? "; " + examples.join("; ") : ""),
    );
  }
} finally {
  await browser.close();
}
