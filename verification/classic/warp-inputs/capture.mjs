import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { PNG } from "pngjs";

const [manifestPath, reference, output] = process.argv.slice(2);
if (!output) throw Error("Supply the corpus manifest, native executable and output directory");
const manifest = JSON.parse(readFileSync(manifestPath));
const controls = JSON.parse(readFileSync(new URL("./controls.json", import.meta.url)));
const jobs = controls.map(({ name, sha256, frame, "matched-before": baseline }) => {
  const job = manifest.find((candidate) => candidate.name === name && candidate.sha256 === sha256);
  if (!job || createHash("sha256").update(readFileSync(job.file)).digest("hex") !== sha256)
    throw Error("Source changed or missing for " + name);
  return { ...job, frame, baseline };
});
for (const job of jobs) {
  const directory = resolve(output, "native", job.sha256);
  mkdirSync(directory, { recursive: true });
  execFileSync(reference, [job.file, directory], {
    env: {
      ...process.env,
      WIDMO_ORB_DRAWS: directory,
      WIDMO_TRACE: join(directory, "signals"),
      ORB_FRAME: String(job.frame),
      WIDMO_WARP_CONTROL: "1",
      WIDMO_TEXTURE_DIR: resolve("packages/widmo/assets"),
    },
  });
  for (const frame of [1, 30, 60, 90, 120]) {
    const raw = readFileSync(join(directory, frame + ".ppm")).subarray(-640 * 400 * 3);
    const png = PNG.sync.read(readFileSync(join(job.reference, frame + ".png")));
    if (png.width !== 640 || png.height !== 400) throw Error("Unexpected reference dimensions");
    for (let i = 0; i < 640 * 400; i++)
      for (let c = 0; c < 3; c++)
        if (raw[i * 3 + c] !== png.data[i * 4 + c])
          throw Error("Native display changed for " + job.name + " frame " + frame);
  }
  const read = (name) => readFileSync(join(directory, name));
  if (
    !read("input.rgba").equals(read("motion.rgba")) ||
    read("input.rgba").length !== 640 * 400 * 4 ||
    read("uv.f32").length !== 825 * 16 ||
    read("mesh.f32").length !== 825 * 56
  )
    throw Error("Unexpected texture or mesh capture for " + job.name);
}
writeFileSync(join(output, "jobs.json"), JSON.stringify(jobs, null, 2) + "\n");
