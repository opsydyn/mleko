import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";

const [native, browser, nativeProbes, browserProbes, output, frameNumber = "39", expectedOutliers = "141"] = process.argv.slice(2);
if (!output)
  throw Error(
    "Supply native and browser stage directories, native and browser probe directories and output JSON",
  );
const frame = Number(frameNumber);
assert(Number.isInteger(frame) && frame >= 1 && frame <= 120);
const W = 640,
  H = 400;
function ppm(file) {
  const data = readFileSync(file),
    header = Buffer.from("P6\n640 400\n255\n");
  assert(data.subarray(0, header.length).equals(header));
  assert.equal(data.length - header.length, W * H * 3);
  return { pixels: data.subarray(header.length), stride: 3 };
}
function png(file) {
  const data = PNG.sync.read(readFileSync(file));
  assert.deepEqual([data.width, data.height], [W, H]);
  return { pixels: data.data, stride: 4 };
}
const read = (img, x, y) =>
  Array.from(img.pixels.subarray((y * W + x) * img.stride, (y * W + x) * img.stride + 3));
const final = [ppm(join(native, `${frame}.ppm`)), png(join(browser, `${frame}.png`))];
const stages = ["warp", "fill", "shapes", "basic", "overlay"];
const stagesByEngine = [native, browser].map((dir) =>
  Object.fromEntries(
    stages.map((stage) => {
      const pixels = readFileSync(join(dir, frame + "-" + stage + ".rgba"));
      assert.equal(pixels.length, W * H * 4);
      return [stage, pixels];
    }),
  ),
);
const names = ["main-x", "main-y", "dx", "dy", "blur"];
const probe = Object.fromEntries(
  names.map((k) => [
    k,
    [ppm(join(nativeProbes, k, `${frame}.ppm`)), png(join(browserProbes, k + ".milk.png"))],
  ]),
);
function unit(name, e, x, y) {
  const [r, g, b] = read(probe[name][e], x, y);
  return (r * 65536 + g * 256 + b) / 16777216;
}
const pair = (f) => [f(0), f(1)];
const texels = new Map(),
  outliers = [];
const q30 = Number(
  readFileSync(new URL("../tiling-the-tube/native-registers.csv", import.meta.url), "utf8")
    .split("\n")
    .find((s) => s.startsWith(frame + ","))
    .split(",")
    .at(-1),
);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const rgb = pair((e) => read(final[e], x, y));
    if (!rgb[0].some((v, c) => Math.abs(v - rgb[1][c]) > 16)) continue;
    const uv = pair((e) => [unit("main-x", e, x, y), unit("main-y", e, x, y)]);
    const bases = uv.map(([u, v]) => [Math.floor(u * W - 0.5), Math.floor(v * H - 0.5)]);
    const ids = new Set();
    for (const [bx, by] of bases)
      for (const [dx, dy] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        for (const i of [0, 1])
          for (const j of [0, 1]) {
            const sx = (bx + dx + i + W) % W,
              sy = (by + dy + j + H) % H,
              key = sy * W + sx;
            const levels = stages.map((s) => pair((e) => stagesByEngine[e][s][4 * key]));
            if (levels.at(-1)[0] === levels.at(-1)[1]) continue;
            ids.add(key);
            if (!texels.has(key)) texels.set(key, { x: sx, y: sy, red: levels });
          }
      }
    const gradients = pair((e) => ["dx", "dy"].map((k) => (unit(k, e, x, y) - 0.5) * 2));
    const blur = pair((e) => read(probe.blur[e], x, y));
    const predicted = pair((e) => {
      const d = Math.hypot(...uv[e].map((v, c) => 0.2 * Math.cos(v * 16) - 8 * gradients[e][c]));
      return blur[e].map((b) =>
        Math.max(0, Math.min(255, Math.round(0.8 * (2 * q30 * b + (0.04 * 255) / d)))),
      );
    });
    outliers.push({ x, y, rgb, uv, gradients, blur, predicted, differingRedTexels: [...ids] });
  }
assert.equal(outliers.length, Number(expectedOutliers));
writeFileSync(
  output,
  JSON.stringify({
    frame,
    engines: ["projectM", "Mleko"],
    stages,
    outliers,
    texels: [...texels.values()],
  }) + "\n",
);
