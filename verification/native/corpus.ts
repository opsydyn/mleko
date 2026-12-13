/** Usage: bun verification/native/corpus.ts /absolute/path/to/reference preset.milk ... */
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { PNG } from "pngjs";
import { spawnSync } from "node:child_process";
import { joinedLines } from "./joined-lines";

const [native, ...args] = process.argv.slice(2);
// A scan preserves every source filename, including spaces, without shell expansion.
const fromScan = (scan: string, directory: string) => {
  const { rows } = JSON.parse(readFileSync(scan, "utf8")) as {
    rows: { name: string; import?: string; sha256: string }[];
  };
  return rows
    .filter((row) => row.import)
    .map((row) => {
      const file = resolve(directory, row.name);
      if (createHash("sha256").update(readFileSync(file)).digest("hex") !== row.sha256)
        throw new Error("Preset changed since scan: " + file);
      return file;
    });
};
const files = args[0] === "--scan" && args.length === 3 ? fromScan(args[1]!, args[2]!) : args;
if (!native || !files.length)
  throw new Error("Supply a native reference executable and at least one .milk file");
const version = spawnSync(resolve(native), ["--version"], { encoding: "utf8" });
if (version.error) throw version.error;
const projectM = version.stdout.trim();
if (version.status !== 0 || !["4.1.3", "4.1.8"].includes(projectM))
  throw new Error("Rebuild the comparator with verification/native/build.sh or build-4.1.8.sh");
console.log("Native projectM", projectM);
const root = mkdtempSync(join(tmpdir(), "mleko-corpus-"));
const entries = files.map((path, index) => {
  const file = resolve(path);
  const reference = join(root, String(index));
  mkdirSync(reference);
  const whole = joinedLines(readFileSync(file, "latin1"));
  const source = whole === undefined ? file : join(reference, "joined.milk");
  if (whole !== undefined) writeFileSync(source, whole, "latin1");
  const run = spawnSync(resolve(native), [source, reference], {
    stdio: "inherit",
    env: { ...process.env, MLEKO_TRACE: join(reference, "signals.f32") },
  });
  if (run.status !== 0) throw new Error("Native capture failed for " + file);
  const frames = process.env.MLEKO_ALL_FRAMES
    ? Array.from({ length: 120 }, (_, i) => i + 1)
    : [1, 30, 60, 90, 120];
  for (const frame of frames) {
    const bytes = readFileSync(join(reference, frame + ".ppm"));
    const header = Buffer.from("P6\n640 400\n255\n");
    if (
      !bytes.subarray(0, header.length).equals(header) ||
      bytes.length !== header.length + 640 * 400 * 3
    )
      throw new Error("Invalid native frame");
    const image = new PNG({ width: 640, height: 400 });
    for (let pixel = 0; pixel < 640 * 400; pixel++) {
      const src = header.length + 3 * pixel,
        dst = 4 * pixel;
      image.data[dst] = bytes[src]!;
      image.data[dst + 1] = bytes[src + 1]!;
      image.data[dst + 2] = bytes[src + 2]!;
      image.data[dst + 3] = 255;
    }
    writeFileSync(join(reference, frame + ".png"), PNG.sync.write(image));
  }
  return {
    name: basename(file, ".milk"),
    file,
    reference,
    projectM,
    sha256: createHash("sha256").update(readFileSync(file)).digest("hex"),
    ...(whole === undefined ? {} : { nativeSource: "joined-lines" }),
  };
});
const manifest = join(root, "manifest.json");
writeFileSync(manifest, JSON.stringify(entries, null, 2));
console.log("Native comparison manifest", manifest);
if (process.env.MLEKO_CAPTURE_ONLY) process.exit(0);
const result = spawnSync("bun", ["run", "gpu"], {
  stdio: "inherit",
  env: { ...process.env, MLEKO_MILK_CORPUS: manifest },
});
process.exitCode = result.status ?? 1;
