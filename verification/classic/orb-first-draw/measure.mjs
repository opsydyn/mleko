import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";

const rows = [];
for (const name of ["Dark Omen", "Lava Lamp", "Magma Pool", "Temporal Rift"]) {
  const dir = join(process.argv[2], name);
  const traces = {};
  for (const frame of [1, 2]) {
    const draws = [];
    const nativeDir = join(dir, "native" + frame),
      browserDir = join(dir, "browser" + frame);
    const names = [
      "warp",
      "0-0-fill",
      "0-0-outline",
      "1-0-fill",
      "1-0-outline",
      "2-0-fill",
      "2-0-outline",
      "shapes",
      "wave-0",
      "wave-1",
      "precomp",
    ];
    for (const [index, draw] of names.entries()) {
      const path = join(nativeDir, draw + ".rgba");
      if (!existsSync(path)) {
        if (draw === "2-0-outline" && ["Temporal Rift", "Magma Pool"].includes(name)) continue;
        throw Error(path);
      }
      const a = readFileSync(path),
        b = readFileSync(join(browserDir, [0, 1, 2, 3, 4, 5, 6, 6, 7, 8, 8][index] + ".rgba"));
      if (a.length !== 640 * 400 * 4 || a.length !== b.length) throw Error(path);
      let different = 0,
        over16 = 0,
        maximum = 0,
        first,
        alphaDifferent = 0,
        alphaMaximum = 0;
      for (let i = 0; i < a.length; i += 4) {
        const alpha = Math.abs(a[i + 3] - b[i + 3]);
        if (alpha) alphaDifferent++;
        alphaMaximum = Math.max(alphaMaximum, alpha);
        const delta = Math.max(...[0, 1, 2].map((c) => Math.abs(a[i + c] - b[i + c])));
        if (delta) {
          first ??= {
            x: (i / 4) % 640,
            y: Math.floor(i / 2560),
            native: [...a.subarray(i, i + 3)],
            mleko: [...b.subarray(i, i + 3)],
          };
          different++;
        }
        if (delta > 16) over16++;
        maximum = Math.max(maximum, delta);
      }
      draws.push({ draw, different, over16, maximum, first, alphaDifferent, alphaMaximum });
    }
    traces[frame] = draws;
  }
  const sequence = join(dir, "sequence.json");
  rows.push({
    name,
    sha256: createHash("sha256")
      .update(readFileSync(join(process.argv[3], "ORB - " + name + ".milk")))
      .digest("hex"),
    traces,
    frames: JSON.parse(readFileSync(sequence)),
  });
}
console.log(JSON.stringify(rows, null, 2));
