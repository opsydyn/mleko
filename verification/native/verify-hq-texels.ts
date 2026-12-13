// Pass a native frame from noise-hq-texels.milk or noise-mq-texels.milk (pass mq as the second argument) rendered at 640 × 400.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { PNG } from "pngjs";
import { milkNoisePixels } from "../../packages/mleko/src/milk-noise";

const image = PNG.sync.read(readFileSync(process.argv[2]!));
if (image.width !== 640 || image.height !== 400) throw new Error("Expected a 640 × 400 capture");
const { width, height, data } = milkNoisePixels(process.argv[3] === "mq" ? "mq" : "hq");
const native = Buffer.alloc(width * height * 4);
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const at = (y * image.width + x) * 4;
    const out = (y * width + x) * 4;
    image.data.copy(native, out, at, at + 3);
    native[out + 3] = image.data[at + 4 * width]!;
  }
}
if (!native.equals(data)) throw new Error("Native and generated RGBA differ");
console.log(native.length, "matching bytes", createHash("sha256").update(native).digest("hex"));
