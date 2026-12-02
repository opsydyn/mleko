import { PNG } from "pngjs";
import { readFileSync as read, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compare } from "../../apps/playground/browser/pixels";
const [native, browser, out] = process.argv.slice(2);
if (!native || !browser || !out)
  throw new Error("Supply native, Playwright and output directories");
const dimensions: Record<string, [number, number]> = {
  feedback: [640, 400],
  warp: [640, 400],
  overlay: [640, 400],
  blur1: [160, 100],
  blur2: [80, 52],
  blur3: [32, 28],
};
function raw(path: string, w: number, h: number) {
  const img = new PNG({ width: w, height: h });
  img.data = read(path);
  if (img.data.length !== w * h * 4) throw Error(path);
  return img;
}
const results = [];
for (const dir of readdirSync(browser).sort()) {
  const match = /frame-(47|48)-(none|feedback|warp|overlay|blurs|all|blur[123])$/.exec(dir);
  if (!match) continue;
  const frame = match[1]!,
    mode = match[2]!,
    folder = join(browser, dir);
  const ppm = read(join(native, frame + ".ppm")),
    header = Buffer.from("P6\n640 400\n255\n");
  if (
    !ppm.subarray(0, header.length).equals(header) ||
    ppm.length !== header.length + 640 * 400 * 3
  )
    throw Error("Invalid native image");
  const final = new PNG({ width: 640, height: 400 });
  for (let i = 0; i < 640 * 400; i++) {
    ppm.copy(final.data, i * 4, header.length + i * 3, header.length + i * 3 + 3);
    final.data[i * 4 + 3] = 255;
  }
  const stages = Object.fromEntries(
    Object.entries(dimensions).map(([name, [w, h]]) => [
      name,
      compare(
        raw(join(folder, name + ".rgba"), w, h),
        raw(join(native, frame + "-" + name + ".rgba"), w, h),
        "rgb",
      ),
    ]),
  );
  results.push({
    frame: Number(frame),
    mode,
    stages,
    final: compare(PNG.sync.read(read(join(folder, "final.png"))), final, "rgb"),
  });
  if (frame === "48" && mode === "none")
    writeFileSync(join(out, "native-48.png"), PNG.sync.write(final));
}
if (!results.length) throw Error("Missing captures");
writeFileSync(join(out, "metrics.json"), JSON.stringify(results, null, 2) + "\n");
