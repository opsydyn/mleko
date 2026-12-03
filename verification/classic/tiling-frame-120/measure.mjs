import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";

const [manifestPath, beforeDir, afterDir, outputDir] = process.argv.slice(2);
if (!outputDir)
  throw Error(
    "Supply the native manifest, before/after comparison directories and output directory",
  );
const [original] = JSON.parse(readFileSync(manifestPath, "utf8"));
assert.equal(original.sha256, "0feb561573fa97f3172ed715e98efe729fa2bfb7f65a658bdbac2521ddfb6ae1");
const files = [original.reference, beforeDir, afterDir].map((dir) => join(dir, "120.png"));
const images = files.map((file) => PNG.sync.read(readFileSync(file)));
const [width, height] = [640, 400];
for (const image of images) assert.deepEqual([image.width, image.height], [width, height]);
const histograms = [Array(256).fill(0), Array(256).fill(0)];
const outliers = [];
for (let pixel = 0; pixel < width * height; pixel++) {
  const [native, before, after] = images.map((image) => [
    ...image.data.subarray(pixel * 4, pixel * 4 + 3),
  ]);
  const maxError = [before, after].map((rgb) =>
    Math.max(...rgb.map((c, i) => Math.abs(c - native[i]))),
  );
  maxError.forEach((error, i) => histograms[i][error]++);
  if (maxError.some((error) => error > 16)) {
    outliers.push({
      x: pixel % width,
      y: Math.floor(pixel / width),
      native,
      before,
      after,
      maxError,
    });
  }
}

function components(side) {
  const remaining = new Map(
    outliers.filter((p) => p.maxError[side] > 16).map((p) => [p.y * width + p.x, p]),
  );
  const groups = [];
  for (const [id, start] of remaining) {
    const group = [start];
    remaining.delete(id);
    for (const { x, y } of group) {
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          const key = ny * width + nx;
          const neighbor = remaining.get(key);
          if (neighbor) {
            group.push(neighbor);
            remaining.delete(key);
          }
        }
      }
    }
    const xs = group.map((p) => p.x),
      ys = group.map((p) => p.y);
    const peak = group.reduce((a, b) => (a.maxError[side] >= b.maxError[side] ? a : b));
    groups.push({
      size: group.length,
      bounds: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
      peak: {
        x: peak.x,
        y: peak.y,
        native: peak.native,
        widmo: side ? peak.after : peak.before,
        error: peak.maxError[side],
      },
    });
  }
  return groups.sort((a, b) => b.size - a.size || b.peak.error - a.peak.error);
}
const save = (name, content) =>
  writeFileSync(join(outputDir, name), JSON.stringify(content, null, 2) + "\n");
const ticks = Array.from({ length: 120 }, (_, i) => String(i + 1));
const [before, after] = [beforeDir, afterDir].map((dir) =>
  JSON.parse(readFileSync(join(dir, "metrics.json"), "utf8")),
);
for (const [side, metrics] of [before, after].entries()) {
  assert.deepEqual(Object.keys(metrics), ticks);
  assert.equal(
    histograms[side].slice(17).reduce((a, b) => a + b, 0),
    Math.round(metrics[120].changed * width * height),
  );
}
assert.equal(histograms[0].slice(17).reduce((sum, count) => sum + count, 0), 92);
for (const frame of [39, 60, 120]) {
  assert.equal(after[frame].changed, 0, `Frame ${frame} contains pixels over 16 RGB levels`);
}
save("sequence.json", { sourceSha256: original.sha256, before, after });
save("frame-120.json", {
  width,
  height,
  componentConnectivity: 8,
  histogramUnit: "maximum absolute RGB channel error",
  imagesSha256: files.map((file) => createHash("sha256").update(readFileSync(file)).digest("hex")),
  beforeHistogram: histograms[0],
  afterHistogram: histograms[1],
  beforeComponents: components(0),
  afterComponents: components(1),
  outliers,
});
for (const [i, name] of ["native-120.png", "before-120.png", "widmo-120.png"].entries())
  copyFileSync(files[i], join(outputDir, name));
