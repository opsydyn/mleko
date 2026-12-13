import { chromium } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { importMilk } from "../../../packages/mleko/src/import-milk";
import trace from "./trace.json";

const [original, captureDir, preview] = process.argv.slice(2);
if (!original || !captureDir || !preview)
  throw new Error("Usage: bun verify.ts ORIGINAL.milk CAPTURE_DIRECTORY PREVIEW_URL");
const bytes = await readFile(original);
const digest = createHash("sha256").update(bytes).digest("hex");
const reference = Object.values(trace.cases).find((entry) => entry.sha256 === digest);
if (!reference) throw new Error("Unknown preset SHA-256: " + digest);
const preset = importMilk(bytes.toString("utf8"));
if (preset.kind !== "graph") throw new Error("Expected a programmable render graph");

const attachments = [];
const captureHash = createHash("sha256");
for (let frame = 0; frame < trace.framesPerPreset; frame++) {
  const passes = await Promise.all(
    [1, 2, 3, 4, 5].map((pass) => readFile(join(captureDir, `native-${frame}-${pass}`))),
  );
  for (const pass of passes) captureHash.update(pass);
  attachments.push(passes);
}
if (captureHash.digest("hex") !== reference.captureSha256)
  throw new Error("Unexpected native attachment bytes for " + reference.original);

const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu"] });
try {
  const page = await browser.newPage();
  await page.goto(preview);
  const targets = ["blur1", ...trace.passes];
  for (let index = 1; index < targets.length; index++) {
    const stageFor = (target: string) =>
      preset.scene.stages.find((stage) => stage.target === "target:" + target);
    const source = stageFor(targets[index - 1]!);
    const stage = stageFor(targets[index]!);
    if (!stage?.dimensions || !source?.dimensions)
      throw new Error("Missing blur pass geometry for " + targets[index]);
    const [width, height] = trace.canvas;
    const src: [number, number] = [...source.dimensions(width!, height!)];
    const dst: [number, number] = [...stage.dimensions(width!, height!)];
    const runner = await page.evaluateHandle(
      async ({ code, src, dst }) => {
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
        const sampler = device.createSampler({ minFilter: "linear", magFilter: "linear" });
        const group = device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 1, resource: sampler },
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
          async compare(source: string, expected: string) {
            const bytes = decode(source);
            const reference = decode(expected);
            if (bytes.length !== src[0] * src[1] * 4 || reference.length !== dst[0] * dst[1] * 4)
              throw new Error("Attachment size differs from graph dimensions");
            device.queue.writeTexture({ texture: input }, bytes, { bytesPerRow: src[0] * 4 }, src);
            const encoder = device.createCommandEncoder();
            const pass = encoder.beginRenderPass({
              colorAttachments: [
                { view, loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 1] },
              ],
            });
            pass.setPipeline(pipeline);
            pass.setBindGroup(0, group);
            pass.draw(3);
            pass.end();
            encoder.copyTextureToBuffer(
              { texture: output },
              { buffer: readback, bytesPerRow: stride },
              dst,
            );
            device.queue.submit([encoder.finish()]);
            await readback.mapAsync(GPUMapMode.READ);
            try {
              const actual = new Uint8Array(readback.getMappedRange());
              for (let y = 0; y < dst[1]; y++) {
                for (let b = 0; b < dst[0] * 4; b++) {
                  const native = reference[y * dst[0] * 4 + b];
                  const web = actual[y * stride + b];
                  if (web !== native)
                    return { x: Math.floor(b / 4), y, channel: "RGBA"[b % 4], native, web };
                }
              }
            } finally {
              readback.unmap();
            }
          },
          async close() {
            const error = await device.popErrorScope();
            device.destroy();
            if (error) throw new Error(error.message);
          },
        };
      },
      { code: stage.code, src, dst },
    );
    try {
      for (const [frame, passes] of attachments.entries()) {
        const mismatch = await runner.evaluate(
          (renderer, pair) => renderer.compare(pair[0], pair[1]),
          [passes[index - 1]!.toString("base64"), passes[index]!.toString("base64")] as const,
        );
        if (mismatch)
          throw new Error(`${targets[index]} frame ${frame + 1}: ${JSON.stringify(mismatch)}`);
      }
    } finally {
      await runner.evaluate((renderer) => renderer.close());
      await runner.dispose();
    }
    console.log(
      `${reference.original}: ${targets[index]} matched all ${attachments.length} frames`,
    );
  }
} finally {
  await browser.close();
}
