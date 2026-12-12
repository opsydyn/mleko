import { shaderVectors } from "./shader-inputs";
// The tokenizer has already checked the shader vocabulary. Preserve arithmetic order
// and grouping while resolving the component counts used by HLSL conversions.
interface Value {
  readonly code: string;
  readonly width: number;
  readonly matrix?: boolean;
  readonly integer?: boolean;
  readonly groupedConstructor?: boolean;
  readonly operation?: string;
  readonly scalarProducts?: readonly [string, "+" | "-", string] | undefined;
  readonly storedRgbDifference?: boolean | undefined;
  readonly vectorScalarSum?: readonly [string, string] | undefined;
  /** True when the value reads a texture, directly or through its operands. */
  readonly sampled?: boolean | undefined;
  readonly literal?: boolean | undefined;
  /** The last operation added or subtracted a numeric literal, e.g. `uv - 0.5`. */
  readonly literalSum?: boolean | undefined;
  /** A vector constructor of numeric literals, e.g. `float2(0.4,0.74)`, or a local holding one. */
  readonly literalVector?: boolean | undefined;
  /** For a vector constructor of scalars, which lanes are varying products, e.g. `2*u*v`. */
  readonly productLanes?: readonly boolean[] | undefined;
  /** A two-lane product with a constructor of two scalars as a factor, e.g. `float2(dx,dy)*texsize.zw`. */
  readonly laneProduct?: boolean | undefined;
  /** Such a product scaled by a scalar literal: the product as emitted, and the literal. */
  readonly scaledLanes?: { readonly product: string; readonly literal: string } | undefined;
  /** For such a constructor plus a literal, or a local holding one, the product lanes. */
  readonly literalSumLanes?: readonly boolean[] | undefined;
  /** Constant over a frame: literals, uniforms and locals holding only those. */
  readonly frameConstant?: boolean | undefined;
  /** A varying product followed by a literal, e.g. `a * 0.1 + 0.03`, held apart for a compound sum. */
  readonly productLiteral?:
    | {
        readonly product: string;
        readonly rest: string;
        readonly operation: string;
        readonly literal: string;
      }
    | undefined;
  /** Such a sum, rounded, plus or less a term without a literal, e.g. `p * k + 0.5 + t`. */
  readonly literalThenTerm?:
    | {
        readonly product: string;
        readonly literal: number;
        readonly rest: string;
        readonly width: number;
      }
    | undefined;
  /** A numeric literal plus a varying product without a literal factor, which mult0 would keep
   * rounded, e.g. `0.5 + (uv - 0.5) * k`, directly or held in a local, with the product's factors
   * at the sum's width. */
  readonly literalProduct?: LiteralProduct | undefined;
  /** The value is the result of a cos call. */
  readonly cosine?: boolean | undefined;
  /** The two factors of a product, each at the product's width. */
  readonly factors?: readonly [string, string] | undefined;
  /** A product with a numeric literal factor. */
  readonly literalFactor?: boolean | undefined;
  /** A local whose last assignment was a varying product. */
  readonly storedProduct?: boolean | undefined;
  /** A local holding a sum of uniforms and literals with a literal term, e.g. `.9+.1*roam_cos`. */
  readonly storedConstantSum?: boolean | undefined;
  /** The last operation added or subtracted with a numeric literal on either side. */
  readonly literalTerm?: boolean | undefined;
  /** A uniform the shader does not assign, e.g. `texsize` or `q1`, a swizzle of one, or an
   * expression of uniforms and literals. */
  readonly uniform?: boolean | undefined;
  /** A vector less a scalar that projectM widens with a constructor, e.g. `a * 0.05 - length(b)`. */
  readonly widenedDifference?: boolean | undefined;
  /** A numeric literal less one or two terms, e.g. `0.03 - a - b * 0.05`. */
  readonly difference?: { readonly constant: string; readonly terms: readonly Value[] } | undefined;
  /** A sampled scalar plus or less a rounded varying product, e.g. `t - (t - b)*0.02`. */
  readonly termAndProduct?:
    | { readonly term: string; readonly operation: string; readonly product: string }
    | undefined;
}

export interface LiteralProduct {
  readonly literal: string;
  readonly factors: readonly [string, string];
}

// Observing the float bits keeps Metal from reassociating the value with later terms.
const observers = ["roundedScalar", "roundedUvOffset", "roundedRgb", "roundedVec4"];
export function observed(code: string, width: number): string {
  return observers[width - 1] + "(" + code + ")";
}

// Observes a product through modf, as the tangent barrier does, so Metal cannot fuse it into a sum.
// Metal folded arithmetic through the select barrier above in a measured warp shader.
export function roundedProduct(code: string, width: number): string {
  return "roundedProduct" + width + "(" + code + ")";
}

// Rounds a product that a sum then adds to a varying term. modf keeps the product from fusing into
// the sum. Metal could still add modf's whole part after the other term, rounding the sum twice,
// so the recombined product is also observed through its bits.
function roundedTerm(code: string, width: number): string {
  return "roundedTerm" + width + "(" + code + ")";
}

// A product rounded as fma(x, y, 0): Metal can see through a function that only observes the
// rounded value, and contract it into the sum it feeds, as in martin - lightning's `uv-zz*.02`.
function keptProduct(_value: Value, code: string, width: number): string {
  return roundedTerm(code, width);
}
function heldProduct(value: Value, code: string, width: number): string {
  const factors = value.operation === "*" && !value.storedProduct ? value.factors : undefined;
  if (!factors || value.width !== width) return roundedTerm(code, width);
  return (
    "fma(" +
    factors[0] +
    "," +
    factors[1] +
    "," +
    (width === 1 ? "0." : "vec" + width + "f(0.)") +
    ")"
  );
}

// A float32 as a WGSL literal that converts back to the same value.
function floatLiteral(value: number): string {
  const text = String(value);
  const literal = /[.e]/.test(text) ? text : text + ".0";
  return value < 0 ? "(" + literal + ")" : literal;
}

// Every shader variable and uniform reaches the parser with the m_ prefix, so a value without one
// that reads no texture is a constant.
function constant(value: Value): boolean {
  return Boolean(value.literal || value.literalVector || value.uniform || value.frameConstant);
}

export function varies(value: Pick<Value, "code" | "sampled">): boolean {
  return Boolean(value.sampled) || /\bm_/.test(value.code);
}

// A numeric literal, or a vector constructed from numeric literals, e.g. `float3(-0.6, 1, 2)`.
function literalOperand(value: Value): boolean {
  return Boolean(value.literal) || /^vec[234]f \( [-+\d.eE ,]+ \)$/.test(value.code);
}

function splat(code: string, value: Value, width: number): string {
  return value.width === 1 && width > 1 ? "vec" + width + "f(" + code + ")" : code;
}

export function truncate(value: Value, width: number): string {
  if (value.integer) return "f32(" + value.code + ")";
  return value.width > width ? "(" + value.code + ")." + "xyzw".slice(0, width) : value.code;
}

const uniformWidths = new Map([
  ["uv_orig", 2],
  ["aspect", 4],
  ["hue_shader", 3],
  ["texsize", 4],
  ["texsize_noise_lq", 4],
  ["texsize_noise_mq", 4],
  ["texsize_noise_hq", 4],
  ["rand_frame", 4],
  ["rand_preset", 4],
  ...Array.from(shaderVectors.keys(), (key): [string, number] => [key, 4]),
]);

export function resolveExpression(
  tokens: readonly string[],
  variables: ReadonlyMap<string, number>,
  matrices: ReadonlySet<string>,
  integers: ReadonlySet<string>,
  literalSums: ReadonlySet<string> = new Set(),
  products: ReadonlySet<string> = new Set(),
  uniforms: ReadonlySet<string> = new Set(),
  literalProducts: ReadonlyMap<string, LiteralProduct> = new Map(),
  constantSums: ReadonlySet<string> = new Set(),
  literalVectors: ReadonlySet<string> = new Set(),
  literalSumLanes: ReadonlyMap<string, readonly boolean[]> = new Map(),
  frameConstants: ReadonlySet<string> = new Set(),
  profile: import("./fidelity").MilkProfile = "authentic",
  rgbDifferences: ReadonlySet<string> = new Set(),
): Value {
  let index = 0;
  let enclosingCall = "";
  const typedIntegers = integers.size > 0 || tokens.includes("i32");
  function call(name: string): Value {
    const args: Value[] = [];
    const outer = enclosingCall;
    enclosingCall = name;
    while (index < tokens.length && tokens[index] !== ")") {
      const argument = expression();
      args.push(
        argument.integer && name !== "i32" ? { code: truncate(argument, 1), width: 1 } : argument,
      );
      if (tokens[index] !== ",") break;
      index++;
      if (tokens[index] === ")") throw new Error("Expected shader argument");
    }
    close();
    enclosingCall = outer;
    const sampled = name.startsWith("sample") || args.some((a) => a.sampled);
    if (name === "i32") {
      if (args.length !== 1 || args[0]!.width !== 1)
        throw new Error("Expected scalar integer cast");
      return { code: "i32(" + args[0]!.code + ")", width: 1, integer: true };
    }
    if (
      name.startsWith("sampleVolume") &&
      (args.length !== 1 || args[0]!.width < 3 || args[0]!.matrix)
    )
      throw new Error("Volume sampling requires three coordinates");
    if (name === "matrix2") {
      if (args.length === 1 && args[0]!.width === 4 && !args[0]!.matrix)
        return { code: "packedMatrix2(" + args[0]!.code + ")", width: 4, matrix: true };
      if (args.length !== 4 || args.some((a) => a.width !== 1))
        throw new Error("Expected four scalar matrix elements");
      return {
        code: "transpose(mat2x2f(" + args.map((a) => a.code).join(",") + "))",
        width: 4,
        matrix: true,
      };
    }
    if (name === "mul") {
      const [a, b] = args;
      if (
        args.length !== 2 ||
        !a ||
        !b ||
        !((a.width === 2 && b.matrix) || (a.matrix && b.width === 2))
      )
        throw new Error("Unsupported shader matrix product");
      return { code: "((" + a.code + ") * (" + b.code + "))", width: 2, sampled };
    }
    if (args.some((a) => a.matrix)) throw new Error("Unsupported matrix argument");
    if ((name === "sign" || name === "log") && args.length !== 1)
      throw new Error(name + " expects one shader argument");
    if (name === "normalize" && args.length === 1 && args[0]!.width === 1)
      return { code: "select(-1.0,1.0," + args[0]!.code + " >= 0.0)", width: 1, sampled };
    if (name === "tan" && args.length !== 1)
      throw new Error("tan expects one scalar or vector argument");
    if (name === "lum") {
      const input = args[0];
      if (!input || args.length !== 1) throw new Error("lum expects one shader argument");
      // projectM promotes the shorter vector for dot and fills missing lanes with zero.
      let color = input.code;
      if (input.width === 1) color = "vec3f(" + color + ")";
      if (input.width === 2) color = "vec3f(" + color + ",0.)";
      const weights = input.width === 4 ? "vec4f(0.32,0.49,0.29,0.)" : "vec3f(0.32,0.49,0.29)";
      return { code: "dot(" + color + "," + weights + ")", width: 1, sampled };
    }
    if (name === "clamp" && args.length !== 3)
      throw new Error("clamp expects three shader arguments");
    const argumentWidth = Math.max(1, ...args.map((a) => a.width));
    let width = argumentWidth;
    if (name === "dot" || name === "length" || name === "f32") width = 1;
    else if (/^vec[234]f$/.test(name)) width = Number(name[3]);
    else if (name.startsWith("sample"))
      width = /^(sampleMain|sampleNamed\d*|sampleBlur[123])$/.test(name) ? 3 : 4;
    if (name === "pow" && args.length === 2 && args.every((arg) => arg.width > 1))
      width = Math.min(args[0]!.width, args[1]!.width);
    const values = args.map((a, i) => {
      if (name.startsWith("sampleVolume") && i === 0) return truncate(a, 3);
      if (name.startsWith("sample") && i === 0)
        return a.width === 1 ? "vec2f(" + a.code + ")" : truncate(a, 2);
      // Native overloads broadcast scalars and fill missing vector lanes with zero.
      if (
        (name === "clamp" ||
          name === "min" ||
          name === "max" ||
          (name === "mix" && (i < 2 || a.width > 1))) &&
        a.width < width
      ) {
        const padding = a.width === 1 ? "" : ",0.".repeat(width - a.width);
        return "vec" + width + "f(" + a.code + padding + ")";
      }
      if (name === "pow" && a.width > width) return truncate(a, width);
      return name === "pow" && a.width === 1 && width > 1
        ? "vec" + width + "f(" + a.code + ")"
        : a.code;
    });
    if (name === "cross" && (args.length !== 2 || args.some((a) => a.width !== 3)))
      throw new Error("cross expects two three-component vectors");
    // 4.1.8 GLSLGenerator preserves negative bases for a literal exponent of one.
    if (
      profile === "authentic" &&
      name === "pow" &&
      args.length === 2 &&
      args[1]!.literal &&
      Number(args[1]!.code) === 1
    )
      return { code: "(" + values[0] + ")", width, sampled };
    // The reference compiler folds pow(x, 0) to 1, so later sums see a literal.
    if (name === "pow" && args.length === 2 && args[1]!.literal && Number(args[1]!.code) === 0)
      return width === 1
        ? { code: "1.0", width, literal: true }
        : { code: "vec" + width + "f(1.0)", width };
    if (name === "sqrt" || name === "rsqrt" || name === "log" || name === "pow") {
      if (args.length !== (name === "pow" ? 2 : 1))
        throw new Error("Unexpected shader argument count for " + name);
      const fn = name === "rsqrt" ? "inverseSqrt" : name;
      values[0] = "abs(" + values[0] + ")";
      return { code: fn + "(" + values.join(",") + ")", width, sampled };
    }
    // Native GLSL on the reference device returns the high bound for a reversed literal pair.
    if (
      name === "clamp" &&
      Number(args[1]!.code.replaceAll(" ", "")) > Number(args[2]!.code.replaceAll(" ", ""))
    )
      return {
        code: "min(max(" + values[0] + "," + values[1] + ")," + values[2] + ")",
        width,
        sampled,
      };
    return {
      code: name + " ( " + values.join(" , ") + " )",
      width,
      literalVector:
        /^vec[234]f$/.test(name) && args.every((a) => a.literal || a.literalVector)
          ? true
          : undefined,
      productLanes:
        /^vec[234]f$/.test(name) && args.length > 1 && args.every((a) => a.width === 1)
          ? args.map((a) => a.operation === "*" && !a.integer && varies(a))
          : undefined,
      // A vector built from a stored product holds that product's lanes, which mult0 keeps rounded.
      storedProduct:
        /^vec[234]f$/.test(name) && args.some((a) => a.storedProduct && a.width === 1)
          ? true
          : undefined,
      sampled,
      cosine: name === "cos",
    };
  }
  function close() {
    if (tokens[index++] !== ")") throw new Error("Expected closing shader parenthesis");
  }
  function operand(vectorProduct = false): Value {
    const token = tokens[index++];
    if (!token || token === "," || token === ")" || token === "*" || token === "/")
      throw new Error("Expected shader operand");
    if (token === "-" || token === "+") {
      const value = operand();
      if (value.matrix && token === "-") return { ...value, code: "(-1.0 * (" + value.code + "))" };
      return {
        ...value,
        vectorScalarSum: undefined,
        literal: undefined,
        difference: undefined,
        code: token + " " + value.code,
      };
    }
    let value: Value;
    if (token === "(") {
      const constructor =
        /^(?:vec[234]f|f32|i32)$/.test(tokens[index] ?? "") && tokens[index + 1] === "(";
      const start = index;
      const inner = expression();
      let compound = false;
      if (constructor) {
        let depth = 0;
        for (let i = start + 1; i < index; i++) {
          if (tokens[i] === "(") depth++;
          if (tokens[i] === ")" && --depth === 0) {
            compound = ["+", "-", "*", "/", "%", "<", ">", "<=", ">=", "==", "!="].includes(
              tokens[i + 1] ?? "",
            );
            break;
          }
        }
      }
      // projectM's GLSL generator broadcasts the first grouped scalar in a vector product.
      if (vectorProduct && inner.width === 1 && !inner.integer) {
        while (tokens[index] === ",") {
          index++;
          const next = expression();
          if (next.width !== 1 || next.integer) throw new Error("Expected grouped shader scalar");
        }
      }
      close();
      value = { ...inner, groupedConstructor: compound, code: "( " + inner.code + " )" };
    } else if (tokens[index] === "(") {
      index++;
      value = call(token);
    } else {
      const name = token.startsWith("m_") ? token.slice(2) : "";
      const integer = typedIntegers && (integers.has(name) || /^\d+$/.test(token));
      value = {
        matrix: matrices.has(name),
        integer,
        literalSum: literalSums.has(name),
        literalVector: literalVectors.has(name) || undefined,
        literalSumLanes: literalSumLanes.get(name),
        frameConstant: frameConstants.has(name) || undefined,
        literalProduct: literalProducts.get(name),
        storedProduct: products.has(name),
        storedRgbDifference: rgbDifferences.has(name),
        storedConstantSum: constantSums.has(name),
        uniform: name !== "" && name !== "uv_orig" && (!variables.has(name) || uniforms.has(name)),
        literal: !integer && /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(token),
        code: typedIntegers && /^\d+$/.test(token) ? "i32(" + token + ")" : token,
        width: variables.get(name) ?? uniformWidths.get(name) ?? 1,
      };
    }
    while (tokens[index] === "." || tokens[index] === "[") {
      if (tokens[index] === "[") {
        const lane = tokens[index + 1];
        if (
          value.matrix ||
          value.width < 2 ||
          !lane ||
          !/^[0-3]$/.test(lane) ||
          Number(lane) >= value.width ||
          tokens[index + 2] !== "]"
        )
          throw new Error("Invalid constant vector index");
        value = {
          code: value.code + "." + "xyzw"[Number(lane)],
          width: 1,
          sampled: value.sampled,
          uniform: value.uniform,
        };
        index += 3;
        continue;
      }

      if (value.matrix) throw new Error("Unsupported matrix swizzle");
      const mask = tokens[index + 1];
      if (!mask || !/^(?:[xyzw]{1,4}|[rgba]{1,4})$/.test(mask))
        throw new Error("Invalid shader swizzle");
      if (value.width === 1 && /^(?:x+|r+)$/.test(mask)) {
        if (mask.length > 1)
          value = {
            code: "vec" + mask.length + "f(" + truncate(value, 1) + ")",
            width: mask.length,
            sampled: value.sampled,
            uniform: value.uniform,
          };
      } else {
        const held = value.literalProduct;
        value = {
          code: value.code + " . " + mask,
          width: mask.length,
          sampled: value.sampled,
          literalSum: value.literalSum,
          literalProduct: held && {
            literal: held.literal,
            factors: ["(" + held.factors[0] + ") . " + mask, "(" + held.factors[1] + ") . " + mask],
          },
          uniform: value.uniform,
        };
      }
      index += 2;
    }
    return value;
  }
  function expression(minPrecedence = 1, vectorProduct = false): Value {
    let left = operand(vectorProduct);
    // ParseBinaryExpression resumes at priority zero after closing a compound
    // parenthesized type constructor. Preserve that tree in the emitted WGSL.
    const minimum = left.groupedConstructor ? 1 : minPrecedence;
    let regrouped = false;
    while (index < tokens.length) {
      const op = tokens[index]!;
      const comparison = ["<", ">", "<=", ">=", "==", "!="].includes(op);
      const precedence =
        op === "*" || op === "/" || (op === "%" && profile === "authentic")
          ? 4
          : op === "+" || op === "-"
            ? 3
            : op === "==" || op === "!="
              ? 1
              : comparison || op === "%"
                ? 2
                : 0;
      if (precedence < minimum) break;
      if (precedence < minPrecedence) regrouped = true;
      index++;
      const right = expression(precedence + 1, op === "*" && left.width > 1 && !left.matrix);
      if (left.matrix || right.matrix) throw new Error("Use mul for a matrix product");
      // HLSL keeps the common leading lanes of two vectors. A scalar spans all lanes.
      const width =
        left.width === 1 || right.width === 1
          ? Math.max(left.width, right.width)
          : Math.min(left.width, right.width);
      const integer = Boolean(left.integer && right.integer);
      const sampled = left.sampled || right.sampled;
      let a = integer ? left.code : truncate(left, width);
      let b = integer ? right.code : truncate(right, width);
      const unobserved = { a, b };
      // 4.1.8 uses GLSL mod for floating operands. Replay truncates both operands.
      if (op === "%" && profile === "authentic" && !integer) {
        left = {
          code:
            "shaderMod" + width + "(" + splat(a, left, width) + "," + splat(b, right, width) + ")",
          width,
          sampled,
        };
        continue;
      }
      if (op === "%" && width === 1) {
        const dividend = left.integer ? left.code : "i32(" + a + ")";
        const divisor = right.integer ? right.code : "i32(" + b + ")";
        left = { code: "((" + dividend + ") % (" + divisor + "))", width, integer: true, sampled };
        continue;
      }
      if (comparison && width > 1) {
        if (left.width === 1) a = "vec" + width + "f(" + a + ")";
        if (right.width === 1) b = "vec" + width + "f(" + b + ")";
      }
      // The native RGB sum and scalar product each round before subtraction.
      // Metal can reassociate both expressions unless each result is observed.
      if (
        op === "-" &&
        left.width === 3 &&
        left.operation === "+" &&
        right.width === 1 &&
        right.operation === "*" &&
        !right.integer
      ) {
        a = "roundedRgb(" + a + ")";
        b = "roundedScalar(" + b + ")";
      }
      // projectM rounds both scaled vectors before adding them to form the main texture address.
      if (
        enclosingCall === "sampleMain" &&
        op === "+" &&
        left.width === 2 &&
        left.operation === "*" &&
        right.width >= 2 &&
        right.operation === "*"
      ) {
        a = "roundedUvOffset(" + a + ")";
        b = "roundedUvOffset(" + b + ")";
      }
      // projectM rounds a sum that ends with a literal before adding a term without one. Metal can
      // otherwise fold the literal into that term, as in `(uv - 0.5) * -1 + 0.5 + offset`.
      // projectM does fold two literals together, as in `(a - 0.5) + (b - 0.5)`.
      if (
        (op === "+" || op === "-") &&
        left.literalSum &&
        !right.literal &&
        !right.literalVector &&
        !right.literalSum &&
        !integer &&
        !comparison
      ) {
        // projectM fuses a product lane with its literal and rounds it before a term constant over
        // the frame is added, but folds that term into a plain lane's literal. In Flexi - working
        // with infinity, `float2(u*u - v*v, 2*u*v) + c` plus `float2(0,1)*d` is round(fma(2u, v,
        // c.y)) + d.y, and plus `float2(1,0)*d` is (u*u - v*v) + (c.x + d.x).
        const lanes = left.literalSumLanes;
        const w = Math.min(left.width, width);
        if (lanes && constant(right)) {
          if (lanes.slice(0, w).some(Boolean))
            a =
              "vec" +
              w +
              "f(" +
              lanes
                .slice(0, w)
                .map((product, i) =>
                  product
                    ? "roundedScalar((" + a + ")." + "xyzw"[i] + ")"
                    : "(" + a + ")." + "xyzw"[i],
                )
                .join(",") +
              ")";
        } else a = observed(a, w);
      }
      // projectM rounds a cosine before a literal scales it. Metal can otherwise fold the
      // literal into the cosine's evaluation, as in `.3 * cos(uv * 2 + 1.7)`.
      if (op === "*" && left.cosine && right.literal) a = observed(a, Math.min(left.width, width));
      if (op === "*" && right.cosine && left.literal) b = observed(b, Math.min(right.width, width));
      // projectM's mult0 leaves a product without a literal factor behind a zero test. Added to a
      // texture sample, the compiler fuses the sum into it, so a + x * y becomes fma(x, y, a).
      let fused: string | undefined;
      if ((op === "+" || op === "-") && !integer && !comparison) {
        const fusible = (product: Value, term: Value) =>
          product.operation === "*" &&
          (!product.literalFactor || term.storedRgbDifference) &&
          !product.integer &&
          product.factors !== undefined &&
          product.width === width &&
          (term.sampled || term.storedRgbDifference) &&
          term.operation === undefined &&
          term.width === width;
        if (fusible(right, left) && b === unobserved.b) {
          const [x, y] = right.factors!;
          fused = "fma(" + (op === "-" ? "-(" + x + ")" : x) + "," + y + "," + a + ")";
        } else if (fusible(left, right) && a === unobserved.a) {
          const [x, y] = left.factors!;
          fused = "fma(" + x + "," + y + "," + (op === "-" ? "-(" + b + ")" : b) + ")";
        }
      }
      // projectM's compiler folds a literal that follows such a term into the literal before it, so
      // x * y + c + t - d becomes round(fma(x, y, c - d)) + t, as in ORB - Inferno's warp:
      // `(uv-0.5)*(0.97 + rad*0.02) + 0.5 + GetBlur1(...)*0.1 - 0.01`. Metal would add d to t.
      const literalThenTerm = left.literalThenTerm;
      const second = Number(b.replace(/\s/g, ""));
      if (
        literalThenTerm &&
        (op === "+" || op === "-") &&
        !integer &&
        !comparison &&
        right.literal &&
        right.width === 1 &&
        Number.isFinite(second)
      ) {
        const f = Math.fround;
        const sum = f(literalThenTerm.literal + (op === "-" ? -f(second) : f(second)));
        fused =
          observed(literalThenTerm.product + " + " + floatLiteral(sum), literalThenTerm.width) +
          literalThenTerm.rest;
      }
      // projectM's compiler adds a literal to the next term before the product between them, so
      // c + x * y + t becomes round(x * y) + round(c + t), as in cope - the drain to heaven's warp.
      // A literal t makes c + t a constant, which the product fuses with.
      const literalProduct = left.literalProduct;
      if (
        !fused &&
        literalProduct &&
        op === "+" &&
        !integer &&
        !comparison &&
        left.width === width &&
        right.width === 1 &&
        right.literal
      )
        fused =
          "fma(" +
          literalProduct.factors[0] +
          "," +
          literalProduct.factors[1] +
          "," +
          (width === 1 ? "(" : "vec" + width + "f(") +
          literalProduct.literal +
          " + " +
          b +
          "))";
      if (
        !fused &&
        literalProduct &&
        op === "+" &&
        !integer &&
        !comparison &&
        left.width === width &&
        varies(right) &&
        !right.literal &&
        right.operation !== "*" &&
        !right.storedProduct
      )
        fused =
          roundedTerm(literalProduct.factors[0] + " * " + literalProduct.factors[1], width) +
          " + " +
          roundedTerm(literalProduct.literal + " + " + b, width);
      // projectM rounds a product before adding it to, or subtracting it from, any other term that
      // varies. Metal would otherwise fuse the two. Both fuse a product with a constant term.
      if (
        !fused &&
        (op === "+" || op === "-") &&
        !integer &&
        !comparison &&
        varies(left) &&
        varies(right)
      ) {
        const coordinate = enclosingCall.startsWith("sample");
        if ((left.operation === "*" || left.storedProduct) && !left.integer && a === unobserved.a)
          a = (coordinate ? heldProduct : keptProduct)(left, a, Math.min(left.width, width));
        if (
          (right.operation === "*" || right.storedProduct) &&
          !right.integer &&
          b === unobserved.b
        )
          b = (coordinate ? heldProduct : keptProduct)(right, b, Math.min(right.width, width));
      }
      // projectM keeps a stored sum of uniforms and literals rounded before a literal scales it.
      // Metal folded the literal into the sum's literal term, as in martin - mucus cervix's
      // `.05*color` after `color = .9+.1*roam_cos`, computed as .045 + .005*roam_cos.
      if (op === "*" && !integer) {
        if (left.storedConstantSum && right.literal) a = observed(a, Math.min(left.width, width));
        if (right.storedConstantSum && left.literal) b = observed(b, Math.min(right.width, width));
      }
      // projectM's mult0 keeps a varying product rounded before a literal or uniform scales it
      // again. Metal could otherwise multiply the two constant factors first.
      if (op === "*" && !integer) {
        const constant = (v: Value) => Boolean(v.literal || v.uniform);
        // A stored product, alone or in a vector constructor, is held the same way, as in
        // martin - mucus cervix's `float2(h1,h2)*texsize.zw`.
        const product = (v: Value) => v.operation === "*" || v.storedProduct === true;
        if (product(left) && !left.integer && varies(left) && constant(right))
          a = roundedTerm(a, Math.min(left.width, width));
        if (product(right) && !right.integer && varies(right) && constant(left))
          b = roundedTerm(b, Math.min(right.width, width));
      }
      // In a texture coordinate, Metal folds a product divided by a literal into a following sum,
      // as in martin - Geiss - Psychotic Roulette's `tex2D(sampler_noise_lq, corr*uv/2+q23)`.
      // projectM rounds the product first.
      if (
        op === "/" &&
        !integer &&
        enclosingCall.startsWith("sample") &&
        left.operation === "*" &&
        !left.integer &&
        varies(left) &&
        right.literal &&
        a === unobserved.a &&
        (tokens[index] === "+" || tokens[index] === "-")
      )
        a = heldProduct(left, a, Math.min(left.width, width));
      // Round each completed product before multiplying again in a tangent argument.
      if (enclosingCall === "tan" && op === "*" && left.operation === "*" && !left.integer) {
        a = "tangentProduct" + Math.min(left.width, width) + "(" + a + ")";
      }
      // projectM's compiler splits a three-lane sum of two products into two lanes and one. The
      // first two keep both products rounded; the third fuses the second product into the first.
      const split =
        !fused &&
        op === "+" &&
        width === 3 &&
        !integer &&
        left.operation === "*" &&
        right.operation === "*" &&
        right.factors !== undefined &&
        right.width === 3 &&
        left.width === 3 &&
        a !== unobserved.a &&
        b !== unobserved.b &&
        tokens[index] !== "+" &&
        tokens[index] !== "-"
          ? "vec3f((" +
            a +
            " + " +
            b +
            ").xy, fma(" +
            right.factors[0] +
            "," +
            right.factors[1] +
            "," +
            a +
            ").z)"
          : undefined;
      // The same split applies to a product with a scalar literal factor added to a plain term, as in martin - Geiss -
      // Psychotic Roulette's `tex2D(sampler_main, uv) + noise*0.1` and `-.4*blur + crisp`. With no
      // zero test to keep it apart, the third lane fuses the product into the term.
      const literalSplit = (product: Value, term: Value, rounded: string, kept: string) =>
        product.operation === "*" &&
        product.factors?.some((factor) =>
          /^(?:vec3f\()?[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?\)?$/.test(
            factor.replace(/\s/g, ""),
          ),
        ) === true &&
        !product.integer &&
        product.factors !== undefined &&
        product.width === 3 &&
        rounded !== kept &&
        term.operation === undefined &&
        term.width === 3 &&
        varies(term) &&
        !term.literal &&
        !term.uniform
          ? product.factors
          : undefined;
      const literalFactors =
        fused || split || op !== "+" || width !== 3 || integer || comparison
          ? undefined
          : tokens[index] === "+" || (tokens[index] === "-" && profile !== "authentic")
            ? undefined
            : (literalSplit(right, left, b, unobserved.b) ??
              literalSplit(left, right, a, unobserved.a));
      const termCode = literalFactors && (right.operation === "*" ? a : b);
      const lanes =
        literalFactors && termCode !== undefined
          ? "vec3f((" +
            a +
            " + " +
            b +
            ").xy, fma(" +
            literalFactors[0] +
            "," +
            literalFactors[1] +
            "," +
            termCode +
            ").z)"
          : undefined;
      // projectM's compiler adds a literal to a sampled term before the product that follows it,
      // so t - x*y - c becomes round(t - c) - round(x*y), as in Hexcollie, Flexi, ORB, Eo.S. n
      // DaNOnE - Pineal Massage's `t - (t - GetBlur3(uv_bg).z)*0.02 - 0.008`.
      const termAndProduct = left.termAndProduct;
      const literalFirst =
        !fused && !split && !lanes && termAndProduct && (op === "+" || op === "-") && right.literal
          ? "roundedScalar(" +
            termAndProduct.term +
            " " +
            op +
            " " +
            b +
            ") " +
            termAndProduct.operation +
            " " +
            termAndProduct.product
          : undefined;
      // projectM adds a two-scalar offset scaled by a literal to a held literal sum one lane at a
      // time: the first keeps the scaled product rounded and the second fuses it into the sum, as
      // in what to do [Phat edit]'s `uv_y + float2(dx,dy)*texsize.zw*48`. Added to a plain
      // coordinate, both lanes stay rounded. The result is observed, so Metal cannot take the
      // fused lane apart again where a later statement subtracts from it.
      const scaled = right.scaledLanes;
      const laneSplit =
        !fused &&
        scaled &&
        left.literalSum &&
        op === "+" &&
        width === 2 &&
        left.width === 2 &&
        !integer &&
        !comparison &&
        varies(left) &&
        tokens[index] !== "+" &&
        tokens[index] !== "-"
          ? "roundedUvOffset(vec2f((" +
            a +
            ").x + " +
            roundedTerm("(" + scaled.product + ").x * " + scaled.literal, 1) +
            ", fma((" +
            scaled.product +
            ").y, " +
            scaled.literal +
            ", (" +
            a +
            ").y)))"
          : undefined;
      const code = literalFirst ?? fused ?? split ?? lanes ?? laneSplit ?? a + " " + op + " " + b;
      // Keep a scalar literal less at most two terms for compound sums (see milk-shader).
      const term = { ...right, code: b };
      const difference =
        op !== "-" || width !== 1 || integer
          ? undefined
          : left.literal
            ? { constant: a, terms: [term] }
            : left.difference?.terms.length === 1
              ? { constant: left.difference.constant, terms: [...left.difference.terms, term] }
              : undefined;
      if (comparison) {
        const zero = width === 1 ? "0.0" : "vec" + width + "f(0.0)";
        const one = width === 1 ? "1.0" : "vec" + width + "f(1.0)";
        left = { code: "select(" + zero + "," + one + "," + code + ")", width, sampled };
      } else if (op === "+" && left.width > 1 && right.width === 1 && right.operation === "*") {
        left = { code, width, operation: op, vectorScalarSum: [truncate(left, 1), b], sampled };
      } else {
        // projectM's compiler treats a vector of literals as a literal, as in Flexi - working with
        // infinity's `float2(u*u - v*v, 2*u*v) + c` with `float2 c = float2(0.4,0.74)`.
        // A literal before a product with a literal factor fuses with it, and projectM rounds that
        // before the next term, as in what to do [Phat edit]'s `0.5 + (… - 0.5)*0.99`. So it counts
        // as a sum ending with a literal.
        const fusedLiteral =
          op === "+" &&
          Boolean(left.literal) &&
          right.operation === "*" &&
          !right.integer &&
          Boolean(right.literalFactor) &&
          right.width === width &&
          varies(right);
        const literalSum =
          (op === "+" || op === "-") &&
          !integer &&
          Boolean(right.literal || right.literalVector || fusedLiteral);
        const frameConstant = !sampled && !integer && constant(left) && constant(right);
        const productLiteral =
          literalSum &&
          left.operation === "*" &&
          !left.integer &&
          left.width === width &&
          varies(left) &&
          a === unobserved.a
            ? { product: a, rest: " " + op + " " + b, operation: op, literal: b }
            : undefined;
        // The literal sum was rounded above, and nothing else rewrote this sum.
        const first = Number(left.productLiteral?.literal.replace(/\s/g, ""));
        const w = Math.min(left.width, width);
        const literalThenTerm =
          left.productLiteral &&
          (op === "+" || op === "-") &&
          !integer &&
          !right.literal &&
          !right.literalVector &&
          a === observed(unobserved.a, w) &&
          code === a + " " + op + " " + b &&
          Number.isFinite(first)
            ? {
                product: left.productLiteral.product,
                literal: Math.fround(left.productLiteral.operation === "-" ? -first : first),
                rest: " " + op + " " + b,
                width: w,
              }
            : undefined;
        left = {
          code,
          width,
          integer,
          operation: op,
          sampled,
          difference,
          literalSum,
          literalSumLanes:
            literalSum && left.productLanes && left.width === width ? left.productLanes : undefined,
          frameConstant: frameConstant || undefined,
          literalTerm:
            (op === "+" || op === "-") && !integer && Boolean(left.literal || right.literal),
          productLiteral,
          literalThenTerm,
          literalProduct:
            op === "+" &&
            !integer &&
            left.literal &&
            right.operation === "*" &&
            !right.integer &&
            right.factors !== undefined &&
            !right.literalFactor &&
            right.width === width &&
            varies(right) &&
            b === unobserved.b
              ? { literal: a, factors: right.factors }
              : undefined,
          scalarProducts:
            profile === "authentic" &&
            (op === "+" || op === "-") &&
            width === 1 &&
            !integer &&
            !fused &&
            left.factors &&
            right.factors &&
            !left.literalFactor &&
            !right.literalFactor &&
            a !== unobserved.a &&
            b !== unobserved.b
              ? [a, op, b]
              : undefined,
          widenedDifference: op === "-" && width > 1 && right.width === 1 && !right.literal,
          termAndProduct:
            (op === "+" || op === "-") &&
            !fused &&
            width === 1 &&
            !integer &&
            left.width === 1 &&
            left.operation === undefined &&
            left.sampled &&
            !left.literal &&
            right.operation === "*" &&
            !right.integer &&
            b !== unobserved.b
              ? { term: a, operation: op, product: b }
              : undefined,
          uniform:
            !integer &&
            !sampled &&
            Boolean(left.literal || left.uniform) &&
            Boolean(right.literal || right.uniform),
          ...(op === "*" && {
            factors: [splat(a, left, width), splat(b, right, width)] as const,
            literalFactor: literalOperand(left) || literalOperand(right),
          }),
          laneProduct:
            op === "*" &&
            !integer &&
            width === 2 &&
            (left.productLanes?.length === 2 || right.productLanes?.length === 2),
          scaledLanes:
            op !== "*" || integer || width !== 2
              ? undefined
              : left.laneProduct && right.literal && right.width === 1
                ? { product: a, literal: b }
                : right.laneProduct && left.literal && left.width === 1
                  ? { product: b, literal: a }
                  : undefined,
        };
      }
    }
    return regrouped ? { ...left, code: "( " + left.code + " )" } : left;
  }
  const result = expression();
  if (index !== tokens.length) throw new Error("Unexpected shader delimiter");
  return result;
}
