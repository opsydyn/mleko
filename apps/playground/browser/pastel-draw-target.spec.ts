import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import captures from "../../../verification/classic/pastel-draw-target/captures.json" with { type: "json" };

const vertices = gunzipSync(
  readFileSync(
    new URL("../../../verification/classic/pastel-draw-target/vertices.f32.gz", import.meta.url),
  ),
);
for (const [index, capture] of captures.entries()) {
  test("matches projectM waveform colors and blends on the " + capture.target, async ({ page }) => {
    await page.goto("/?probe&clock=manual");
    const stride = 1023 * 6 * Float32Array.BYTES_PER_ELEMENT;
    const buffers = Array.from({ length: 4 }, (_, copy) => {
      const start = (4 * index + copy) * stride;
      return vertices.subarray(start, start + stride).toString("base64");
    });
    const observed = await page.evaluate(
      async ({ buffers, target }) => {
        const device = await (await navigator.gpu.requestAdapter())!.requestDevice();
        try {
          const windowTarget = target === "window";
          const shader = device.createShaderModule({
            code: `
          struct Point { @builtin(position) pos: vec4f, @location(0) color: vec4f }
          @vertex fn vertex(@location(0) xy: vec2f, @location(1) color: vec4f) -> Point {
            return Point(vec4f(xy.x, ${windowTarget ? "-xy.y" : "xy.y"}, 0, 1), color);
          }
          @fragment fn color(p: Point) -> @location(0) vec4f { return p.color; }
          @fragment fn white() -> @location(0) vec4f { return vec4f(1); }`,
          });
          const streams = buffers.map((encoded) => {
            const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
            const buffer = device.createBuffer({
              size: bytes.length,
              usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
            });
            device.queue.writeBuffer(buffer, 0, bytes);
            return buffer;
          });
          const width = 640,
            height = 400,
            rowBytes = width * 4;
          const texture = device.createTexture({
            size: [width, height],
            format: "rgba8unorm",
            usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
          });
          const readback = device.createBuffer({
            size: rowBytes * height,
            usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
          });
          const results: Record<string, string[]> = {};
          for (const mode of ["white", "replace", "single", "normal"]) {
            const blended = mode === "single" || mode === "normal";
            const component: GPUBlendComponent = { srcFactor: "src-alpha", dstFactor: "one" };
            const pipeline = await device.createRenderPipelineAsync({
              layout: "auto",
              vertex: {
                module: shader,
                entryPoint: "vertex",
                buffers: [
                  {
                    arrayStride: 24,
                    attributes: [
                      { shaderLocation: 0, offset: 0, format: "float32x2" },
                      { shaderLocation: 1, offset: 8, format: "float32x4" },
                    ],
                  },
                ],
              },
              fragment: {
                module: shader,
                entryPoint: mode === "white" ? "white" : "color",
                targets: [
                  {
                    format: "rgba8unorm",
                    ...(blended ? { blend: { color: component, alpha: component } } : {}),
                  },
                ],
              },
              primitive: { topology: "line-strip" },
            });
            const hashes: string[] = [];
            for (const [copy, stream] of streams.entries()) {
              const commands = device.createCommandEncoder();
              const pass = commands.beginRenderPass({
                colorAttachments: [
                  {
                    view: texture.createView(),
                    loadOp: mode === "normal" && copy > 0 ? "load" : "clear",
                    clearValue: [0, 0, 0, 1],
                    storeOp: "store",
                  },
                ],
              });
              pass.setPipeline(pipeline);
              pass.setVertexBuffer(0, stream);
              pass.draw(1023);
              pass.end();
              commands.copyTextureToBuffer(
                { texture },
                { buffer: readback, bytesPerRow: rowBytes },
                [width, height],
              );
              device.queue.submit([commands.finish()]);
              await readback.mapAsync(GPUMapMode.READ);
              const pixels = new Uint8Array(readback.getMappedRange());
              const nativeOrder = new Uint8Array(pixels.length);
              for (let y = 0; y < height; y++) {
                const src = (windowTarget ? height - 1 - y : y) * rowBytes;
                nativeOrder.set(pixels.subarray(src, src + rowBytes), y * rowBytes);
              }
              readback.unmap();
              const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", nativeOrder));
              hashes.push(Array.from(hash, (v) => v.toString(16).padStart(2, "0")).join(""));
            }
            results[mode] = hashes;
          }
          return results;
        } finally {
          device.destroy();
        }
      },
      { buffers, target: capture.target },
    );
    expect(observed).toEqual(capture.rgbaSha256);
  });
}
