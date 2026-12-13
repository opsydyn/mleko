// Run with Bun so each checkout resolves its own TypeScript renderer.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

const [oldCheckout, fixedCheckout, presets] = process.argv.slice(2);
if (!presets) throw Error("Supply the previous checkout, corrected checkout and preset directory");
const importers = await Promise.all(
  [oldCheckout, fixedCheckout].map(
    async (dir) =>
      (await import(pathToFileURL(resolve(dir, "packages/mleko/src/import-milk.ts")).href))
        .importMilk,
  ),
);
const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const previous = readJson("../composite-sampler-seam/corpus.json");
const expected = readJson("./mesh-impact.json");
assert.equal(previous.presetRevision, expected.presetRevision);
const changes = new Map(expected.storageChanges.map((entry) => [entry.sha256, entry]));
const [width, height] = expected.resolution;
let verified = 0;
for (const row of previous.rows) {
  const source = readFileSync(resolve(presets, row.name));
  assert.equal(createHash("sha256").update(source).digest("hex"), row.sha256, row.name);
  const make = (importMilk) => importMilk(source.toString("utf8"));
  if (row.status === "import-error") {
    for (const importer of importers) assert.throws(() => make(importer), { message: row.error });
    continue;
  }
  const pair = importers.map((importer) => {
    const preset = make(importer);
    assert.equal(preset.kind, "graph", row.name);
    const input = preset.scene.input;
    const uniform = new Float32Array(input.uniformFloats ?? 16);
    const storage = new Float32Array(input.storageFloats);
    return { input, uniform, storage, bits: new Uint32Array(storage.buffer) };
  });
  const [before, after] = pair;
  const change = changes.get(row.sha256);
  assert.ok(change, row.name);
  for (let tick = 0; tick < change.firstFrame; tick++) {
    for (const state of pair) state.input.fill(tick, width, height, state.uniform, state.storage);
    if (tick + 1 < change.firstFrame) {
      assert.ok(isDeepStrictEqual(before.bits, after.bits), row.name);
      assert.ok(isDeepStrictEqual(before.uniform, after.uniform), row.name);
      continue;
    }
    const index = before.bits.findIndex((bits, i) => bits !== after.bits[i]);
    assert.equal(index, change.index, row.name);
    assert.equal(before.storage[index], change.before, row.name);
    assert.equal(after.storage[index], change.after, row.name);
  }
  verified++;
}
assert.equal(verified, expected.storageChanges.length);
console.log(
  "Verified",
  previous.rows.length,
  "source and import outcomes and",
  verified,
  "GPU buffer changes",
);
