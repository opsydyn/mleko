// Tests how projectM groups the warp coordinates of Flexi + bdrv - what to do [Phat edit] against
// values read out of projectM itself.
//
//   bun lanes.ts [READOUT_DIRECTORY]
//
// The directory holds frame 15 of copies of the original with its shape off, each writing one value
// of its warp shader as a colour, 24 bits at a time: uv.x and its whole part, uv_orig.x, both lanes
// of uv_y, the x of `uv_y + float2(1,0)*d`, both lanes of my_uv, |dx|, |dy| and their signs.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";

const directory = process.argv[2] ?? join(import.meta.dir, "readout");
const bytes = (name: string) => PNG.sync.read(readFileSync(join(directory, name + ".png"))).data;
// A pixel's red, green and blue bytes are one 24-bit number; two images give 48 bits of a value.
const value = (name: string) => {
  const high = bytes(name + "-high");
  const low = bytes(name + "-low");
  const out = new Float64Array(high.length / 4);
  for (let i = 0, j = 0; i < high.length; i += 4, j++)
    out[j] =
      (high[i]! * 65536 + high[i + 1]! * 256 + high[i + 2]!) / 2 ** 24 +
      (low[i]! * 65536 + low[i + 1]! * 256 + low[i + 2]!) / 2 ** 48;
  return out;
};

// float32 arithmetic on doubles. A product of two float32 values is exact in a double; a fused
// multiply-add is rounded once from the exact sum.
const f = Math.fround;
const scale = 2 ** 160;
const fma = (a: number, b: number, c: number) => {
  let n = BigInt(a * b * scale) + BigInt(c * scale);
  if (n === 0n) return 0;
  const negative = n < 0n;
  if (negative) n = -n;
  const extra = n.toString(2).length - 24;
  let shift = 0n;
  if (extra > 0) {
    shift = BigInt(extra);
    const kept = n >> shift;
    const rest = n - (kept << shift);
    const half = 1n << (shift - 1n);
    n = rest > half || (rest === half && kept & 1n) ? kept + 1n : kept;
  }
  const result = Number(n) * 2 ** (Number(shift) - 160);
  return negative ? -result : result;
};

const uvFraction = value("uv-x");
// Written as (floor(uv.x) + 2)/8.
const uvWhole = value("uv-whole");
const orig = value("uv-orig-x");
const heldX = value("uv-y-x");
const heldY = value("uv-y-y");
const plusD = value("plus-d-x");
const coordinateX = value("my-uv-x");
const coordinateY = value("my-uv-y");
const absDx = value("abs-dx");
const absDy = value("abs-dy");
const signs = value("signs");

const t = f(0.02);
const k = f(0.99);
const texel = [f(1 / 640), f(1 / 400)] as const;
const d = f(texel[0] * 12);
const count = { read: 0, held: 0, plusRounded: 0, plusFolded: 0 };
const lane = [
  { rounded: 0, fused: 0 },
  { rounded: 0, fused: 0 },
];
let interior = 0;
// The borders are drawn over the readout, so only the interior is compared.
for (let y = 30; y < 370; y++)
  for (let x = 40; x < 600; x++) {
    const i = y * 640 + x;
    interior += 1;
    const dx = signs[i]! >= 0.5 ? absDx[i]! : -absDx[i]!;
    const dy = signs[i]! % 0.5 >= 0.25 ? absDy[i]! : -absDy[i]!;
    for (const [index, held, offset, coordinate] of [
      [0, heldX[i]!, dx, coordinateX[i]!],
      [1, heldY[i]!, dy, coordinateY[i]!],
    ] as const) {
      const product = f(offset * texel[index]!);
      if (f(held + f(product * 48)) === coordinate) lane[index]!.rounded += 1;
      if (fma(product, 48, held) === coordinate) lane[index]!.fused += 1;
    }
    // The readout holds a value's fraction, which is exact only where the value is not negative.
    const whole = Math.round(uvWhole[i]! * 8) - 2;
    if (whole < 0) continue;
    const uv = whole + uvFraction[i]!;
    const e = f(fma(uv, t, fma(-orig[i]!, t, orig[i]!)) - 0.5);
    count.read += 1;
    if (fma(e, k, 0.5) === heldX[i]) count.held += 1;
    if (f(heldX[i]! + d) === plusD[i]) count.plusRounded += 1;
    if (fma(e, k, f(0.5 + d)) === plusD[i]) count.plusFolded += 1;
  }
console.log(`uv_y.x, over the ${count.read} interior pixels whose uv is not negative:`);
console.log(`  fma(e, 0.99, 0.5) equals projectM's at ${count.held}`);
console.log(`uv_y.x + d.x:`);
console.log(`  round(uv_y.x) + d.x equals projectM's at ${count.plusRounded}`);
console.log(`  fma(e, 0.99, 0.5 + d.x) equals it at ${count.plusFolded}`);
for (const [index, name] of ["x", "y"].entries()) {
  console.log(`my_uv.${name}, over ${interior} interior pixels:`);
  console.log(`  uv_y + round(p*48) equals projectM's at ${lane[index]!.rounded}`);
  console.log(`  fma(p, 48, uv_y) equals it at ${lane[index]!.fused}`);
}
