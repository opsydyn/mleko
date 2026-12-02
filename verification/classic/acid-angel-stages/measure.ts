import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { compare } from "../../../apps/playground/browser/pixels";

// Each run has one native output directory and one Playwright test output directory.
const [native, browser, output] = process.argv.slice(2);
if (!native || !browser || !output) throw new Error("Supply native, browser and output directories");
const results = [];
for (const frame of [4, 30]) {
  for (const stage of ["feedback", "warp", "overlay"]) {
    const label = frame + "-" + stage;
    const reference = new PNG({ width: 640, height: 400 });
    reference.data = readFileSync(join(native, label + ".rgba"));
    if (reference.data.length !== 640 * 400 * 4) throw new Error("Unexpected native capture size");
    const actual = PNG.sync.read(readFileSync(join(browser, label + ".png")));
    results.push({ frame, stage, ...compare(actual, reference, "rgb") });
    for (const [engine, image] of Object.entries({ native: reference, widmo: actual })) {
      for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
      writeFileSync(join(output, engine + "-" + label + ".png"), PNG.sync.write(image));
    }
  }
}
writeFileSync(join(output, "metrics.json"), JSON.stringify(results, null, 2) + "\n");
