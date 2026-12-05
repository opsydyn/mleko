import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { expect, test } from "@playwright/test";
import { geometryStage } from "../../../packages/widmo/src/legacy-gpu";
import orientationEdges from "../../../verification/classic/custom-wave-orientation/regression-edges.json" with { type: "json" };
import regressionEdges from "../../../verification/classic/segment-842/edges.json" with { type: "json" };

test("covers the native cells on isolated thick custom-wave segments", async ({ page }) => {
  const edges: typeof regressionEdges =
    process.env.WIDMO_FULL_EDGE_SWEEP === "1"
      ? [
          "../../../verification/classic/segment-842/native-edges.json.gz",
          "../../../verification/classic/custom-wave-orientation/held-out-edges.json.gz",
        ].flatMap(
          (path) =>
            JSON.parse(
              gunzipSync(readFileSync(new URL(path, import.meta.url))).toString("utf8"),
            ) as typeof regressionEdges,
        )
      : [...regressionEdges, ...orientationEdges];
  test.setTimeout(90_000);
  await page.goto("/?probe&clock=manual");
  const code = geometryStage(0, 4, "line-strip", true, "custom", 4).code;
  const masks = await page.evaluate(
    async ({ code, edges }) => {
      const device = await (await navigator.gpu.requestAdapter())!.requestDevice();
      try {
        const module = device.createShaderModule({ code });
        const pipeline = await device.createRenderPipelineAsync({
          layout: "auto",
          vertex: { module, entryPoint: "vertex" },
          fragment: { module, entryPoint: "fragment", targets: [{ format: "rgba8unorm" }] },
          primitive: { topology: "line-strip" },
        });
        const buffer = (size: number, usage: number) => device.createBuffer({ size, usage });
        const params = buffer(16, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
        device.queue.writeBuffer(params, 0, new Float32Array([640, 400, 0, 0]));
        const data = buffer(132, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
        const group = device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: params } },
            { binding: 3, resource: { buffer: data } },
          ],
        });
        const target = device.createTexture({
          size: [640, 400],
          format: "rgba8unorm",
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
        });
        const read = buffer(640 * 400 * 4, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
        const masks: number[][] = [];
        for (const edge of edges) {
          const dataValues = new Float32Array(33);
          dataValues.set(edge.points.flatMap(([x, y]) => [x!, y!, 1, 1, 1, 1]));
          dataValues[32] = 1;
          device.queue.writeBuffer(data, 0, dataValues);
          const encoder = device.createCommandEncoder();
          const pass = encoder.beginRenderPass({
            colorAttachments: [
              {
                view: target.createView(),
                loadOp: "clear",
                clearValue: [0, 0, 0, 0],
                storeOp: "store",
              },
            ],
          });
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, group);
          pass.draw(2, 1, 2 + (edge.segment % 2), edge.copy);
          pass.end();
          encoder.copyTextureToBuffer(
            { texture: target },
            { buffer: read, bytesPerRow: 2560 },
            [640, 400],
          );
          device.queue.submit([encoder.finish()]);
          await read.mapAsync(GPUMapMode.READ);
          const bytes = new Uint8Array(read.getMappedRange());
          const cells: number[] = [];
          for (let i = 0; i < bytes.length; i += 4)
            if (bytes[i]) cells.push((399 - Math.floor(i / 2560)) * 640 + ((i / 4) % 640));
          masks.push(cells.sort((a, b) => a - b));
          read.unmap();
        }
        return masks;
      } finally {
        device.destroy();
      }
    },
    { code, edges },
  );
  for (const [i, cells] of masks.entries()) {
    const edge = edges[i]!;
    const label = `frame ${edge.frame}, copy ${edge.copy}, segment ${edge.segment}`;
    expect.soft(cells.length, label).toBe(edge.pixels);
    expect
      .soft(createHash("sha256").update(JSON.stringify(cells)).digest("hex"), label)
      .toBe(edge.digest);
  }
});
