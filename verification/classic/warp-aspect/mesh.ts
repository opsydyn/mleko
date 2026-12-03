// Run from the repo root with the jobs.json and native/ layout from warp-inputs.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { importMilk } from "../../../packages/widmo/src/import-milk";
import { warpVertexStart, warpVertexStride } from "../../../packages/widmo/src/legacy-gpu";

const directory = process.argv[2];
if (!directory) throw Error("Supply the capture directory");
const jobs: { name: string; sha256: string; file: string; frame: number }[] = JSON.parse(
  readFileSync(join(directory, "jobs.json"), "utf8"),
);
const rows = jobs.map(({ name, sha256, file, frame }) => {
  const source = readFileSync(file);
  if (createHash("sha256").update(source).digest("hex") !== sha256) throw Error(name);
  const { scene } = importMilk(source.toString("utf8"));
  if (!scene) throw Error("Missing programmable mesh for " + name);
  const { input } = scene;
  const values = new Float32Array(input.storageFloats);
  const uniforms = new Float32Array(4);
  for (let n = 0; n < frame; n++) input.fill(n, 640, 400, uniforms, values);
  const bytes = readFileSync(join(directory, "native", sha256, "mesh.f32"));
  if (bytes.length !== 825 * 14 * 4) throw Error("Invalid mesh for " + name);
  const peaks: Record<string, number> = {};
  const f = Math.fround;
  for (let vertex = 0; vertex < 825; vertex++) {
    const offset = warpVertexStart + vertex * warpVertexStride;
    const native = (field: number) => bytes.readFloatLE((vertex * 14 + field) * 4);
    const compare = (field: string, lane: number, expected: number) => {
      const error = Math.abs(values[offset + lane]! - f(expected));
      if (!Number.isFinite(error)) throw Error(name + " " + field);
      peaks[field] = Math.max(peaks[field] ?? 0, error);
    };
    compare("zoom", 0, native(4));
    compare("zoomExponentPower", 1, Math.pow(native(5), native(2) * 2 - 1));
    compare("centerX", 2, native(8));
    compare("centerY", 3, native(9));
    compare("inverseStretchX", 4, 1 / native(12));
    compare("inverseStretchY", 5, 1 / native(13));
    compare("warpAmplitude", 8, native(7) * f(0.0035));
    compare("rotationCosine", 9, Math.cos(native(6)));
    compare("rotationSine", 10, Math.sin(native(6)));
    compare("translationX", 11, native(10));
    compare("translationY", 12, native(11));
  }
  return { name, sha256, frame, peaks };
});
console.log(JSON.stringify(rows, null, 2));
