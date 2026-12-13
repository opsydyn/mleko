import { readFileSync, writeFileSync } from "node:fs";
import { importMilk } from "../../../packages/mleko/src/import-milk";

const [preset, output, width = "640", height = "400"] = process.argv.slice(2);
if (!preset || !output) throw new Error("Supply original .milk and output JSON paths");
const graph = importMilk(readFileSync(preset, "utf8"));
if (graph.kind !== "graph") throw new Error("Expected an imported render graph");
const { input } = graph.scene;
const uniforms = new Float32Array(input.uniformFloats ?? 16);
const data = new Float32Array(input.storageFloats);
const meshes: Record<number, number[]> = {};
for (let tick = 0; tick < 33; tick++) {
  input.fill(tick, Number(width), Number(height), uniforms, data);
  if ([19, 23, 33].includes(tick + 1))
    meshes[tick + 1] = Array.from(data.slice(33, 33 + 2 * 33 * 25));
}
writeFileSync(output, JSON.stringify(meshes));
