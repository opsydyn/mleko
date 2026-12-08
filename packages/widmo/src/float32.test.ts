import fc from "fast-check";
import { expect, it } from "vitest";
import golden from "./atan2f.golden.json";
import { atan2f, fma32, sincosf } from "./float32";
import sincos from "./sincosf.golden.json";

// The exact value of a finite float32, as an odd-or-zero integer times a power of two.
function exact(value: number): readonly [bigint, number] {
  if (value === 0) return [0n, 0];
  let exponent = 0;
  let mantissa = value;
  while (!Number.isInteger(mantissa)) {
    mantissa *= 2;
    exponent--;
  }
  return [BigInt(mantissa), exponent];
}

// a*b + c computed exactly and rounded once to float32, ties to even.
function reference(a: number, b: number, c: number): number {
  const [am, ae] = exact(a);
  const [bm, be] = exact(b);
  const [cm, ce] = exact(c);
  const exponent = Math.min(ae + be, ce);
  const sum = ((am * bm) << BigInt(ae + be - exponent)) + (cm << BigInt(ce - exponent));
  const magnitude = sum < 0n ? -sum : sum;
  const extra = magnitude.toString(2).length - 24;
  if (extra <= 0) return Number(sum) * 2 ** exponent;
  const half = 1n << BigInt(extra - 1);
  const remainder = magnitude & ((1n << BigInt(extra)) - 1n);
  let kept = magnitude >> BigInt(extra);
  if (remainder > half || (remainder === half && (kept & 1n) === 1n)) kept++;
  return (sum < 0n ? -1 : 1) * Number(kept) * 2 ** (exponent + extra);
}

const float32 = fc
  .tuple(fc.integer({ min: -(2 ** 24) + 1, max: 2 ** 24 - 1 }), fc.integer({ min: -40, max: 8 }))
  .map(([mantissa, exponent]) => mantissa * 2 ** exponent);

it("rounds a fused float32 multiply-add once", () => {
  fc.assert(
    fc.property(float32, float32, float32, (a, b, c) => {
      expect(fma32(a, b, c)).toBe(reference(a, b, c));
    }),
    { numRuns: 20000 },
  );
});

it("resolves a float32 tie by the part a float64 sum drops", () => {
  // The exact sum lies 2^-60 below the tie between 1 + 2^-23 and 1 + 2^-22. A float64 sum
  // lands on the tie, which then rounds to the even neighbour above.
  const a = 1 + 2 ** -18;
  const b = 2 ** -24 * (1 - 2 ** -18);
  const c = 1 + 2 ** -23;
  expect(Math.fround(a * b + c)).toBe(1 + 2 ** -22);
  expect(fma32(a, b, c)).toBe(1 + 2 ** -23);
  expect(fma32(-a, b, -c)).toBe(-(1 + 2 ** -23));
  // Here the product is itself a tie above an even neighbour, and the addend lifts it.
  const d = 1 + 2 ** -12;
  expect(Math.fround(d * d + 2 ** -60)).toBe(1 + 2 ** -11);
  expect(fma32(d, d, 2 ** -60)).toBe(1 + 2 ** -11 + 2 ** -23);
});

it("keeps exact and special float32 results", () => {
  expect(fma32(3, 5, 7)).toBe(22);
  expect(fma32(0.5, 0.5, 0)).toBe(0.25);
  expect(fma32(2, 3, -6)).toBe(0);
  expect(fma32(2 ** 100, 2 ** 100, 0)).toBe(Infinity);
  expect(fma32(Number.NaN, 1, 1)).toBeNaN();
});

// macOS libm's atan2f on the reference Apple M4 Pro, as bit patterns. The samples cover every
// octant, the diagonals, signed zeros and ratios near 2^-22; the vertices are projectM's warp mesh.
const bitsOf = (value: number) => new Uint32Array(Float32Array.of(value).buffer)[0]!;

it("matches the reference host's atan2f bit for bit", () => {
  // The reference read each decimal operand as a float32.
  for (const [y, x, bits] of golden.samples) {
    const [fy, fx] = [Math.fround(y!), Math.fround(x!)];
    expect(bitsOf(atan2f(fy, fx)), `atan2f(${fy}, ${fx})`).toBe(bits);
  }
});

it.each(Object.keys(golden.vertices))(
  "gives projectM's atan2f at every warp vertex at %s",
  (size) => {
    const [width, height] = size.split("x").map(Number) as [number, number];
    const aspectX = Math.fround(Math.min(1, width / height));
    const aspectY = Math.fround(Math.min(1, height / width));
    const expected = golden.vertices[size as keyof typeof golden.vertices];
    for (let row = 0; row <= 24; row++)
      for (let column = 0; column <= 32; column++) {
        const x = Math.fround((column / 16 - 1) * aspectX);
        const y = Math.fround(Math.fround(Math.fround(row / 24) * 2 - 1) * aspectY);
        const angle = row === 12 && column === 16 ? 0 : atan2f(y, x);
        expect(bitsOf(angle), `vertex ${column}, ${row}`).toBe(expected[row * 33 + column]);
      }
  },
);

// macOS __sincosf on the reference Apple M4 Pro, as bit patterns of the angle, sine and cosine.
// Clang folds projectM's sinf and cosf of one shape corner angle into this one call. Most
// samples are corner angles where it misses the nearest float32 of the sine or the cosine.
it("matches the reference host's __sincosf bit for bit", () => {
  const angle = new Float32Array(1);
  const view = new Uint32Array(angle.buffer);
  for (const [input, sine, cosine] of sincos.samples) {
    view[0] = input!;
    const [s, c] = sincosf(angle[0]!);
    expect([bitsOf(s), bitsOf(c)], `__sincosf(${angle[0]})`).toEqual([sine, cosine]);
  }
});
