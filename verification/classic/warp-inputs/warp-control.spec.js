import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import {
  imageStage,
  warpVertexStart,
  warpVertexStride,
} from "../../../packages/mleko/src/legacy-gpu";
import { importMilk } from "../../../packages/mleko/src/import-milk";
const root = process.env.WARP_STUDY,
  output = join(root, process.env.WARP_RESULT);
mkdirSync(output, { recursive: true });
const template = imageStage("warp", undefined, false, [], []).code;
const math = template
  .slice(0, template.indexOf("@fragment"))
  .replace("@vertex fn vertex(@builtin(vertex_index) id:u32)", "fn meshVertex(id:u32)");
const indices = `let offsets=array<vec2u,6>(vec2u(0,0),vec2u(1,0),vec2u(0,1),vec2u(1,0),vec2u(0,1),vec2u(1,1));
let cell=id/6u;let index=vec2u(cell%32u,cell/32u)+offsets[id%6u];`;
const own = math + `@vertex fn vertex(@builtin(vertex_index) id:u32)->V{return meshVertex(id);}`;
const native =
  math +
  `@group(0) @binding(4) var<storage,read> coords:array<vec4f>;
@vertex fn vertex(@builtin(vertex_index) id:u32)->V{` +
  indices +
  `
 let uv=vec2f(index)/vec2f(32,24);return V(vec4f(uv*2.-1.,0,1),coords[index.y*33u+index.x].xy,uv);}`;
const sample = `@fragment fn fragment(v:V)->@location(0) vec4f{return textureSample(mainImage,linearSampler,v.uv);}`;
const compute =
  math +
  `@group(0) @binding(4) var<storage,read_write> result:array<vec2f>;
@compute @workgroup_size(64) fn collect(@builtin(global_invocation_id) gid:vec3u){
 let n=gid.x;if(n>=825u){return;}let x=n%33u;let y=n/33u;let c=min(x,31u)+32u*min(y,23u);
 let corner=select(select(0u,1u,x==32u),select(2u,5u,x==32u),y==24u);result[n]=meshVertex(6u*c+corner).uv;}`;
for (const j of JSON.parse(readFileSync(join(root, "jobs.json")))) {
  test(j.name, async ({ page }) => {
    const d = join(root, "native", j.sha256),
      read = (n) => readFileSync(join(d, n));
    const input = read("input.rgba");
    expect(input.equals(read("motion.rgba"))).toBe(true);
    const source = readFileSync(j.file);
    expect(createHash("sha256").update(source).digest("hex")).toBe(j.sha256);
    const { scene } = importMilk(source.toString("utf8"));
    const uniforms = new Float32Array(4),
      data = new Float32Array(scene.input.storageFloats);
    for (let tick = 0; tick < j.frame; tick++) scene.input.fill(tick, 640, 400, uniforms, data);
    const readFloats = (n) => {
      const b = read(n);
      return new Float32Array(b.buffer, b.byteOffset, b.length / 4);
    };
    const mesh = readFloats("mesh.f32");
    const fields = {};
    for (const [name, index, get] of [
      ["zoom", 4, (n) => data[n]],
      [
        "exponent",
        null,
        (n, i) =>
          Math.abs(data[n + 1] - Math.fround(Math.pow(mesh[i * 14 + 5], mesh[i * 14 + 2] * 2 - 1))),
      ],
      ["cx", 8, (n) => data[n + 2]],
      ["cy", 9, (n) => data[n + 3]],
      ["dx", 10, (n) => data[n + 11]],
      ["dy", 11, (n) => data[n + 12]],
    ]) {
      const err = [];
      for (let i = 0; i < 825; i++) {
        const v = get(warpVertexStart + i * warpVertexStride, i);
        err.push(index === null ? v : Math.abs(v - mesh[i * 14 + index]));
      }
      fields[name] = { max: Math.max(...err), count: err.filter((e) => e > 0.00001).length };
    }
    await page.goto("/");
    const stats = await page.evaluate(
      async (args) => {
        const adapter = await navigator.gpu.requestAdapter();
        if (!adapter || adapter.info.isFallbackAdapter) throw Error("hardware required");
        const dev = await adapter.requestDevice();
        const decode = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
        const buffer = (bytes, usage) => {
          const b = dev.createBuffer({
            size: bytes.byteLength,
            usage: usage | GPUBufferUsage.COPY_DST,
          });
          dev.queue.writeBuffer(b, 0, bytes);
          return b;
        };
        const u = buffer(decode(args.u), GPUBufferUsage.UNIFORM),
          data = buffer(decode(args.data), GPUBufferUsage.STORAGE),
          coords = buffer(decode(args.uv), GPUBufferUsage.STORAGE);
        const tex = dev.createTexture({
          size: [640, 400],
          format: "rgba8unorm",
          usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING,
        });
        dev.queue.writeTexture(
          { texture: tex },
          decode(args.input),
          { bytesPerRow: 2560 },
          [640, 400],
        );
        const sampler = dev.createSampler({
          minFilter: "linear",
          magFilter: "linear",
          addressModeU: args.mode,
          addressModeV: args.mode,
        });
        const ref = decode(args.ref);
        const stats = {};
        const entry = (binding, buf) => ({ binding, resource: { buffer: buf } });
        const module = (code) => dev.createShaderModule({ code });
        const readback = (size) =>
          dev.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
        for (const [name, code] of [
          ["ownUV", args.own],
          ["nativeUV", args.native],
        ]) {
          const sh = module(code);
          const pipeline = await dev.createRenderPipelineAsync({
            layout: "auto",
            vertex: { module: sh },
            fragment: { module: sh, targets: [{ format: "rgba8unorm" }] },
          });
          const binds = [
            { binding: 1, resource: sampler },
            { binding: 2, resource: tex.createView() },
            ...(name === "ownUV" ? [entry(0, u), entry(3, data)] : [entry(4, coords)]),
          ];
          const group = dev.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: binds,
          });
          const target = dev.createTexture({
            size: [640, 400],
            format: "rgba8unorm",
            usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
          });
          const enc = dev.createCommandEncoder(),
            r = enc.beginRenderPass({
              colorAttachments: [{ view: target.createView(), loadOp: "clear", storeOp: "store" }],
            });
          r.setPipeline(pipeline);
          r.setBindGroup(0, group);
          r.draw(32 * 24 * 6);
          r.end();
          const dst = readback(ref.length);
          enc.copyTextureToBuffer(
            { texture: target },
            { buffer: dst, bytesPerRow: 2560 },
            [640, 400],
          );
          dev.queue.submit([enc.finish()]);
          await dst.mapAsync(GPUMapMode.READ);
          const pixels = new Uint8Array(dst.getMappedRange());
          let sum = 0,
            out = 0,
            max = 0,
            alpha = 0;
          for (let i = 0; i < ref.length; i += 4) {
            let peak = 0;
            const p = (399 - Math.floor(i / 2560)) * 2560 + (i % 2560);
            for (let c = 0; c < 3; c++) {
              const e = Math.abs(pixels[p + c] - ref[i + c]);
              sum += e;
              peak = Math.max(peak, e);
            }
            if (peak > 16) out++;
            max = Math.max(max, peak);
            if (pixels[p + 3] !== ref[i + 3]) alpha++;
          }
          stats[name] = { mae: sum / 768000, out, max, alpha };
          dst.unmap();
          dst.destroy();
          target.destroy();
        }
        const pipe = await dev.createComputePipelineAsync({
            layout: "auto",
            compute: { module: module(args.compute) },
          }),
          size = 825 * 8;
        const result = dev.createBuffer({
          size,
          usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.STORAGE,
        });
        const e = dev.createCommandEncoder(),
          pass = e.beginComputePass();
        pass.setPipeline(pipe);
        pass.setBindGroup(
          0,
          dev.createBindGroup({
            layout: pipe.getBindGroupLayout(0),
            entries: [entry(0, u), entry(3, data), entry(4, result)],
          }),
        );
        pass.dispatchWorkgroups(13);
        pass.end();
        const dst = readback(size);
        e.copyBufferToBuffer(result, 0, dst, 0, size);
        dev.queue.submit([e.finish()]);
        await dst.mapAsync(GPUMapMode.READ);
        const actual = new Float32Array(dst.getMappedRange()),
          expected = new Float32Array(decode(args.uv).buffer),
          errors = [];
        let nonfinite = 0;
        for (let i = 0; i < 825; i++) {
          const error = Math.hypot(
            (actual[2 * i] - expected[4 * i]) * 640,
            (actual[2 * i + 1] - expected[4 * i + 1]) * 400,
          );
          if (Number.isFinite(error)) errors.push(error);
          else nonfinite++;
        }
        errors.sort((a, b) => a - b);
        stats.mesh = {
          max: errors.at(-1),
          median: errors[Math.floor(errors.length / 2)],
          overOne: errors.filter((e) => e > 1).length,
          nonfinite,
        };
        dev.destroy();
        return stats;
      },
      {
        own: own + sample,
        native: native + sample,
        compute,
        data: Buffer.from(data.buffer).toString("base64"),
        u: Buffer.from(uniforms.buffer).toString("base64"),
        uv: read("uv.f32").toString("base64"),
        mode: read("repeat.i32").readInt32LE() ? "repeat" : "clamp-to-edge",
        input: input.toString("base64"),
        ref: read("sample.rgba").toString("base64"),
      },
    );
    expect(stats.mesh.nonfinite).toBe(0);
    expect(stats.nativeUV.max).toBeLessThanOrEqual(1);
    writeFileSync(
      join(output, j.sha256 + ".json"),
      JSON.stringify({ name: j.name, frame: j.frame, sha256: j.sha256, ...stats, fields }),
    );
  });
}
