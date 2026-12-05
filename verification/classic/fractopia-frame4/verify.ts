import { chromium } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { importMilk } from "../../../packages/widmo/src/import-milk";
import trace from "./trace.json";

const [path, preview] = process.argv.slice(2);
if (!path || !preview) throw new Error("Usage: bun verify.ts ORIGINAL.milk PREVIEW_URL");
const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const original = await readFile(path);
if (hash(original) !== trace.presetSha256) throw new Error("Unexpected original preset bytes");
const preset = importMilk(original.toString("utf8"));
if (preset.kind !== "graph" || !preset.scene.input)
  throw new Error("Expected a programmable preset");
const warp = preset.scene.stages.find((stage) => stage.target === "target:warp");
if (!warp) throw new Error("Missing warp stage");
const { width, height, frame } = trace;
const uniforms = new Float32Array(4);
const storage = new Float32Array(preset.scene.input.storageFloats);
for (let i = 0; i < frame; i++) preset.scene.input.fill(i, width, height, uniforms, storage);
const textures = await Promise.all(
  (["history", "blur2", "blur3"] as const).map(async (name) => {
    const reference = trace.inputs[name];
    const data = gunzipSync(
      await readFile(new URL("./inputs/" + name + ".rgba.gz", import.meta.url)),
    );
    if (data.length !== reference.width * reference.height * 4 || hash(data) !== reference.sha256)
      throw new Error("Native texture differs: " + name);
    return { width: reference.width, height: reference.height, bytes: data.toString("base64") };
  }),
);

const observe = (source: string, pattern: RegExp, replacement: string) => {
  if (!pattern.test(source)) throw new Error("Missing warp observation point: " + pattern.source);
  return source.replace(pattern, replacement);
};
const green = observe(warp.code, /m_ret\.y = sampleFC[^;]+;/, "$&\nlet green=m_ret.y;");
const blue = observe(green, /m_ret\.z = sampleFW[^;]+;/, "$&\nlet blue=m_ret.z;");
const sampled = observe(blue, /return vec4f\(m_ret,1\.\);/, "return vec4f(m_uv,green,blue);");
// The final blue value before RGBA8 conversion, beside the blue main-texture sample.
const finalBlue = observe(blue, /return vec4f\(m_ret,1\.\);/, "return vec4f(m_ret.z,blue,0.,0.);");

const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu"] });
try {
  const page = await browser.newPage();
  await page.goto(preview);
  const hashes = await page.evaluate(
    async (args) => {
      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter || adapter.info.isFallbackAdapter) throw new Error("A hardware GPU is required");
      const device = await adapter.requestDevice();
      const decode = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
      const buffer = (bytes: Uint8Array<ArrayBuffer>, usage: GPUBufferUsageFlags) => {
        const buffer = device.createBuffer({
          size: bytes.length,
          usage: usage | GPUBufferUsage.COPY_DST,
        });
        device.queue.writeBuffer(buffer, 0, bytes);
        return { buffer };
      };
      const visibility = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
      const layout = device.createBindGroupLayout({
        entries: [
          { binding: 0, visibility, buffer: { type: "uniform" } },
          { binding: 3, visibility, buffer: { type: "read-only-storage" } },
          ...[2, 4, 5].map((binding) => ({ binding, visibility, texture: {} })),
          ...[1, 7, 8, 9].map((binding) => ({ binding, visibility, sampler: {} })),
        ],
      });
      try {
        device.pushErrorScope("validation");
        const images = args.textures.map(({ width, height, bytes }) => {
          const size = [width, height];
          const texture = device.createTexture({
            size,
            format: "rgba8unorm",
            usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING,
          });
          device.queue.writeTexture({ texture }, decode(bytes), { bytesPerRow: width * 4 }, size);
          return texture.createView();
        });
        const sampler = (mode: GPUAddressMode) =>
          device.createSampler({
            minFilter: "linear",
            magFilter: "linear",
            addressModeU: mode,
            addressModeV: mode,
          });
        const clamp = sampler("clamp-to-edge");
        const group = device.createBindGroup({
          layout,
          entries: [
            { binding: 0, resource: buffer(decode(args.uniforms), GPUBufferUsage.UNIFORM) },
            { binding: 3, resource: buffer(decode(args.storage), GPUBufferUsage.STORAGE) },
            ...[2, 4, 5].map((binding, index) => ({ binding, resource: images[index]! })),
            ...[1, 7, 8].map((binding) => ({ binding, resource: clamp })),
            { binding: 9, resource: sampler("repeat") },
          ],
        });
        const digests = [];
        for (const [format, code] of [
          ["rgba8unorm", args.ordinary],
          ["rgba32float", args.sampled],
          ["rgba32float", args.finalBlue],
        ] as const) {
          const module = device.createShaderModule({ code });
          const pipeline = await device.createRenderPipelineAsync({
            layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
            vertex: { module, entryPoint: "vertex" },
            fragment: { module, entryPoint: "fragment", targets: [{ format }] },
          });
          const size = [args.width, args.height];
          const target = device.createTexture({
            size,
            format,
            usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
          });
          const bytesPerRow = args.width * (format === "rgba32float" ? 16 : 4);
          const readback = device.createBuffer({
            size: args.height * bytesPerRow,
            usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
          });
          const encoder = device.createCommandEncoder();
          const pass = encoder.beginRenderPass({
            colorAttachments: [
              {
                view: target.createView(),
                loadOp: "clear",
                storeOp: "store",
                clearValue: [0, 0, 0, 1],
              },
            ],
          });
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, group);
          pass.draw(args.count);
          pass.end();
          encoder.copyTextureToBuffer({ texture: target }, { buffer: readback, bytesPerRow }, size);
          device.queue.submit([encoder.finish()]);
          await readback.mapAsync(GPUMapMode.READ);
          const digest = await crypto.subtle.digest("SHA-256", readback.getMappedRange());
          digests.push(
            Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join(""),
          );
          readback.destroy();
          target.destroy();
        }
        const error = await device.popErrorScope();
        if (error) throw new Error(error.message);
        return digests;
      } finally {
        device.destroy();
      }
    },
    {
      ordinary: warp.code,
      sampled,
      finalBlue,
      textures,
      count: typeof warp.vertices === "number" ? warp.vertices : warp.vertices(width),
      width,
      height,
      storage: Buffer.from(storage.buffer).toString("base64"),
      uniforms: Buffer.from(uniforms.buffer).toString("base64"),
    },
  );
  const references = [trace.warpSha256, trace.uvAndSamplesSha256, trace.finalBlueSha256];
  const names = ["warp", "UV and main samples", "final blue and blue sample"];
  for (const [index, reference] of references.entries()) {
    if (hashes[index] !== reference)
      throw new Error("Frame-4 " + names[index] + " differed: " + hashes[index]);
  }
  console.log(
    "Frame 4 matched projectM in every RGBA byte, both UV components, both main texture samples and every final blue float.",
  );
} finally {
  await browser.close();
}
