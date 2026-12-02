import assert from "node:assert/strict";
import { readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
const [manifest, beforeDir, afterDir, outDir] = process.argv.slice(2);
if (!outDir)
  throw Error(
    "Supply the native manifest, two browser comparison directories and an output directory",
  );
const [preset] = JSON.parse(readFileSync(manifest, "utf8"));
assert.equal(preset.sha256, "0feb561573fa97f3172ed715e98efe729fa2bfb7f65a658bdbac2521ddfb6ae1");
const [before, after] = [beforeDir, afterDir].map((dir) =>
  JSON.parse(readFileSync(join(dir, "metrics.json"))),
);
assert.equal(Object.keys(before).length, 120);
assert.deepEqual(Object.keys(after), Object.keys(before));
const stages = [preset.reference, beforeDir, afterDir];
const images = stages.map((dir) => PNG.sync.read(readFileSync(join(dir, "39.png"))));
for (const image of images) assert.deepEqual([image.width, image.height], [640, 400]);
const histograms = [Array(256).fill(0), Array(256).fill(0)],
  outliers = [];
for (let i = 0; i < 640 * 400; i++) {
  const rgb = images.map((img) => Array.from(img.data.subarray(4 * i, 4 * i + 3)));
  const errors = rgb
    .slice(1)
    .map((color) => Math.max(...color.map((v, c) => Math.abs(v - rgb[0][c]))));
  errors.forEach((e, j) => histograms[j][e]++);
  if (errors.some((e) => e > 16))
    outliers.push({
      x: i % 640,
      y: Math.floor(i / 640),
      native: rgb[0],
      before: rgb[1],
      after: rgb[2],
      errors,
    });
}
for (const [idx, metrics] of [before, after].entries()) {
  const count = histograms[idx].slice(17).reduce((a, b) => a + b, 0);
  assert.equal(count, Math.round(metrics["39"].changed * 640 * 400));
}
const save = (name, data) =>
  writeFileSync(join(outDir, name), JSON.stringify(data, null, 2) + "\n");
save("sequence.json", { sourceSha256: preset.sha256, before, after });
save("frame-39.json", {
  histogramUnit: "Maximum absolute RGB error per pixel, levels out of 255",
  beforeHistogram: histograms[0],
  afterHistogram: histograms[1],
  outliers,
});
for (const [i, name] of ["native-39.png", "before-39.png", "widmo-39.png"].entries())
  copyFileSync(join(stages[i], "39.png"), join(outDir, name));
