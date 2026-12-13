const bits = new Uint32Array(1);
const float = new Float32Array(bits.buffer);

// The float32 next to a finite float32, toward +Infinity or -Infinity.
function neighbour(value: number, up: boolean): number {
  if (value === 0) {
    bits[0] = 1;
    return up ? float[0]! : -float[0]!;
  }
  float[0] = value;
  bits[0] = bits[0]! + (value > 0 === up ? 1 : -1);
  return float[0]!;
}

/**
 * a*b + c rounded once to float32, as a fused multiply-add computes it. The operands must be
 * float32 values.
 *
 * The product of two float32 values is exact in float64, so the float64 sum is the exact result
 * rounded once. Rounding that again to float32 goes wrong only when the float64 sum lands exactly
 * halfway between two float32 values and the part it dropped lay on one side. The dropped part is
 * recovered exactly and decides the tie.
 */
export function fma32(a: number, b: number, c: number): number {
  const product = a * b;
  const sum = product + c;
  const rounded = Math.fround(sum);
  if (rounded === sum || !Number.isFinite(rounded)) return rounded;
  const part = sum - product;
  const dropped = product - (sum - part) + (c - part);
  if (dropped === 0) return rounded;
  const other = neighbour(rounded, sum > rounded);
  if (sum - rounded !== other - sum) return rounded;
  return dropped > 0 === other > rounded ? other : rounded;
}

const doubleView = new DataView(new ArrayBuffer(8));

// The float64 with these IEEE bits.
function double(bits: bigint): number {
  doubleView.setBigUint64(0, bits);
  return doubleView.getFloat64(0);
}

// A finite nonzero float64 as an integer times a power of two.
function parts(value: number): readonly [bigint, number] {
  doubleView.setFloat64(0, value);
  const bits = doubleView.getBigUint64(0);
  const field = Number((bits >> 52n) & 0x7ffn);
  const fraction = bits & 0xfffffffffffffn;
  const mantissa = field === 0 ? fraction : fraction | 0x10000000000000n;
  return [bits >> 63n ? -mantissa : mantissa, (field === 0 ? 1 : field) - 1075];
}

/**
 * a*b + c rounded once to float64, ties to even, as the Arm `fmla` instruction computes it. The
 * operands and the result must be finite and normal.
 */
function fma64(a: number, b: number, c: number): number {
  if (a === 0 || b === 0) return c;
  const [am, ae] = parts(a);
  const [bm, be] = parts(b);
  const [cm, ce] = c === 0 ? [0n, ae + be] : parts(c);
  const exponent = Math.min(ae + be, ce);
  const sum = ((am * bm) << BigInt(ae + be - exponent)) + (cm << BigInt(ce - exponent));
  if (sum === 0n) return 0;
  const magnitude = sum < 0n ? -sum : sum;
  const extra = Math.max(0, magnitude.toString(2).length - 53);
  let kept = magnitude >> BigInt(extra);
  if (extra > 0) {
    const half = 1n << BigInt(extra - 1);
    const remainder = magnitude & ((1n << BigInt(extra)) - 1n);
    if (remainder > half || (remainder === half && (kept & 1n) === 1n)) kept++;
  }
  const scale = exponent + extra;
  const value = Number(kept) * 2 ** Math.trunc(scale / 2) * 2 ** (scale - Math.trunc(scale / 2));
  return sum < 0n ? -value : value;
}

// The constants of the rational approximation in macOS libm's atan2f.
const atanTerms = [
  0x4002609372076e2cn,
  0xc00792d5bf17c0bcn,
  0x40038f4c070b63c1n,
  0x4015e43168d7c2b6n,
  0x3f953db49b9fcf6bn,
  0xc013e370146726b3n,
  0x400e4fa479729042n,
  0x401ae0fb08f2dc00n,
  0x3f680bc0fe23203dn,
].map(double);
const pi = double(0x400921fb54442d18n),
  halfPi = double(0x3ff921fb54442d18n),
  quarterPi = double(0x3fe921fb54442d18n),
  threeQuarterPi = double(0x4002d97c7f3321d2n),
  // The pi the function returns for a ratio below 2^-22 left of the axis.
  roundedPi = double(0x400921fb40080000n);

// The arctangent of a ratio within [-1, 1], evaluated in pairs as the library does.
function atanRatio(r: number): number {
  const [c0, c1, c2, c3, c4, c5, c6, c7, c8] = atanTerms as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const s = r * r;
  const a0 = fma64(s + c0, s, c2),
    a1 = fma64(s + c1, s, c3);
  const b0 = fma64(s + c4, s, c6),
    b1 = fma64(s + c5, s, c7);
  return a0 * b0 * c8 * (a1 * b1 * r);
}

/**
 * The float32 atan2f of macOS libm on Apple silicon, the reference host's, bit for bit. It
 * divides the smaller coordinate by the larger in float64, evaluates a rational approximation and
 * rounds once to float32, so it differs from the nearest float32 of the true angle at a few
 * inputs. The operands must be float32 values.
 */
export function atan2f(y: number, x: number): number {
  if (Number.isNaN(y) || Number.isNaN(x)) return y + x;
  let angle: number;
  if (y < x) {
    if (-x < y) angle = atanRatio(y / x);
    else if (-x === y) angle = -quarterPi;
    else angle = -halfPi - atanRatio(x / y);
  } else if (y === x) {
    if (y < 0) angle = -threeQuarterPi;
    else if (y > 0) angle = quarterPi;
    else if (!Object.is(x, -0)) return y;
    else angle = Object.is(y, -0) ? -roundedPi : roundedPi;
  } else if (-x < y) angle = halfPi - atanRatio(x / y);
  else if (-x === y) angle = threeQuarterPi;
  else {
    const r = y / x;
    const negative = y < 0 || Object.is(y, -0);
    if (Math.abs(r) < 2 ** -22) angle = negative ? -roundedPi : roundedPi;
    else angle = atanRatio(r) + (negative ? -pi : pi);
  }
  return Math.fround(angle);
}

// Reduction by π for large arguments: for each exponent of the float32 argument, the next bits
// of 1/π as a high and a low float64, so that their products with the argument keep only the
// fraction of a half turn that matters.
const piReciprocalBits: readonly (readonly [bigint, bigint])[] = [
  [0x3fd45f306e000000n, 0xbdeb1bbead603d8bn],
  [0x3fd45f306e000000n, 0xbdeb1bbead603d8bn],
  [0x3fd45f306e000000n, 0xbdeb1bbead603d8bn],
  [0x3fd45f306e000000n, 0xbdeb1bbead603d8bn],
  [0x3fd45f306e000000n, 0xbdeb1bbead603d8bn],
  [0x3fd45f306e000000n, 0xbdeb1bbead603d8bn],
  [0x3fd45f306e000000n, 0xbdeb1bbead603d8bn],
  [0x3fd45f306e000000n, 0xbdeb1bbead603d8bn],
  [0x3fd45f306e000000n, 0xbdeb1bbead603d8bn],
  [0x3fd45f306e000000n, 0xbdeb1bbead603d8bn],
  [0x3fd45f306e000000n, 0xbdeb1bbead603d8bn],
  [0x3fd45f306e000000n, 0xbdeb1bbead603d8bn],
  [0xbfc7419f24000000n, 0xbdeb1bbead603d8bn],
  [0xbfad067c92000000n, 0x3dc391054a7f09d6n],
  [0x3f77cc1b72000000n, 0x3d9c882a53f84eb0n],
  [0xbf6067c91b000000n, 0xbd6bbead603d8a83n],
  [0xbf09f246c7000000n, 0x3d0054a7f09d5f48n],
  [0xbf09f246c7000000n, 0x3d0054a7f09d5f48n],
  [0xbf09f246c7000000n, 0x3d0054a7f09d5f48n],
  [0x3ee836e4e4000000n, 0x3d0054a7f09d5f48n],
  [0xbecf246c6f000000n, 0x3ca529fc2757d1f5n],
  [0x3e7b727221000000n, 0xbc95ac07b1505c16n],
  [0x3e7b727221000000n, 0xbc95ac07b1505c16n],
  [0xbe5236377d000000n, 0xbc76b01ec5417056n],
  [0x3e4b939105000000n, 0x3c629fc2757d1f53n],
  [0xbe21b1bbeb000000n, 0x3c34fe13abe8fa9an],
  [0xbdeb1bbead000000n, 0xbc080f62a0b82b2dn],
  [0xbdeb1bbead000000n, 0xbc080f62a0b82b2dn],
  [0x3dc391054a000000n, 0x3befc2757d1f534en],
  [0x3d9c882a54000000n, 0xbb7ec54170565912n],
  [0xbd6bbead60000000n, 0xbb7ec54170565912n],
  [0xbd6bbead60000000n, 0xbb7ec54170565912n],
  [0x3d41054a7f000000n, 0x3b33abe8fa9a6ee0n],
  [0x3d0054a7f1000000n, 0xbb28a82e0acb223fn],
  [0x3d0054a7f1000000n, 0xbb28a82e0acb223fn],
  [0x3ca529fc27000000n, 0x3ac5f47d4d377037n],
  [0x3ca529fc27000000n, 0x3ac5f47d4d377037n],
  [0x3ca529fc27000000n, 0x3ac5f47d4d377037n],
  [0x3c84a7f09d000000n, 0x3aa7d1f534ddc0dbn],
  [0x3c629fc275000000n, 0x3a8f47d4d377036en],
  [0x3c34fe13ac000000n, 0xba370565911f924fn],
  [0xbc2603d8a8000000n, 0xba370565911f924fn],
  [0xbc080f62a1000000n, 0x3a21f534ddc0db63n],
  [0x3befc2757d000000n, 0x39ef534ddc0db629n],
  [0xbb7ec54170000000n, 0xb99596447e493ad5n],
  [0xbb7ec54170000000n, 0xb99596447e493ad5n],
  [0xbb7ec54170000000n, 0xb99596447e493ad5n],
  [0x3b33abe8fb000000n, 0xb9596447e493ad4dn],
  [0x3b33abe8fb000000n, 0xb9596447e493ad4dn],
  [0xbb28a82e0b000000n, 0x393a6ee06db14acdn],
  [0x3b0d5f47d5000000n, 0xb916447e493ad4cen],
  [0xbad505c159000000n, 0xb8f911f924eb5336n],
  [0x3ac5f47d4d000000n, 0x38dbb81b6c52b328n],
  [0x3aa7d1f535000000n, 0xb8b11f924eb53362n],
  [0x3a8f47d4d3000000n, 0x38adc0db6295993cn],
  [0xba37056591000000n, 0xb83f924eb53361den],
  [0xba37056591000000n, 0xb83f924eb53361den],
  [0x3a21f534de000000n, 0xb83f924eb53361den],
  [0x39ef534ddc000000n, 0x37db6c52b3278872n],
  [0x39ef534ddc000000n, 0x37db6c52b3278872n],
  [0xb99596447e000000n, 0xb7b24eb53361de38n],
  [0xb99596447e000000n, 0xb7b24eb53361de38n],
  [0x3984d37703000000n, 0x37ab6295993c4390n],
  [0x39634ddc0e000000n, 0xb78275a99b0ef1bfn],
];
const piReciprocal = piReciprocalBits.map(([high, low]) => [double(high), double(low)] as const);
const twoOverPi = double(0x3fe45f306dc9c883n);
const [p0, p1, p2, p3, p4, p5, p6, p7, p8, p9] = [
  0xc02c3d3ee4f8713fn,
  0xc020bc0396540c13n,
  0xc02ef09ab49e3a5bn,
  0xc02d6f5ade6c8c37n,
  0x3f24bc899499342cn,
  0x3f4d9c364e9721d5n,
  0x40444921a30f0d80n,
  0x401d78212789bc11n,
  0x406e97264e36bd93n,
  0x4062c6b9c7f88fa0n,
].map(double) as [number, number, number, number, number, number, number, number, number, number];

// Round half to even, as the hardware's conversions do.
function nearest(value: number): number {
  const rounded = Math.round(value);
  return rounded - value === 0.5 && rounded % 2 !== 0 ? rounded - 1 : rounded;
}

// The low two bits of a whole float64, as a signed 64-bit conversion that saturates gives them.
function quadrantOf(whole: number): number {
  if (whole >= 2 ** 63) return 3;
  if (whole < -(2 ** 63)) return 0;
  return Number(BigInt.asUintN(2, BigInt(whole)));
}

const tinyBits = 0x39800000,
  reducedLimitBits = 0x42f00000,
  infinityBits = 0x7f800000;

/**
 * The float32 sine and cosine of macOS libm's __sincosf_stret on Apple silicon, bit for bit. The
 * compiler calls it in place of sinf and cosf of the same angle. It reduces the argument to a
 * fraction of a quarter turn in float64, by a table of 1/π bits for large arguments, evaluates two
 * rational approximations and rounds each once to float32, so it can differ from sinf and cosf.
 * The operand must be a float32 value.
 */
export function sincosf(x: number): readonly [sine: number, cosine: number] {
  float[0] = x;
  const magnitude = bits[0]! & 0x7fffffff;
  if (magnitude >= infinityBits) return [NaN, NaN];
  if (magnitude < tinyBits)
    return [
      Math.fround(fma32(x, 2 ** 26, x) * 2 ** -26),
      Math.fround(Math.fround(2 ** 26 - Math.abs(x)) * 2 ** -26),
    ];
  let quarters: number, fraction: number;
  if (magnitude >= reducedLimitBits) {
    const [high, low] = piReciprocal[(magnitude >>> 24) - 0x40]!;
    const scaled = (x + x) * high;
    const whole = nearest(scaled);
    quarters = quadrantOf(whole);
    fraction = scaled - whole + (x + x) * low;
  } else {
    const scaled = x * twoOverPi;
    const whole = nearest(scaled);
    quarters = quadrantOf(whole);
    fraction = scaled - whole;
  }
  const z = fraction * fraction;
  let sine = Math.fround(fraction * p4 * fma64(z, z + p0, p6) * fma64(z, z + p2, p8));
  let cosine = Math.fround(p5 * fma64(z, z + p1, p7) * fma64(z, z + p3, p9));
  if (quarters & 2) {
    sine = -sine;
    cosine = -cosine;
  }
  return quarters & 1 ? [cosine, -sine] : [sine, cosine];
}
