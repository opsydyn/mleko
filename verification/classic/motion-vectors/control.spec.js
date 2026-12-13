import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { motionStage } from "../../../packages/mleko/src/legacy-gpu";
const jobs = JSON.parse(readFileSync(process.env.MOTION_JOBS, "utf8"));
for (const j of jobs)
  test(j.name, async ({ page }) => {
    const read = (n) => readFileSync(j.dir + "/" + n);
    const [params, ...rows] = read("lines.txt")
      .toString()
      .trim()
      .split("\n")
      .map((s) => s.trim().split(/\s+/).map(Number));
    const points = rows.flatMap((r) => [r[2], r[3], r[10], r[11], ...r.slice(6, 10)]);
    const sampled = Boolean(process.env.MOTION_SAMPLE_MAP);
    const map = read("map.bin");
    const flipped = Buffer.alloc(map.length);
    for (let row = 0; row < 400; row++) {
      map.copy(flipped, (399 - row) * 2560, row * 2560, (row + 1) * 2560);
    }
    const original = motionStage(0).code;
    const code = sampled
      ? original
      : original.replace(
          /let k=0u;[\s\S]*?let corners=/,
          `let i=grid*8u;let pos=(vec2f(data[i],data[i+1u])+1.)*.5;
 let delta=(vec2f(data[i+2u],data[i+3u])-vec2f(data[i],data[i+1u]))*.5;
 let color=vec4f(data[i+4u],data[i+5u],data[i+6u],data[i+7u]);let corners=`,
        );
    await page.goto("/");
    const result = await page.evaluate(
      async ({ code, points, bg, ref, map, params, sampled }) => {
        const a = await navigator.gpu.requestAdapter();
        if (!a || a.info.isFallbackAdapter) throw Error("hardware required");
        const d = await a.requestDevice();
        const shader = d.createShaderModule({ code });
        const blend = { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" };
        const pipe = await d.createRenderPipelineAsync({
          layout: "auto",
          vertex: { module: shader },
          fragment: {
            module: shader,
            targets: [{ format: "rgba8unorm", blend: { color: blend, alpha: blend } }],
          },
        });
        const tex = d.createTexture({
          size: [640, 400],
          format: "rgba8unorm",
          usage:
            GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC | GPUTextureUsage.RENDER_ATTACHMENT,
        });
        const decode = (s) => Uint8Array.from(atob(s), (v) => v.charCodeAt(0));
        d.queue.writeTexture({ texture: tex }, decode(bg), { bytesPerRow: 2560 }, [640, 400]);
        const buf = (data, usage) => {
          const b = d.createBuffer({
            size: data.byteLength,
            usage: usage | GPUBufferUsage.COPY_DST,
          });
          d.queue.writeBuffer(b, 0, data);
          return b;
        };
        const textures = [];
        if (sampled) {
          const motion = d.createTexture({
            size: [640, 400],
            format: "rg16float",
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
          });
          d.queue.writeTexture({ texture: motion }, decode(map), { bytesPerRow: 2560 }, [640, 400]);
          textures.push(
            { binding: 1, resource: d.createSampler({ minFilter: "linear", magFilter: "linear" }) },
            { binding: 2, resource: motion.createView() },
          );
        }
        const bindings = d.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: [
            ...textures,
            {
              binding: 0,
              resource: { buffer: buf(new Float32Array([640, 400, 0, 0]), GPUBufferUsage.UNIFORM) },
            },
            {
              binding: 3,
              resource: {
                buffer: buf(new Float32Array(sampled ? params : points), GPUBufferUsage.STORAGE),
              },
            },
          ],
        });
        const dest = d.createBuffer({
          size: 640 * 400 * 4,
          usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
        });
        const enc = d.createCommandEncoder(),
          p = enc.beginRenderPass({
            colorAttachments: [{ view: tex.createView(), loadOp: "load", storeOp: "store" }],
          });
        p.setPipeline(pipe);
        p.setBindGroup(0, bindings);
        p.draw(6, sampled ? 64 * 48 : points.length / 8);
        p.end();
        enc.copyTextureToBuffer({ texture: tex }, { buffer: dest, bytesPerRow: 2560 }, [640, 400]);
        d.queue.submit([enc.finish()]);
        await dest.mapAsync(GPUMapMode.READ);
        const actual = new Uint8Array(dest.getMappedRange()),
          native = decode(ref);
        let sum = 0,
          outliers = 0,
          alpha = 0;
        for (let i = 0; i < actual.length; i += 4) {
          let peak = 0;
          for (let k = 0; k < 3; k++) {
            const e = Math.abs(actual[i + k] - native[i + k]);
            sum += e;
            peak = Math.max(peak, e);
          }
          if (peak > 16) outliers++;
          alpha += Math.abs(actual[i + 3] - native[i + 3]);
        }
        const samples = [396, 397, 398].map((y) =>
          [2, 3, 4, 5].map((x) => actual[(640 * y + x) * 4 + 2]),
        );
        d.destroy();
        return {
          lines: points.length / 8,
          mae: sum / 768000,
          outliers,
          alphaMae: alpha / 256000,
          samples,
        };
      },
      {
        code,
        points,
        params,
        sampled,
        map: flipped.toString("base64"),
        bg: read("previous.rgba").toString("base64"),
        ref: read("motion.rgba").toString("base64"),
      },
    );
    writeFileSync(j.dir + "/" + process.env.MOTION_RESULT + ".json", JSON.stringify(result));
    expect(result.mae).toBeLessThan(0.1);
    expect(result.outliers).toBeLessThanOrEqual(16);
    if (j.name.endsWith("crystal glasses"))
      expect(
        result.samples
          .flat()
          .map((v, i) => Math.abs(v - [0, 57, 216, 0, 0, 198, 38, 0, 0, 0, 0, 0][i]))
          .every((e) => e <= 2),
      ).toBe(true);
  });
