// Tests two roundings of projectM's GetBlur1 against the values read out of projectM itself.
//
//   bun rounding.ts [READOUT_DIRECTORY]
//
// The directory holds frame 80 of five copies of ORB - Inferno, each writing one value of its warp
// shader as a colour: the stored blur texel and the decoded sample, 24 bits at a time, and the
// constant 0.5, which shows the pixels something draws over after the warp.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";

const directory = process.argv[2] ?? join(import.meta.dir, "readout");
const image = (name: string) => PNG.sync.read(readFileSync(join(directory, name + ".png"))).data;
// A pixel's red, green and blue bytes are one 24-bit number; two images give 48 bits of a value.
const bits = (high: Uint8Array, low: Uint8Array, i: number) =>
  (BigInt(high[i]! * 65536 + high[i + 1]! * 256 + high[i + 2]!) << 24n) +
  BigInt(low[i]! * 65536 + low[i + 1]! * 256 + low[i + 2]!);

// Exact values are an integer times a power of two.
type Exact = readonly [mantissa: bigint, exponent: number];
const float32 = (value: number): Exact => {
  const rounded = Math.fround(value);
  const exponent = Math.floor(Math.log2(rounded)) - 23;
  return [BigInt(rounded / 2 ** exponent), exponent];
};
// Round to float32's 24 bits, ties to even.
const round = ([mantissa, exponent]: Exact): Exact => {
  const extra = mantissa.toString(2).length - 24;
  if (extra <= 0) return [mantissa, exponent];
  const shift = BigInt(extra);
  let kept = mantissa >> shift;
  const rest = mantissa - (kept << shift);
  const half = 1n << (shift - 1n);
  if (rest > half || (rest === half && kept & 1n)) kept += 1n;
  return [kept, exponent + extra];
};
const add = (a: Exact, b: Exact): Exact => {
  const exponent = Math.min(a[1], b[1]);
  return [(a[0] << BigInt(a[1] - exponent)) + (b[0] << BigInt(b[1] - exponent)), exponent];
};
const multiply = (a: Exact, b: Exact): Exact => [a[0] * b[0], a[1] + b[1]];
const scaled = ([mantissa, exponent]: Exact) =>
  exponent + 48 >= 0 ? mantissa << BigInt(exponent + 48) : mantissa >> BigInt(-exponent - 48);

// b1n=0.05 and b1x=1: projectM passes the width and the minimum as float32.
const minimum = float32(0.05);
const width = float32(1 - Math.fround(0.05));
const texelHigh = image("texel-high");
const texelLow = image("texel-low");
const sampleHigh = image("sample-high");
const sampleLow = image("sample-low");
const constant = image("constant");

let read = 0;
let drawnOver = 0;
let black = 0;
let apart = 0;
let fused = 0;
for (let i = 0; i < texelHigh.length; i += 4) {
  if (constant[i] !== 128 || constant[i + 1] !== 0 || constant[i + 2] !== 0) {
    drawnOver += 1;
    continue;
  }
  const texel = bits(texelHigh, texelLow, i);
  if (texel === 0n) {
    black += 1;
    continue;
  }
  read += 1;
  const sample = bits(sampleHigh, sampleLow, i);
  const value: Exact = [texel, -48];
  if (scaled(round(add(round(multiply(value, width)), minimum))) === sample) apart += 1;
  if (scaled(round(add(multiply(value, width), minimum))) === sample) fused += 1;
}
console.log(`${drawnOver} pixels drawn over after the warp, ${black} with a black texel`);
console.log(`of the other ${read}:`);
console.log(`  round(round(texel*width) + minimum) equals projectM's sample at ${apart}`);
console.log(`  round(texel*width + minimum) equals it at ${fused}`);
