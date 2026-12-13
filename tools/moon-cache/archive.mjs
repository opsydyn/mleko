import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync, gunzipSync } from "node:zlib";

const cap = 8 * 1024 * 1024;
const expanded = 32 * 1024 * 1024;

// Sorted path/length pairs followed by raw file bytes. No timestamps, links or modes.
export function pack(dir) {
  const paths = [];
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue;
    assert(entry.isFile(), "Only regular assets may be packed");
    paths.push(relative(dir, join(entry.parentPath, entry.name)));
  }
  const chunks = paths.sort().map((path) => readFileSync(join(dir, path)));
  const header = JSON.stringify(paths.map((path, i) => [path, chunks[i].length]));
  const raw = Buffer.concat([Buffer.from(header + "\n"), ...chunks]);
  assert(raw.length <= expanded && paths.length > 0, "Invalid asset set");
  const blob = gzipSync(raw, { level: 1 });
  assert(blob.length <= cap, "Pilot archive exceeds Worker cap");
  return blob;
}

export function unpack(blob, dir) {
  assert(blob.length <= cap);
  const raw = gunzipSync(blob, { maxOutputLength: expanded });
  let offset = raw.indexOf(10) + 1;
  assert(offset > 0);
  const entries = JSON.parse(raw.toString("utf8", 0, offset - 1));
  assert(Array.isArray(entries) && entries.length > 0);
  const files = new Map();
  for (const [name, size] of entries) {
    assert(typeof name === "string" && !/[\\:\x00-\x1f]/.test(name));
    assert(name.split("/").every((part) => part && part !== "." && part !== ".."));
    assert(!files.has(name) && Number.isSafeInteger(size) && size >= 0);
    files.set(name, raw.subarray(offset, offset + size));
    offset += size;
  }
  assert.equal(offset, raw.length);
  // Only extract into a new directory in the disposable reader.
  mkdirSync(dir);
  for (const [name, bytes] of files) {
    const path = join(dir, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, bytes, { flag: "wx" });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync("pilot-assets.gz", pack("dist"));
}
