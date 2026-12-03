import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";

const [nativeDir, browserDir, inputPath] = process.argv.slice(2);
if (!browserDir) throw Error("Supply the native and WebGPU sampler fixture output directories");
function pair(name) {
  const header = Buffer.from("P6\n640 400\n255\n");
  const ppm = readFileSync(join(nativeDir, name, "39.ppm"));
  assert(ppm.subarray(0, header.length).equals(header));
  assert.equal(ppm.length, header.length + 640 * 400 * 3);
  const png = PNG.sync.read(readFileSync(join(browserDir, name + ".milk.png")));
  assert.deepEqual([png.width, png.height], [640, 400]);
  return (x, y) => {
    const i = y * 640 + x;
    return [
      ppm.subarray(header.length + i * 3, header.length + i * 3 + 3),
      png.data.subarray(i * 4, i * 4 + 3),
    ];
  };
}
const inputs = JSON.parse(
  readFileSync(inputPath ?? new URL("sampler-inputs.json", import.meta.url), "utf8"),
);
const results = inputs.map(({ frame, red }) => {
  const [filtered, decayed, xUV, yUV, taps] = ["frame", "decay", "uvx", "uvy", "taps"].map((p) =>
    pair(p + "-" + frame),
  );
  for (const [i, [x, y]] of [
    [80, 80],
    [560, 80],
    [80, 350],
    [560, 350],
  ].entries()) {
    assert.deepEqual(
      taps(x, y).map((rgb) => rgb[0]),
      [red[i], red[i]],
    );
  }
  const grid = [];
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const read = (probe) => probe(x * 80 + 35, y * 50 + 25).map((rgb) => rgb.readUIntBE(0, 3));
      const sample = read(filtered);
      assert.equal(sample[0], sample[1]);
      assert.equal(read(decayed)[0], read(decayed)[1]);
      for (const probe of [xUV, yUV]) assert.equal(read(probe)[0], read(probe)[1]);
      grid.push({
        phase: [x - 3, y - 3],
        filteredRed24: sample[0],
        storedRed: read(decayed)[0] >>> 16,
      });
    }
  return { frame, grid };
});
process.stdout.write(JSON.stringify(results) + "\n");
