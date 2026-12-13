/** Enumerate presets accepted by the same importer as the playground, without a GPU. */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { importMilk } from "../../packages/mleko/src/import-milk";
const directory = process.argv[2];
if (!directory) throw new Error("Supply a preset directory");
const root = resolve(directory);
function walk(path: string): string[] {
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    const file = join(path, entry.name);
    return entry.isDirectory()
      ? walk(file)
      : entry.isFile() && /\.milk$/i.test(entry.name)
        ? [file]
        : [];
  });
}
const rows = walk(root)
  .sort()
  .map((file) => {
    const bytes = readFileSync(file),
      name = relative(root, file),
      sha256 = createHash("sha256").update(bytes).digest("hex");
    try {
      const result = importMilk(bytes.toString("utf8"));
      return { name, sha256, import: result.kind };
    } catch (e) {
      return { name, sha256, error: e instanceof Error ? e.message : String(e) };
    }
  });
if (!rows.length) throw new Error("No .milk files found");
console.log(
  JSON.stringify(
    { files: rows.length, imported: rows.filter((r) => r.import).length, rows },
    null,
    2,
  ),
);
