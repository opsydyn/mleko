// Use the pinned music harness for preset loading, byte checks and fixture injection.
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../music-4.1.8/browser.mjs", import.meta.url), "utf8");
const runner = source
  .slice(0, source.indexOf("  await page.exposeFunction"))
  .replace(
    "await page.addInitScript(observeGpu);",
    `await page.addInitScript(observeGpu);
await page.addInitScript(()=>{
 const orig=GPUAdapter.prototype.requestDevice
 GPUAdapter.prototype.requestDevice=function(desc={}){
   if(this.features.has('timestamp-query'))desc={...desc,requiredFeatures:[...(desc.requiredFeatures??[]),'timestamp-query']}
   return orig.call(this,desc)
 }
});`,
  )
  .replace(
    "let src = body.toString();",
    `let src = body.toString();
 for(const [a,b] of Object.entries(changes)){
  assert.equal(src.split(a).length,2,a)
  src=src.replace(a,b)
 }`,
  );

const changes = {
  "t.fill(fe,h,g,u,d),n.queue.writeBuffer(p,0,u)":
    "t.fill(fe,h,g,u,d),window.filled=performance.now(),n.queue.writeBuffer(p,0,u)",
  "v.beginRenderPass({colorAttachments:":
    "v.beginRenderPass({...window.stamp?.(i,t,le.length,s),colorAttachments:",
};
const mode = process.env.MODE ?? "full";
if (mode !== "full") {
  const key = "for(let t=0;t<le.length;t++){let i=le[t],a=i.target";
  const skip = { bypass: "true", copies: 'le[t].read==="none"' }[mode];
  if (!skip || process.argv[4] !== "8" || process.env.RANGE) throw Error("invalid ablation");
  changes[key] = key.replace(
    "{let i=",
    "{if(le.length===145&&t>=8&&t<=142&&(" + skip + "))continue;let i=",
  );
}
async function sample({ w, h, count }) {
  const dev = window.dev,
    graph = window.widmoGraph;
  await dev.queue.onSubmittedWorkDone();
  graph.reset();
  window.blocks = 0;
  const timed = dev.features.has("timestamp-query");
  const query = timed && dev.createQuerySet({ type: "timestamp", count: 2 });
  const resolve =
    timed &&
    dev.createBuffer({ size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
  const read =
    timed &&
    dev.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  let passes = 0,
    layout = [];
  const [lo, hi] = window.range;
  window.stamp = (i, t, n, s) => {
    passes++;
    if (window.blocks === 31) layout.push([t, i.target, i.read, s, !!i.depthTest]);
    if (timed && (t === lo || t === (hi ?? n - 1)))
      return {
        timestampWrites: {
          querySet: query,
          ...(t === lo ? { beginningOfPassWriteIndex: 0 } : { endOfPassWriteIndex: 1 }),
        },
      };
  };
  const frames = [];
  for (let n = 0; n < count; n++) {
    passes = 0;
    const start = performance.now();
    graph.step();
    const submitted = performance.now();
    await dev.queue.onSubmittedWorkDone();
    const end = performance.now();
    let gpu = null;
    if (timed) {
      const enc = dev.createCommandEncoder();
      enc.resolveQuerySet(query, 0, 2, resolve, 0);
      enc.copyBufferToBuffer(resolve, 0, read, 0, 16);
      dev.queue.submit([enc.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      const [a, b] = new BigUint64Array(read.getMappedRange());
      gpu = Number(b - a) / 1e6;
      read.unmap();
    }
    frames.push(
      [
        window.filled - start,
        submitted - window.filled,
        end - submitted,
        end - start,
        gpu,
        passes,
      ].map((x) => (x === null ? null : +x.toFixed(4))),
    );
  }
  if (timed) {
    read.destroy();
    resolve.destroy();
    query.destroy();
  }
  const stats = graph.stats();
  if (
    stats.tick !== count ||
    window.blocks !== count ||
    stats.width !== w ||
    stats.height !== h ||
    window.widmoProbe.stats.fallback
  )
    throw Error("invalid capture");
  return { timed, layout, frames, stats, adapter: window.widmoProbe.stats.adapter };
}
const code =
  "const changes=" +
  JSON.stringify(changes) +
  ";\n" +
  runner +
  'await page.evaluate(range=>window.range=range,JSON.parse(process.env.RANGE??"[0,null]"));const res=await page.evaluate(' +
  sample.toString() +
  ',{w,h,count});console.log(JSON.stringify({mode:process.env.MODE??"full",range:process.env.RANGE??"all",name:row.name,chrome:browser.version(),...res}))}finally{await browser.close()}';
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const child = spawnSync(process.execPath, ["--input-type=module", "-", ...process.argv.slice(2)], {
  input: code,
  cwd: fileURLToPath(new URL(".", import.meta.url)),
  stdio: ["pipe", "inherit", "inherit"],
});
process.exitCode = child.status ?? 1;
