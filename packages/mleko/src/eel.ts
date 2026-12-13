import type { MilkProfile } from "./fidelity";
import { eelRandom } from "./eel-random";
// Compile immutable expression closures over a preset-local numeric register bank.
export type Registers = Record<string, number>;
export const registers = (): Registers => Object.create(null);
type Read = (state: Registers) => number;
/**
 * projectM's `(int)` cast as arm64 performs it: toward zero, clamped to the 32-bit range, with NaN
 * as zero. Truncation alone would let a huge dividend keep its exact remainder.
 */
const int32 = (value: number) =>
  value >= 2147483647 ? 2147483647 : value <= -2147483648 ? -2147483648 : Math.trunc(value) || 0;
// The double-precision 4.1.8 evaluator uses signed 64-bit remainder.
// Stay in Number for ordinary inputs. INT64_MAX itself rounds up as a double.
const limit64 = 2 ** 63;
const int64 = (n: number) =>
  n >= limit64 ? 9223372036854775807n : n <= -limit64 ? -9223372036854775808n : BigInt(n);
function wideRemainder(left: number, right: number) {
  const a = Math.trunc(left) || 0;
  const b = Math.trunc(right) || 0;
  if (!b) return 0;
  if (Math.abs(a) >= limit64 || Math.abs(b) >= limit64) return Number(int64(a) % int64(b));
  return a % b || 0;
}
function int64Literal(token: string) {
  const n = BigInt(token);
  return n > 9223372036854775807n ? 9223372036854775807n : n;
}
function wideAnd(a: number, b: number) {
  if (Math.abs(a) < 2 ** 31 && Math.abs(b) < 2 ** 31) return a & b;
  return Number(int64(Math.trunc(a) || 0) & int64(Math.trunc(b) || 0));
}
const replayUnary = {
  bnot: (a: number) => Number(Math.abs(a) < 1e-300),
  sin: Math.sin,
  sqr: (x: number) => x * x,
  atan: Math.atan,
  asin: Math.asin,
  acos: Math.acos,
  // projectM's evaluator gives -1 for a NaN of either sign, measured through a readout.
  sign: (x: number) => (Number.isNaN(x) ? -1 : Math.sign(x)),
  log10: Math.log10,
  cos: Math.cos,
  abs: Math.abs,
  sqrt: Math.sqrt,
  floor: Math.floor,
  // projectM registers int() as floor, so negative fractions round down.
  int: Math.floor,
  exp: Math.exp,
  log: Math.log,
  tan: Math.tan,
};
const replayBinary = {
  sigmoid: (value: number, slope: number) => {
    const denominator = 1 + Math.exp(-value * slope);
    // A defined denominator is at least one. Native EEL returns zero for NaN.
    return denominator >= 1 ? 1 / denominator : 0;
  },
  band: (a: number, b: number) => Number(Math.abs(a) > 0.00001 && Math.abs(b) > 0.00001),
  bor: (a: number, b: number) => Number(Math.abs(a) > 0.00001 || Math.abs(b) > 0.00001),
  // projectM's min and max return the other operand when one is NaN, as fmin and fmax do.
  min: (a: number, b: number) => (Number.isNaN(a) ? b : Number.isNaN(b) ? a : Math.min(a, b)),
  max: (a: number, b: number) => (Number.isNaN(a) ? b : Number.isNaN(b) ? a : Math.max(a, b)),
  pow: Math.pow,
  atan2: Math.atan2,
  above: (a: number, b: number) => Number(a > b),
  below: (a: number, b: number) => Number(a < b),
  equal: (a: number, b: number) => Number(Math.abs(a - b) < 1e-300),
};
// projectM-eval 4.1.8 TreeFunctions.c uses a shared close factor and
// guards real-domain operations before their results enter feedback.
const closeFactor = 1e-5;
const authenticUnary = {
  ...replayUnary,
  bnot: (x: number) => Number(Math.abs(x) < closeFactor),
  sqrt: (x: number) => Math.sqrt(Math.abs(x)),
  asin: (x: number) => (Math.abs(x) > 1 ? 0 : Math.asin(x)),
  acos: (x: number) => (Math.abs(x) > 1 ? 0 : Math.acos(x)),
  log: (x: number) => (x <= 0 ? 0 : Math.log(x)),
  log10: (x: number) => (x <= 0 ? 0 : Math.log10(x)),
};
const authenticBinary = {
  ...replayBinary,
  equal: (a: number, b: number) => Number(Math.abs(a - b) < closeFactor),
  pow: (a: number, b: number) => {
    if (Math.abs(a) < closeFactor && b < 0) return 0;
    const result = Math.pow(a, b);
    return Number.isNaN(result) ? 0 : result;
  },
};
export function compileEquations(
  source: string,
  random = eelRandom().next,
  profile: MilkProfile = "authentic",
) {
  const authentic = profile === "authentic";
  const unary = authentic ? authenticUnary : replayUnary;
  const binary = authentic ? authenticBinary : replayBinary;
  const divisorThreshold = authentic ? closeFactor : 1e-300;
  const statements = source
    .replace(/\/\/[^\n]*/g, "")
    .split(";")
    .map((x) => x.trim())
    .filter(Boolean);
  if (statements.length > 256) throw new Error("Equation block exceeds 256 assignments");
  let operations = 0;
  const assignments = statements.map((statement) => {
    const match = /^([a-z_][a-z_0-9]*)\s*=\s*(.+)$/is.exec(statement.toLowerCase());
    const expression = match?.[2] ?? statement.toLowerCase();
    const tokens =
      expression.match(/(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|[a-z_][a-z_0-9]*|[^\s]/g) ?? [];
    // Delimiters affect parsing depth, but produce no per-frame evaluator calls.
    const cost = tokens.filter((t) => t !== "(" && t !== ")" && t !== ",").length + Number(!!match);
    if (tokens.length > 512 || cost > 256) throw new Error("Equation exceeds its operation budget");
    operations += cost;
    let at = 0;
    const take = (t: string) => {
      if (tokens[at++] !== t) throw new Error("Expected " + t + " in " + statement.slice(0, 80));
    };
    function atom(): Read {
      const token = tokens[at++];
      if (!token) throw new Error("Incomplete equation");
      if (token === "-") {
        const read = atom();
        return (s) => -read(s);
      }
      if (token === "+") return atom();
      if (token === "(") {
        const read = sum();
        take(")");
        return read;
      }
      if (/^[.\d]/.test(token) && Number.isFinite(Number(token))) {
        // 4.1.8 scans digit-only tokens with macOS atoi (strtol then signed int).
        // Decimal and exponent forms still enter the evaluator as doubles.
        const n =
          profile === "authentic" && /^\d+$/.test(token) && token.length >= 10
            ? Number(BigInt.asIntN(32, int64Literal(token)))
            : Number(token);
        return () => n;
      }
      if (!/^[a-z_]\w*$/.test(token)) throw new Error("Unexpected equation token " + token);
      if (tokens[at] !== "(") return (s) => s[token] ?? 0;
      take("(");
      const a = sum();
      if (token === "rand") {
        take(")");
        return (s) => random(a(s));
      }
      if (Object.hasOwn(unary, token)) {
        take(")");
        const f = unary[token as keyof typeof unary];
        return (s) => f(a(s));
      }
      take(",");
      const b = sum();
      if (token === "if") {
        take(",");
        const c = sum();
        take(")");
        return (s) => (a(s) !== 0 ? b(s) : c(s));
      }
      take(")");
      if (!Object.hasOwn(binary, token)) throw new Error("Unsupported equation function " + token);
      // The pinned native evaluator reports unordered operands as below in either order.
      if (token === "below") return (s) => Number(!(a(s) >= b(s)));
      const f = binary[token as keyof typeof binary];
      return (s) => f(a(s), b(s));
    }
    function remainder(): Read {
      let read = atom();
      // projectM 4.1.3 Scanner.l returns the remainder token for single ampersand.
      while (tokens[at] === "%" || (!authentic && tokens[at] === "&")) {
        at++;
        const a = read,
          b = atom();
        if (authentic) {
          read = (s) => wideRemainder(a(s), b(s));
          continue;
        }
        read = (s) => {
          // projectM reads the dividend first, which orders any rand draws.
          const dividend = int32(a(s));
          const divisor = int32(b(s));
          // `| 0` drops the negative zero that C's integer remainder never produces.
          return divisor ? (dividend % divisor) | 0 : 0;
        };
      }
      return read;
    }
    function product(): Read {
      let read = remainder();
      while (tokens[at] === "*" || tokens[at] === "/") {
        const op = tokens[at++],
          a = read,
          b = remainder();
        read =
          op === "*"
            ? (s) => a(s) * b(s)
            : (s) => {
                const numerator = a(s);
                const v = b(s);
                return Math.abs(v) < divisorThreshold ? 0 : numerator / v;
              };
      }
      return read;
    }
    function sum(): Read {
      let read = addition();
      while (tokens[at] === "&") {
        at++;
        const a = read,
          b = addition();
        read = (s) => wideAnd(a(s), b(s));
      }
      return read;
    }
    function addition(): Read {
      let read = product();
      while (tokens[at] === "+" || tokens[at] === "-") {
        const op = tokens[at++],
          a = read,
          b = product();
        read = op === "+" ? (s) => a(s) + b(s) : (s) => a(s) - b(s);
      }
      return read;
    }
    const read = sum();
    if (at !== tokens.length) throw new Error("Unexpected equation token " + tokens[at]);
    if (!match) return read;
    const name = match[1]!;
    return (s: Registers) => {
      const n = read(s);
      // projectM's evaluator stores a domain error and later statements read it.
      s[name] = n;
    };
  });
  return Object.assign(
    (s: Registers) => {
      for (const assign of assignments) assign(s);
    },
    { operations },
  );
}
