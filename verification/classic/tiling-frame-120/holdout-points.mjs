import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createRequire } from "node:module";
const [repo, out] = process.argv.slice(2);
const { chromium } = createRequire(path.resolve(repo, "apps/playground/package.json"))(
  "@playwright/test",
);
async function render({ code, frames }) {
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter || adapter.info.isFallbackAdapter) throw Error("Hardware WebGPU required");
  const device = await adapter.requestDevice();
  const oldSignature = "@vertex fn vertex(@builtin(vertex_index) id:u32)";
  if (!code.includes(oldSignature)) throw Error("Unexpected warp vertex entry");
  const shader =
    code.replace(oldSignature, "fn renderedVertex(id:u32)") +
    `
 struct MeshPoint { @builtin(position) pos:vec4f, @location(0) uv:vec2f }
 @vertex fn vertexProbe(@builtin(vertex_index) i:u32)->MeshPoint {
   let x=i%33u; let y=i/33u;
   let cell=min(x,31u)+32u*min(y,23u);
   let corner=select(select(0u,1u,x==32u),select(2u,5u,x==32u),y==24u);
   let v=renderedVertex(cell*6u+corner);
   let ndc=(vec2f(f32(x),f32(y))+.5)/vec2f(33,25)*vec2f(2,-2)+vec2f(-1,1);
   return MeshPoint(vec4f(ndc,0,1),v.uv);
 }
 @fragment fn fragmentProbe(i:MeshPoint)->@location(0) vec4f {return vec4f(i.uv,0,1);}
 `;
  const module = device.createShaderModule({ code: shader });
  const diagnostics = await module.getCompilationInfo();
  for (const m of diagnostics.messages) if (m.type === "error") throw Error(m.message);
  const pipe = await device.createRenderPipelineAsync({
    layout: "auto",
    vertex: { module, entryPoint: "vertexProbe" },
    primitive: { topology: "point-list" },
    fragment: { module, entryPoint: "fragmentProbe", targets: [{ format: "rgba32float" }] },
  });
  const result = [];
  function buf(bytes, flags) {
    const b = device.createBuffer({
      size: bytes.length * 4,
      usage: flags | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(b, 0, new Float32Array(bytes));
    return b;
  }
  for (const f of frames) {
    const data = buf(f.storage, GPUBufferUsage.STORAGE),
      u = buf(f.uniform, GPUBufferUsage.UNIFORM);
    const group = device.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: u } },
        { binding: 3, resource: { buffer: data } },
      ],
    });
    const image = device.createTexture({
      size: [33, 25],
      format: "rgba32float",
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });
    const read = device.createBuffer({
      size: 768 * 25,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    const enc = device.createCommandEncoder();
    const pass = enc.beginRenderPass({
      colorAttachments: [
        { view: image.createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] },
      ],
    });
    pass.setPipeline(pipe);
    pass.setBindGroup(0, group);
    pass.draw(825);
    pass.end();
    enc.copyTextureToBuffer({ texture: image }, { buffer: read, bytesPerRow: 768 }, [33, 25]);
    device.queue.submit([enc.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    const pixels = new Float32Array(read.getMappedRange()),
      values = [];
    for (let y = 0; y < 25; y++)
      for (let x = 0; x < 33; x++) {
        const i = y * 192 + x * 4;
        if (pixels[i + 3] !== 1) throw Error("Missing vertex " + x + "," + y);
        values.push(pixels[i], pixels[i + 1]);
      }
    read.unmap();
    u.destroy();
    data.destroy();
    image.destroy();
    read.destroy();
    result.push({ frame: f.frame, values });
  }
  device.destroy();
  return result;
}
(async () => {
  const server = http.createServer((_req, res) => res.end("<!doctype html>"));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  let browser;
  try {
    browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu"] });
    const page = await browser.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error" || msg.type() === "warning") console.error(msg.text());
    });
    await page.goto("http://127.0.0.1:" + server.address().port);
    for (const dir of fs
      .readdirSync(out)
      .filter((i) => i === "original" || /-(portrait|landscape)$/.test(i))) {
      const d = path.join(out, dir);
      const code = fs.readFileSync(path.join(d, "warp.wgsl"), "utf8");
      function floats(file) {
        const b = fs.readFileSync(path.join(d, file));
        return Array.from(new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4));
      }
      const frames = (dir === "original" ? [19, 23, 33, 50, 96] : [19, 23, 33]).map((frame) => ({
        frame,
        storage: floats(frame + "-storage.f32"),
        uniform: floats(frame + "-uniform.f32"),
      }));
      const result = await page.evaluate(render, { code, frames });
      fs.writeFileSync(path.join(d, "grid.json"), JSON.stringify(result));
    }
  } finally {
    if (browser) await browser.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
