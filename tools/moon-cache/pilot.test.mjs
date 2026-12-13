import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { summarize, relay } from "./metrics.mjs";
import { pack, unpack } from "./archive.mjs";

test("archive is deterministic and restores nested binary and empty files", (t) => {
  const root = mkdtempSync(join(tmpdir(), "archive-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "a"));
  writeFileSync(join(root, "a", "file"), Buffer.from([0, 255]));
  writeFileSync(join(root, "empty"), "");
  const bytes = pack(root);
  assert.deepEqual(pack(root), bytes);
  const dest = join(root, "restored");
  unpack(bytes, dest);
  assert.deepEqual(readFileSync(join(dest, "a/file")), Buffer.from([0, 255]));
  assert.equal(readFileSync(join(dest, "empty")).length, 0);
  assert.throws(() => unpack(bytes, dest));
  symlinkSync("empty", join(root, "link"));
  assert.throws(() => pack(root));
});

test("invalid archive paths, lengths and duplicate entries fail before extraction", (t) => {
  const root = mkdtempSync(join(tmpdir(), "archive-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const entries of [
    [["../bad", 0]],
    [["/bad", 0]],
    [["bad\\name", 0]],
    [["x", 1]],
    [
      ["x", 0],
      ["x", 0],
    ],
  ]) {
    assert.throws(() => unpack(gzipSync(JSON.stringify(entries) + "\n"), join(root, "out")));
  }
});

test("report aggregates timings without logging keys or credentials", () => {
  const event = {
    method: "PUT",
    kind: "cas",
    status: 201,
    active: 2,
    bytes: 12,
    wall: 10,
    worker: 6,
    storage: 5,
    path: "sensitive",
  };
  const summary = summarize([event, { ...event, wall: 30 }], 1000);
  assert.equal(summary.duplicates, 1);
  assert.equal(summary.uploadBytes, 24);
  assert.deepEqual(summary.stats["PUT cas 201"].wall, [10, 30, 30]);
  assert.equal(JSON.stringify(summary).includes("sensitive"), false);
});
test("reader relay refuses unauthorised, cross-instance and write requests", async (t) => {
  const proxy = await relay("https://invalid.invalid", "test-only", false);
  t.after(() => proxy.close());
  const headers = { authorization: "Bearer " + proxy.token };
  assert.equal((await fetch(proxy.host + "/status")).status, 403);
  assert.equal((await fetch(proxy.host + "/other/ac/" + "0".repeat(64), { headers })).status, 403);
  assert.equal(
    (await fetch(proxy.host + "/mleko/ac/" + "0".repeat(64), { headers, method: "PUT" })).status,
    403,
  );
});
