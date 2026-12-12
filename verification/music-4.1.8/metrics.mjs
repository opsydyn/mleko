import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import assert from "node:assert/strict";
const dir = process.argv[2];
const read = (name) => readFileSync(join(dir, name));
const sha = (b) => createHash("sha256").update(b).digest("hex");
const manifest = JSON.parse(read("manifest.json"));
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const quantile = (a, p) => a.slice().sort((x, y) => x - y)[Math.ceil(a.length * p) - 1];
const size = 320 * 180 * 3;
function visual(data) {
  const levels = [],
    motion = [],
    edges = [],
    colour = [];
  for (let t = 0; t < 120; t++) {
    let l = 0,
      m = 0,
      e = 0,
      c = 0;
    for (let i = t * size; i < (t + 1) * size; i += 3) {
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      l += (r + g + b) / 3;
      c += Math.max(r, g, b) - Math.min(r, g, b);
      for (let k = i; k < i + 3; k++) {
        if (t) m += Math.abs(data[k] - data[k - size]);
        if (i % 960) e += Math.abs(data[k] - data[k - 3]);
      }
    }
    levels.push((l * 3) / size);
    motion.push(m / size);
    edges.push(e / (319 * 180 * 3));
    colour.push((c * 3) / size);
  }
  const on = [],
    off = [];
  for (let beat = 1; beat < 16; beat++) {
    const n = Math.ceil(beat * 7.5);
    on.push(mean(motion.slice(n, n + 3)));
    off.push(mean(motion.slice(n - 3, n)));
  }
  return {
    hash: sha(data),
    brightness: mean(levels),
    chroma: mean(colour),
    edge: mean(edges),
    motion: mean(motion.slice(1)),
    beatDelta: mean(on) - mean(off),
    dark: levels.filter((x) => x < 1).length,
    frozen: motion.slice(1).filter((x) => x === 0).length,
    levels,
    motionSeries: motion,
  };
}
const rows = [];
for (const [index, preset] of manifest.cases.entries()) {
  for (const width of [1920, 3840]) {
    const id = String(index).padStart(2, "0") + "-" + width;
    if (process.argv[3] === "partial" && !existsSync(join(dir, id + "-video-web.gpu"))) continue;
    const row = { index, width, name: preset.name };
    const images = [];
    for (const engine of ["pm", "web"]) {
      const tag = id + "-time-" + engine;
      const raw = read(tag + ".txt")
        .toString()
        .trim()
        .split("\n")
        .map(Number);
      assert.equal(raw.length, 150);
      const ms = raw.slice(30);
      assert(ms.every((x) => x > 0));
      const data = read(id + "-video-" + engine + ".rgb");
      assert.equal(data.length, 120 * size);
      images.push(data);
      row[engine] = {
        raw,
        p50: quantile(ms, 0.5),
        p95: quantile(ms, 0.95),
        p99: quantile(ms, 0.99),
        over: ms.filter((x) => x > 1000 / 60).length,
        gpu: JSON.parse(read(tag + ".gpu")),
        log: read(tag + ".log").toString(),
        videoLog: read(id + "-video-" + engine + ".log").toString(),
        ...visual(data),
      };
    }
    const [a, b] = images;
    let sum = 0;
    for (let j = 0; j < a.length; j++) sum += Math.abs(a[j] - b[j]);
    row.mae = sum / a.length;
    row.brightnessGap = mean(row.pm.levels.map((l, i) => Math.abs(l - row.web.levels[i])));
    row.motionGap = mean(row.pm.motionSeries.map((m, i) => Math.abs(m - row.web.motionSeries[i])));
    console.log(
      id,
      ...[
        row.mae,
        row.brightnessGap,
        row.motionGap,
        ...[row.pm, row.web].flatMap((e) => [
          e.p95,
          e.brightness,
          e.motion,
          e.edge,
          e.beatDelta,
          e.frozen,
        ]),
      ].map((x) => x.toFixed(2)),
    );
    rows.push(row);
  }
}
if (rows.length === 40)
  writeFileSync(
    join(dir, "measurements.json"),
    JSON.stringify(
      { manifest, rows },
      (_, v) => (typeof v === "number" ? Number(v.toFixed(6)) : v),
      2,
    ) + "\n",
    { flag: "wx" },
  );
