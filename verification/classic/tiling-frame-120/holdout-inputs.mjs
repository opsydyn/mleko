import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
const [repo, preset, dest, width, height] = process.argv.slice(2);
const { importMilk } = await import(resolve(repo, "packages/mleko/src/import-milk.ts"));
const parsed = importMilk(readFileSync(preset, "utf8"));
if (parsed.kind !== "graph") throw Error("Missing graph");
const { input, stages } = parsed.scene;
const stage = stages.find((s) => s.target === "target:warp" && s.vertices === 4608);
if (!stage) throw Error("Missing warp triangle stage");
writeFileSync(resolve(dest, "warp.wgsl"), stage.code);
const uniforms = new Float32Array(input.uniformFloats ?? 16);
const data = new Float32Array(input.storageFloats);
for (let frame = 1; frame <= 96; frame++) {
  input.fill(frame - 1, Number(width), Number(height), uniforms, data);
  if (![19, 23, 33, 50, 96].includes(frame)) continue;
  writeFileSync(resolve(dest, frame + "-storage.f32"), Buffer.from(data.buffer));
  writeFileSync(resolve(dest, frame + "-uniform.f32"), Buffer.from(uniforms.buffer));
}
