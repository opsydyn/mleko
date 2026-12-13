// Apply registers.patch in a disposable checkout before running this probe.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { programmableMilk } from "../../../packages/mleko/src/legacy";

const [directory, output, mode] = process.argv.slice(2);
if (!directory || !output || !["own", "native-bands"].includes(mode ?? ""))
  throw Error("Supply the capture directory, output directory and own or native-bands");
mkdirSync(output, { recursive: true });
const columns = [
  "frame",
  "time",
  "fps",
  "bass",
  "mid",
  "treb",
  "bass_att",
  "mid_att",
  "treb_att",
  ...Array.from({ length: 32 }, (_, i) => "q" + (i + 1)),
];
const jobs: { name: string; sha256: string; file: string }[] = JSON.parse(
  readFileSync(join(directory, "jobs.json"), "utf8"),
);
for (const job of jobs) {
  const source = readFileSync(job.file);
  if (createHash("sha256").update(source).digest("hex") !== job.sha256) throw Error(job.name);
  const native = readFileSync(join(directory, job.sha256, "q.bin"));
  if (native.length !== 120 * columns.length * 8)
    throw Error("Incomplete native trace: " + job.name);
  const rows: number[][] = [];
  Object.assign(globalThis, {
    rotationTrace(phase: string, tick: number, bank: Record<string, number>) {
      const offset = 8 * columns.length * tick;
      if (phase === "after") {
        rows.push(columns.map((key) => bank[key] ?? 0));
      } else if (mode === "native-bands") {
        for (let i = 3; i < 9; i++) bank[columns[i]!] = native.readDoubleLE(offset + i * 8);
      }
    },
  });
  const { input } = programmableMilk(source.toString("utf8"));
  const uniforms = new Float32Array(4),
    data = new Float32Array(input.storageFloats);
  for (let tick = 0; tick < 120; tick++) input.fill(tick, 640, 400, uniforms, data);
  if (rows.length !== 120) throw Error("Missing register trace hook");
  writeFileSync(join(output, job.sha256 + ".json"), JSON.stringify(rows));
}
