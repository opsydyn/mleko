import type { MilkProfile } from "./fidelity";
import { shaderDirectives } from "./shader-directives";
import type { NoiseQuality } from "./milk-noise";
import { boundedLoops } from "./shader-loops";
import { roamVectors, shaderVectors } from "./shader-inputs";
import {
  type LiteralProduct,
  observed,
  resolveExpression,
  roundedProduct,
  truncate,
  varies,
} from "./shader-width";

// Only declarations, assignments, arithmetic and these HLSL intrinsics cross the GPU boundary.
const types = { float: "f32", float1: "f32", float2: "vec2f", float3: "vec3f", float4: "vec4f" };
const functions: Readonly<Record<string, string>> = {
  ...types,
  int: "i32",
  mul: "mul",
  lerp: "mix",
  frac: "fract",
  GetPixel: "sampleMain",
  GetMain: "sampleMain",
  GetBlur1: "sampleBlur1",
  GetBlur2: "sampleBlur2",
  GetBlur3: "sampleBlur3",
  tex2D: "sampleMain",
  ...Object.fromEntries(
    "abs atan2 cos cross dot exp floor length lum max min normalize pow saturate sign log sin tan smoothstep step sqrt rsqrt clamp"
      .split(" ")
      .map((x) => [x, x]),
  ),
};
// projectM decodes cells.jpg with stb_image, and SOIL then multiplies each channel by the
// opaque alpha as (c*255+128)>>8, taking a level from every value of 128 and above. The
// bundled PNG holds that texture, written by verification/classic/soil-texture/soil.c, so no
// browser JPEG decoder is involved. It lives outside assets, which projectM scans for images.
const textureCatalog = new Map([
  ["sampler_cells", new URL("../textures/cells.png", import.meta.url).href],
]);
const builtInImages = new Set([
  "main",
  "blur1",
  "blur2",
  "blur3",
  "idlem",
  "idleheadphones",
  "noise_lq_lite",
  "noise_lq",
  "noise_mq",
  "noise_hq",
  "noisevol_lq",
  "noisevol_hq",
]);
// projectM strips the two-character sampler prefix before looking up an image.
function isMissingImage(name: string) {
  const base = name.replace(/^.._(?=.)/, "").toLowerCase();
  return (
    !textureCatalog.has("sampler_" + base) &&
    !builtInImages.has(base) &&
    !/^rand(?:0\d|1[0-5])/.test(base)
  );
}
export type MilkImage =
  | { readonly kind: "noise"; readonly quality: NoiseQuality }
  | { readonly kind: "volume"; readonly quality: "lq" | "hq" }
  | { readonly kind: "image"; readonly url: string };
// projectM's GLSLGenerator writes a vec4[] constructor with one argument per
// initializer. A flat list of scalar expressions cannot initialize its vector elements.
/**
 * The blur level projectM allocates for a shader. Only 4.1.3 includes comments when searching
 * for a case-sensitive `GetBlurN`, and for `sampler_blurN` or `texsize_blurN` ending at one of its
 * name delimiters. Allocating blur on the first frame sends that frame's overlays off the history.
 */
export function allocatedBlurLevel(text: string, profile: MilkProfile) {
  const source =
    profile === "authentic" ? text.replace(/\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)/g, " ") : text;
  const levels = [
    ...Array.from(source.matchAll(/GetBlur([123])/g), (m) => m[1]!),
    // The prefix search is case-sensitive; projectM lowercases only the name after it.
    ...Array.from(source.matchAll(/sampler_[bB][lL][uU][rR]([123])[ ;,\n\r)]/g), (m) => m[1]!),
    ...Array.from(source.matchAll(/texsize_[bB][lL][uU][rR]([123])[ ;,.\n\r)]/g), (m) => m[1]!),
  ];
  return Math.max(0, ...levels.map(Number));
}

export function translatePresetStage(
  source: string,
  stage: "warp" | "comp",
  profile: MilkProfile = "authentic",
) {
  if (!source) return undefined;
  const code = source.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, " ");
  // The pinned GLSL generator emits mult0(int(bool),int(bool)). Its only scalar
  // overload returns float, which GL rejects when assigned directly to a global int.
  if (stage === "comp" && !code.includes("#")) {
    const [prelude, body] = code.split(/\bshader_body\b/);
    const comparison = String.raw`\(\s*\w+(?:\.[xyzw])?\s*(?:>=|<=|==|!=|>|<)\s*\w+\s*\)`;
    if (body) {
      const globals = new Set<string>();
      for (const match of prelude!
        .split("{", 1)[0]!
        .matchAll(/\bint\s+(\w+(?:\s*,\s*\w+)*)\s*;/g)) {
        for (const name of match[1]!.split(",")) globals.add(name.trim());
      }
      // Only classify unshadowed global assignments in the shader entry point.
      for (const match of body.matchAll(/\b(?:int|float)[1-4]?\s+(\w+(?:\s*,\s*\w+)*)/g)) {
        for (const name of match[1]!.split(",")) globals.delete(name.trim());
      }
      const product = new RegExp(
        "(?:^|[;{}])\\s*(\\w+)\\s*=\\s*" + comparison + "\\s*\\*\\s*" + comparison + "\\s*(?=;)",
        "g",
      );
      for (const assignment of body.matchAll(product)) {
        if (globals.has(assignment[1]!))
          return translateShader("shader_body {ret=GetPixel(uv);}", stage);
      }
    }
  }
  const array =
    /^\s*const\s+float4\s+(\w+)\s*\[\s*(\d+)\s*\]\s*=\s*\{([^{}]+)\}\s*;\s*shader_body\s*\{/.exec(
      code,
    );
  if (array && !code.includes("#")) {
    const elements = array[3]!.split(",");
    const scalar = /^\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:\s*\/\s*(?:\d+(?:\.\d*)?|\.\d+))?\s*$/;
    if (
      elements.length === Number(array[2]) * 4 &&
      elements.every((element) => scalar.test(element)) &&
      new RegExp("\\b" + array[1] + "\\s*\\[").test(code.slice(array[0].length))
    )
      return stage === "warp"
        ? undefined
        : translateShader("shader_body {ret=tex2D(sampler_main,uv).xyz;}", stage);
  }
  return translateShader(source, stage, profile);
}
export function translateShader(
  source: string,
  stage: "warp" | "comp" = "comp",
  profile: MilkProfile = "authentic",
) {
  // The native sampler-declaration regex can consume a newline before comments are stripped.
  const erased = new Set<string>();
  const prepared = source.replace(
    /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*?sampler(?:2D|3D)?[ \t]*\r?\n[^\n]*|\/\/[^\n]*/g,
    (comment) => {
      if (!comment.startsWith("//") || !comment.includes("\n")) return comment;
      const next = comment.slice(comment.indexOf("\n") + 1);
      const declaration = /^\s*(?:float[1-4]?|int)\s+([A-Za-z_]\w*)\b/.exec(next);
      if (declaration) erased.add(declaration[1]!);
      return "//";
    },
  );
  try {
    return compileShader(prepared, stage, profile);
  } catch (error) {
    if (
      stage === "comp" &&
      error instanceof Error &&
      /^Missing preset texture sampler_rand(?:0\d|1[0-5])_\w+$/.test(error.message)
    )
      return compileShader("shader_body {ret=GetPixel(uv);}", stage);
    const missing =
      error instanceof Error && /^Unsupported shader symbol (\w+)$/.exec(error.message);
    if (stage === "comp" && missing && erased.has(missing[1]!))
      return compileShader("shader_body {ret=tex2D(sampler_main,uv).xyz;}", stage);
    throw error;
  }
}

function compileShader(source: string, stage: "warp" | "comp", profile: MilkProfile = "authentic") {
  const uncommented = source.replace(/\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/g, (comment) => {
    if (comment.startsWith("/*") && (comment.length < 4 || !comment.endsWith("*/")))
      throw new Error("Unterminated shader comment");
    return " ";
  });
  const expanded = shaderDirectives(uncommented).replace(/\bdouble([1-4]?)\b/g, "float$1");
  // projectM aliases both composite names to _uv.xy; warp uses _uv.zw for uv_orig.
  const clean = stage === "comp" ? expanded.replace(/\buv_orig\b/g, "uv") : expanded;
  const header = /\bshader_body\s*\{/.exec(clean);
  if (!header) throw new Error("Expected a MilkDrop shader_body");
  const prelude = clean.slice(0, header.index).trim();
  const block = clean.slice(header.index + header[0].length).trimEnd();
  if (!block.endsWith("}")) throw new Error("Expected closing shader brace");
  const body = block.slice(0, -1);
  const declared = new Set<string>();
  const globals: string[] = [];
  if (prelude) {
    if (prelude.includes("#")) throw new Error("Unsupported shader preprocessor directive");
    if (!prelude.endsWith(";")) throw new Error("Expected shader declaration terminator");
    for (const entry of prelude.slice(0, -1).split(";")) {
      if (!entry.trim()) continue;
      const sampler = /^sampler(?:2D)?\s+(sampler_\w+)$/.exec(entry.trim());
      if (sampler) declared.add(sampler[1]!);
      else if (
        /^(?:float[1-4]?|int)\s+[A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*$/.test(entry.trim()) ||
        /^(?:float2x2|int)\s+[A-Za-z_]\w*(?:\s*=[^;]+)?$/.test(entry.trim())
      )
        globals.push(entry.trim());
      else throw new Error("Unsupported shader declaration " + entry.trim().slice(0, 64));
    }
  }

  const images: MilkImage[] = [];
  function sampleFunction(image: MilkImage, name: string) {
    let index = images.findIndex((slot) =>
      slot.kind === "image"
        ? image.kind === "image" && slot.url === image.url
        : image.kind === slot.kind && slot.quality === image.quality,
    );
    if (index < 0) index = images.push(image) - 1;
    return name + (index || "");
  }
  const locals = new Set([
    "bass",
    "mid",
    "treb",
    "bass_att",
    "mid_att",
    "treb_att",
    "ret",
    "uv",
    "uv_orig",
    "aspect",
    "rad",
    "ang",
    "time",
    "frame",
    "texsize",
    "texsize_noise_lq",
    "texsize_noise_mq",
    "texsize_noise_hq",
    "rand_frame",
    "rand_preset",
    ...shaderVectors.keys(),
    ...roamVectors,
    ...Array.from({ length: 32 }, (_, i) => "q" + (i + 1)),
  ]);
  if (stage === "comp") locals.add("hue_shader");
  const widths = new Map([
    ...Array.from([...shaderVectors.keys(), ...roamVectors], (name): [string, number] => [name, 4]),
    ...Array.from({ length: 32 }, (_, i): [string, number] => ["q" + (i + 1), 1]),
    ["hue_shader", 3],
    ["rand_preset", 4],
    ["ret", 3],
    ["uv", 2],
    ["rad", 1],
    ["ang", 1],
  ]);
  // projectM passes q1..q32 and the shader vectors as uniforms, unless the shader assigns one.
  const uniforms = new Set(
    [
      ...shaderVectors.keys(),
      ...roamVectors,
      ...Array.from({ length: 32 }, (_, i) => "q" + (i + 1)),
    ].filter(
      (name) =>
        !new RegExp("\\b" + name + "\\s*(?:[-+*/]?=(?!=)|\\.\\w+\\s*[-+*/]?=(?!=))").test(body),
    ),
  );
  const output: string[] = [];
  let writes = false;
  // Matrix braces delimit four row-major elements. Other braces delimit lexical scopes.
  const program = body.replace(
    /\bfloat2x2\s+([A-Za-z_]\w*)\s*=\s*\{([^{};]*)\}\s*;/g,
    (_, name: string, entries: string) => "float2x2 " + name + "=float2x2(" + entries + ");",
  );
  // Lower flat counted for loops onto the same checked loop path as while.
  const scoped = program.replace(
    /\bfor\s*\(\s*int\s+(\w+)\s*=\s*(\d+)\s*;\s*\1\s*<\s*(\d+)\s*;\s*\1\s*\+\+\s*\)\s*\{([^{}]*)\}/g,
    (_, name: string, start: string, end: string, body: string) => {
      const count = Number(end) - Number(start);
      if (
        count <= 0 ||
        count > 32 ||
        Number(end) > 65535 ||
        new RegExp("\\b" + name + "\\s*(?:[+*/-]?=(?!=)|\\+\\+|--)").test(body)
      )
        throw new Error("Unsupported shader loop bounds");
      return Array.from(
        { length: count },
        (_, index) => "{int " + name + "=" + (Number(start) + index) + ";" + body + "}",
      ).join("");
    },
  );
  const counted = scoped.replace(
    /\bfor\s*\(\s*([A-Za-z_]\w*)\s*=\s*(\d+)\s*;\s*\1\s*(<=|>=)\s*(\w+)\s*;\s*\1\s*(\+\+|--)\s*\)\s*\{([^{}]*)\}/g,
    (_, name: string, start: string, op: string, bound: string, step: string, body: string) =>
      name + "=" + start + ";while(" + name + op + bound + "){" + body + ";" + name + step + ";}",
  );
  const bodyStatements: string[] = [];
  let start = 0;
  for (const match of counted.matchAll(/[;{}]/g)) {
    const text = counted.slice(start, match.index).trim();
    start = match.index + 1;
    if (match[0] === "}") {
      if (text) throw new Error("Expected shader statement terminator");
      bodyStatements.push("}");
    } else bodyStatements.push(text + (match[0] === "{" ? "{" : ""));
  }
  if (counted.slice(start).trim()) throw new Error("Expected shader statement terminator");
  const matrices = new Set<string>();
  const scopes: { names: string[]; restore: (() => void)[]; conditional: boolean }[] = [];
  let allowElse = false;
  const expand = (statement: string): string[] => {
    const list = /^(float[1-4]?|int)\s+([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)+)$/.exec(
      statement.trim(),
    );
    return list ? list[2]!.split(",").map((name) => list[1] + " " + name.trim()) : [statement];
  };
  const globalDeclarations = globals.flatMap(expand).map((declaration) => {
    const size = /^float4\s+texsize_(\w+)$/.exec(declaration);
    if (size?.[1] === "cells") return declaration + "=float4(256,256,0.00390625,0.00390625)";
    return size && isMissingImage(size[1]!) ? declaration + "=1." : declaration;
  });
  const statements = [...globalDeclarations, ...bodyStatements.flatMap(expand)];
  const unwrittenPairs = new Set<string>();
  const shadowableGlobals = new Set<string>();
  let bodyBlock = false;
  if (statements.length > 256) throw new Error("Shader exceeds 256 statements");
  const loops = boundedLoops(statements);
  const integers = new Set<string>();
  const constants = new Set<string>();
  // Top-level locals whose last assignment ended by adding or subtracting a numeric literal.
  const literalSums = new Set<string>();
  const literalVectors = new Set<string>();
  const literalSumLanes = new Map<string, readonly boolean[]>();
  const frameConstants = new Set<string>();
  const constantSums = new Set<string>();
  // Top-level locals whose last assignment was a varying product, which projectM rounds.
  const products = new Set<string>();
  const rgbDifferences = new Set<string>();
  // Top-level locals assigned a literal plus a varying product, which projectM's compiler regroups
  // with the next term added to them. A local is forgotten when its factors' inputs change.
  const literalProducts = new Map<string, LiteralProduct>();
  // Lanes of top-level locals whose value reads a texture, as `ret.xyz = tex2D(…)` makes them.
  const sampledLanes = new Map<string, Set<string>>();
  // Top-level scalar locals whose last assignment was a compound sum or difference.
  const accumulated = new Set<string>();
  const forget = (name: string) => {
    literalProducts.delete(name);
    const read = new RegExp("\\bm_" + name + "\\b");
    for (const [held, value] of literalProducts)
      if (read.test(value.factors.join(" ") + " " + value.literal)) literalProducts.delete(held);
  };
  for (const [index, statement] of statements.entries()) {
    let s = statement.trim();
    if (!s) continue;
    const followsIf = allowElse;
    allowElse = false;
    const increment = loops.increments.get(index);
    if (increment) {
      output.push(increment);
      continue;
    }
    if (s === "}") {
      const scope = scopes.pop();
      if (!scope) throw new Error("Unexpected closing shader brace");
      allowElse = scope.conditional;
      for (const name of scope.names) {
        locals.delete(name);
        widths.delete(name);
        matrices.delete(name);
        integers.delete(name);
        constants.delete(name);
        literalSums.delete(name);
        literalVectors.delete(name);
        literalSumLanes.delete(name);
        frameConstants.delete(name);
        constantSums.delete(name);
        products.delete(name);
        rgbDifferences.delete(name);
        sampledLanes.delete(name);
        accumulated.delete(name);
        forget(name);
      }
      for (const restore of scope.restore) restore();
      output.push("}");
      continue;
    }
    if (s.endsWith("{")) {
      const header = s.slice(0, -1).trim();
      if (/^else\b/.test(header) && !followsIf) throw new Error("Unexpected shader else");
      const loopHeader = loops.headers.get(index);
      if (loopHeader) output.push(loopHeader);
      else if (!header || header === "else") output.push(header + "{");
      else {
        const condition = /^(if|else\s+if)\s*\((.*)\)$/s.exec(header);
        if (!condition) throw new Error("Unsupported shader block " + header.slice(0, 64));
        const comparison = /^(.+?)\s*(==|!=|<=|>=|<|>)\s*(.+)$/s.exec(condition[2]!);
        if (!comparison) throw new Error("Expected scalar shader comparison");
        const left = expression(comparison[1]!),
          right = expression(comparison[3]!);
        if (left.width !== 1 || right.width !== 1)
          throw new Error("Expected scalar shader comparison");
        output.push(
          condition[1] +
            " (" +
            truncate(left, 1) +
            " " +
            comparison[2] +
            " " +
            truncate(right, 1) +
            ") {",
        );
      }
      scopes.push({ names: [], restore: [], conditional: /\bif\s*\(/.test(header) });
      continue;
    }
    // Some presets leave a discarded arithmetic expression after an assignment.
    if (/^[.\d]/.test(s)) {
      output.push("_ = " + expression(s).code + ";");
      continue;
    }
    // These pure vector initializers have no runtime effect when the local is never read.
    const discarded = /^int([234])\s+(\w+)\s*=\s*(.+)$/s.exec(s);
    if (
      discarded &&
      !locals.has(discarded[2]!) &&
      !statements.some(
        (other, j) => j !== index && new RegExp("\\b" + discarded[2] + "\\b").test(other),
      )
    ) {
      const value = expression(discarded[3]!);
      if (value.matrix || value.width !== Number(discarded[1]))
        throw new Error("Invalid integer vector initializer");
      continue;
    }
    const immutable = /^const\s+float[1-4]?\s+/.test(s);
    if (immutable) s = s.slice(5).trimStart();
    const decl = /^(int|float2x2|float[1234]?)\s+([A-Za-z_]\w*)\s*(.*)$/s.exec(s);
    let firstPhase: string | undefined;
    let prefix = "";
    let width = 0;
    let mask = "";
    let matrix = false;
    let integer = false;
    let target = "";
    if (decl) {
      const [, t, name, rest] = decl;
      target = name!;
      literalSums.delete(name!);
      literalVectors.delete(name!);
      literalSumLanes.delete(name!);
      frameConstants.delete(name!);
      constantSums.delete(name!);
      products.delete(name!);
      rgbDifferences.delete(name!);
      sampledLanes.delete(name!);
      accumulated.delete(name!);
      forget(name!);
      unwrittenPairs.delete(name!);
      if (index < globalDeclarations.length && t === "float2" && !rest!.trim())
        unwrittenPairs.add(name!);
      if (locals.has(name!)) {
        if (index < globalDeclarations.length || !shadowableGlobals.delete(name!))
          throw new Error("Duplicate shader variable " + name);
        const enclosing = scopes.at(-1);
        const priorWidth = widths.get(name!)!;
        const wasMatrix = matrices.delete(name!);
        const wasInteger = integers.delete(name!);
        const wasConstant = constants.delete(name!);
        if (enclosing) {
          enclosing.restore.push(() => {
            shadowableGlobals.add(name!);
            locals.add(name!);
            widths.set(name!, priorWidth);
            if (wasMatrix) matrices.add(name!);
            if (wasInteger) integers.add(name!);
            if (wasConstant) constants.add(name!);
          });
        } else {
          if (!bodyBlock) output.push("{");
          bodyBlock = true;
        }
      }
      if (index < globalDeclarations.length) shadowableGlobals.add(name!);
      if (immutable) constants.add(name!);
      locals.add(name!);
      scopes.at(-1)?.names.push(name!);
      integer = t === "int";
      if (integer) integers.add(name!);
      matrix = t === "float2x2";
      if (matrix) matrices.add(name!);
      width = matrix ? 4 : Number(t!.slice(5)) || 1;
      widths.set(name!, width);
      prefix =
        (immutable ? "let m_" : "var m_") +
        name +
        ":" +
        (integer ? "i32" : matrix ? "mat2x2f" : types[t as keyof typeof types]);
      s = rest!.trim();
      if (!s) {
        if (immutable) throw new Error("Expected constant initializer");
        output.push(prefix + ";");
        continue;
      }
    } else {
      const assign = /^([A-Za-z_]\w*)\s*(?:\.\s*([A-Za-z_]+))?\s*(.*)$/s.exec(s);
      if (/^(for|while)\s*\(/.test(s)) throw new Error("Unsupported shader loop");
      if (!assign || !locals.has(assign[1]!))
        throw new Error("Unsupported shader statement " + s.slice(0, 64));
      if (constants.has(assign[1]!)) throw new Error("Cannot assign to shader constant");
      if (unwrittenPairs.delete(assign[1]!) && !assign[2] && scopes.length === 0)
        firstPhase = assign[1];
      target = assign[1]!;
      integer = integers.has(assign[1]!);
      matrix = matrices.has(assign[1]!);
      if (matrix && assign[2]) throw new Error("Unsupported matrix write mask");
      prefix = "m_" + assign[1];
      writes ||= assign[1] === "ret";
      width = widths.get(assign[1]!) ?? 0;
      if (assign[2]) {
        const field = assign[2];
        if (!/^(?:[xyzw]{1,4}|[rgba]{1,4})$/.test(field))
          throw new Error("Invalid shader write mask " + field);
        mask = field.replace(/[rgba]/g, (c) => "xyzw"["rgba".indexOf(c)]!);
        if (
          width < 2 ||
          new Set(mask).size !== mask.length ||
          [...mask].some((c) => "xyzw".indexOf(c) >= width)
        )
          throw new Error("Invalid shader write mask " + field);
        width = mask.length;
      }
      s = assign[3]!;
    }
    const op = /^([+\-*/]?=)\s*(.+)$/s.exec(s);
    if (!op || (immutable && op[1] !== "=")) throw new Error("Expected shader assignment");
    const value = expression(op[2]!, width, op[1] === "=" ? firstPhase : undefined);
    if (Boolean(value.matrix) !== matrix || (matrix && op[1] !== "="))
      throw new Error("Incompatible matrix assignment");
    const heldLiteralSum = literalSums.delete(target);
    literalVectors.delete(target);
    literalSumLanes.delete(target);
    frameConstants.delete(target);
    constantSums.delete(target);
    const compoundSum = op[1] === "+=" || op[1] === "-=";
    const heldAccumulation = accumulated.delete(target);
    if (compoundSum && !mask && width === 1 && !integer && !matrix && !scopes.length)
      accumulated.add(target);
    const lanes = mask ? [...mask] : [..."xyzw".slice(0, matrix ? 0 : width)];
    const held = sampledLanes.get(target) ?? new Set<string>();
    const heldSample = lanes.length > 0 && lanes.every((lane) => held.has(lane));
    if (value.sampled && !scopes.length) for (const lane of lanes) held.add(lane);
    else if (op[1] === "=") for (const lane of lanes) held.delete(lane);
    sampledLanes.set(target, held);
    products.delete(target);
    // A stored RGB minus a broadcast scalar can receive a fused product
    // in all three lanes, unlike a plain RGB sample.
    rgbDifferences.delete(target);
    if (
      profile === "authentic" &&
      op[1] === "=" &&
      !mask &&
      !scopes.length &&
      width === 3 &&
      value.widenedDifference &&
      !integer
    )
      rgbDifferences.add(target);
    forget(target);
    if (
      op[1] === "=" &&
      !mask &&
      value.literalProduct &&
      !integer &&
      !matrix &&
      !scopes.length &&
      !new RegExp("\\bm_" + target + "\\b").test(value.literalProduct.factors.join(" "))
    )
      literalProducts.set(target, value.literalProduct);
    if (
      op[1] === "=" &&
      !mask &&
      value.operation === "*" &&
      !value.integer &&
      !matrix &&
      !scopes.length &&
      varies(value)
    )
      products.add(target);
    if (op[1] === "=" && !mask && value.literalSum && !integer && !matrix && !scopes.length)
      literalSums.add(target);
    if (op[1] === "=" && !mask && value.literalVector && !integer && !matrix && !scopes.length)
      literalVectors.add(target);
    if (op[1] === "=" && !mask && value.literalSum && value.literalSumLanes && !scopes.length)
      literalSumLanes.set(target, value.literalSumLanes);
    if (
      op[1] === "=" &&
      !mask &&
      !value.sampled &&
      (value.literal || value.literalVector || value.uniform || value.frameConstant) &&
      !integer &&
      !matrix &&
      !scopes.length
    )
      frameConstants.add(target);
    if (
      op[1] === "=" &&
      !mask &&
      value.literalTerm &&
      value.uniform &&
      !integer &&
      !matrix &&
      !scopes.length
    )
      constantSums.add(target);
    // For a component rotation, add the first rounded product to the
    // destination before adding or subtracting the second.
    if (mask.length === 1 && op[1] === "+=" && value.scalarProducts && !integer) {
      const [first, sign, last] = value.scalarProducts;
      const lane = prefix + "." + mask;
      output.push(
        lane + " = roundedScalar(" + lane + " + " + first + ") " + sign + " " + last + ";",
      );
      continue;
    }
    if (prefix === "m_uv" && mask.length === 1 && op[1] === "+=" && value.vectorScalarSum) {
      // A scalar UV lane consumes the vector's first lane. The reference rounds
      // that contribution and its sum with UV before adding the scalar product.
      const [first, last] = value.vectorScalarSum;
      const lane = prefix + "." + mask;
      output.push(
        lane + " = roundedScalar(" + lane + " + roundedScalar(" + first + ")) + " + last + ";",
      );
      continue;
    }
    // projectM computes `v += c - s - t` as (v + c) - (s + t) when s and t read textures.
    // Metal keeps the source order unless both groups are observed.
    const difference = value.difference;
    if (
      op[1] === "+=" &&
      width === 1 &&
      value.width === 1 &&
      !integer &&
      difference?.terms.length === 2 &&
      difference.terms.every((term) => term.sampled && term.width === 1)
    ) {
      const lane = prefix + (mask ? "." + mask : "");
      const subtracted = difference.terms.map((term) => term.code).join(" + ");
      output.push(
        lane +
          " = roundedScalar(" +
          lane +
          " + " +
          difference.constant +
          ") - roundedScalar(" +
          subtracted +
          ");",
      );
      continue;
    }
    // projectM fuses a product into a variable that holds a sampled value, as Metal does,
    // e.g. `ret.z += GetBlur1(uv_orig).z*.45` after `ret.xyz = tex2D(sampler_main, uv_orig).xyz…`.
    // Only scalar lanes were measured. A vector sum, e.g. `ret += GetBlur1(uv)*0.4`, stays rounded.
    // A factor that is itself a sum is fused only when neither factor is a literal, which mult0
    // keeps behind its zero test, as in martin - mucus cervix's `dx += f1*(noise.x - .5)`; with a
    // literal factor, e.g. `(noise - 0.5)*0.04`, the product stays rounded.
    if (
      (op[1] === "+=" || op[1] === "-=") &&
      heldSample &&
      width === 1 &&
      !integer &&
      !matrix &&
      value.operation === "*" &&
      !value.integer &&
      !value.storedProduct &&
      value.factors &&
      (!value.literalFactor || !value.factors.some((factor) => / [+-] /.test(factor))) &&
      value.width === width &&
      varies(value)
    ) {
      const lane = prefix + (mask ? "." + mask : "");
      const [x, y] = value.factors;
      output.push(
        lane + " = fma(" + (op[1] === "-=" ? "-(" + x + ")" : x) + ", " + y + ", " + lane + ");",
      );
      continue;
    }
    // A colour that holds sampled lanes takes a product of a sum and a literal, as in
    // Flexi - predator-prey-spirals' `ret += (tex2D(sampler_noise_lq, dither_uv).xyz-0.5)*0.04`.
    // Measured at frame 2, projectM rounds the product in red and green and fuses it into blue
    // when a later statement reads the colour, there `ret -= ret.yzx*0.1 - 0.04`. As the last
    // write, in Flexi + fiShbRaiN - witchcraft, it rounds all three. A factor that reads the colour
    // itself, as in Geiss - Skin Dots Multi-layer 3's `ret += (ret - GetBlur2(uv))*0.3`, and two-
    // and four-lane sums are unmeasured and keep the rounded product.
    if (
      (op[1] === "+=" || op[1] === "-=") &&
      heldSample &&
      width === 3 &&
      statements.slice(index + 1).some((later) => new RegExp("\\b" + target + "\\b").test(later)) &&
      !mask &&
      !integer &&
      !matrix &&
      value.operation === "*" &&
      !value.integer &&
      !value.storedProduct &&
      value.factors &&
      value.literalFactor &&
      value.factors.some((factor) => / [+-] /.test(factor)) &&
      !value.factors.some((factor) => new RegExp("\\b" + prefix + "\\b").test(factor)) &&
      value.width === width &&
      varies(value)
    ) {
      const [x, y] = value.factors.map((factor) => "vec3f(" + factor + ")");
      const a = "lhs" + output.length,
        b = "rhs" + output.length;
      output.push("let " + a + "=" + (op[1] === "-=" ? "-" + x : x) + ";let " + b + "=" + y + ";");
      output.push(
        prefix +
          " = vec3f(" +
          prefix +
          ".xy + " +
          roundedProduct(a + ".xy*" + b + ".xy", 2) +
          ", fma(" +
          a +
          ".z, " +
          b +
          ".z, " +
          prefix +
          ".z));",
      );
      continue;
    }
    let rhs = truncate(value, width);
    // projectM rounds a scaled vector offset before it enters the UV accumulator.
    if (
      prefix === "m_uv" &&
      width === 2 &&
      !mask &&
      op[1] === "+=" &&
      value.operation === "*" &&
      value.width >= 2
    )
      rhs = "roundedUvOffset(" + rhs + ")";
    // A compound sum adds the product to the variable, so projectM rounds the product first,
    // also when the sum adds a literal after it.
    else if (
      (op[1] === "+=" || op[1] === "-=") &&
      !integer &&
      !matrix &&
      value.productLiteral &&
      value.width === width
    )
      rhs = roundedProduct(value.productLiteral.product, width) + value.productLiteral.rest;
    else if (
      (op[1] === "+=" || op[1] === "-=") &&
      !integer &&
      !matrix &&
      value.operation === "*" &&
      !value.integer &&
      varies(value)
    )
      rhs = roundedProduct(rhs, Math.min(value.width, width));
    // projectM writes the scalar as vec3(…), and its compiler adds the whole difference to the
    // variable. Metal added the vector term first.
    if (
      (op[1] === "+=" || op[1] === "-=") &&
      !mask &&
      !integer &&
      !matrix &&
      value.widenedDifference &&
      value.width === width
    ) {
      output.push(prefix + " = " + prefix + " " + op[1][0] + " " + observed(rhs, width) + ";");
      continue;
    }
    // The held sum is rounded before a term without a literal is added, as in an expression.
    if (
      heldLiteralSum &&
      !mask &&
      (op[1] === "+=" || op[1] === "-=") &&
      !value.literal &&
      !value.literalSum
    ) {
      output.push(prefix + " = " + observed(prefix, width) + " " + op[1][0] + " (" + rhs + ");");
      continue;
    }
    // Metal reassociates a chain of compound sums, e.g. moving `conway -= centre` before the
    // neighbours added to it. projectM keeps the source order, so the running sum is observed.
    // A chain of products, as in ORB - Acid Lamp's noise octaves, is unmeasured and kept as written.
    if (
      heldAccumulation &&
      compoundSum &&
      value.operation !== "*" &&
      !mask &&
      width === 1 &&
      !integer &&
      !matrix &&
      !scopes.length
    ) {
      const sign = op[1] === "-=" ? "-" : "+";
      output.push(prefix + " = roundedScalar(" + prefix + ") " + sign + " (" + rhs + ");");
      continue;
    }
    if (width > 1 && !matrix && mask.length === 0 && op[1] === "=")
      rhs = "vec" + width + "f(" + rhs + ")";
    if (mask.length > 1) {
      // Evaluate the RHS once before any destination lane changes (e.g. ret.yx=ret.xy).
      const temp = "rhs" + output.length;
      output.push("let " + temp + "=vec" + mask.length + "f(" + rhs + ");");
      [...mask].forEach((lane, i) =>
        output.push(prefix + "." + lane + " " + op[1] + " " + temp + "." + "xyzw"[i] + ";"),
      );
    } else if (integer) {
      if (width !== 1 || value.width !== 1 || mask)
        throw new Error("Expected scalar integer assignment");
      if (op[1] === "=" || value.integer)
        output.push(prefix + " " + op[1] + " i32(" + value.code + ");");
      else output.push(prefix + " = i32(f32(" + prefix + ") " + op[1]![0] + " (" + rhs + "));");
    } else {
      output.push(prefix + (mask ? "." + mask : "") + " " + op[1] + " " + rhs + ";");
    }
  }
  function expression(source: string, width = 1, firstPhase?: string) {
    // HLSL's tex2D returns float4; colour calculations in these shader bodies consume its RGB.
    const expr = source
      .replace(/\btex3d(?=\s*\()/g, "tex3D")
      .replace(/\btex2d(?=\s*\()/g, "tex2D")
      .replace(/\btex2D\s*\(\s*sampler_main\s*,/g, "GetMain(")
      .replace(/(GetMain\s*\([^()]*\))\.(?:xyz|rgb)\b/g, "$1");
    const tokens =
      expr.match(/<=|>=|==|!=|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[a-zA-Z_]\w*|\S/g) ?? [];
    if (tokens.length > 512) throw new Error("Shader expression exceeds 512 tokens");
    const translated: string[] = [];
    const sampleSwizzles = new Map<number, string>();
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i]!;
      // On the reference GL backend, a scaled cosine of this unwritten pair
      // contributes zero. An explicit zero assignment instead produces cos(0).
      if (
        firstPhase &&
        t === "cos" &&
        tokens[i + 1] === "(" &&
        Number.isFinite(Number(tokens[i + 2])) &&
        Number(tokens[i + 2]) > 0 &&
        tokens[i + 3] === "*" &&
        tokens[i + 4] === firstPhase &&
        tokens[i + 5] === ")"
      ) {
        translated.push("vec2f", "(", "0.", ")");
        i += 5;
        continue;
      }
      // WGSL has no prefix plus; preserve binary plus between operands.
      if (t === "+" && (i === 0 || ["(", ",", "+", "-", "*", "/"].includes(tokens[i - 1]!)))
        continue;
      if (t === "tex3D" && tokens[i + 1] === "(" && tokens[i + 3] === ",") {
        const sampler = tokens[i + 2];
        if (sampler !== "sampler_noisevol_lq" && sampler !== "sampler_noisevol_hq")
          throw new Error("Unsupported volume sampler " + sampler);
        const quality = sampler === "sampler_noisevol_lq" ? "lq" : "hq";
        translated.push(sampleFunction({ kind: "volume", quality }, "sampleVolume"), "(");
        i += 3;
        continue;
      }
      if (t === "tex2D" && tokens[i + 1] === "(" && tokens[i + 3] === ",") {
        const sampler = tokens[i + 2]!;
        const blur = /^sampler_blur([123])$/.exec(sampler);
        if (blur) {
          translated.push("sampleRawBlur" + blur[1], "(");
          i += 3;
          continue;
        }
        const mode = /^sampler_(fc|fw|pc|pw)_main$/i.exec(sampler)?.[1];
        const noise = /^sampler_(pw_)?noise_(lq|mq|hq)$/.exec(sampler);
        if (mode || noise) {
          let end = i + 4,
            depth = 1;
          for (; end < tokens.length; end++) {
            if (tokens[end] === "(") depth++;
            if (tokens[end] === ")" && --depth === 0) break;
          }
          if (end === tokens.length) throw new Error("Unclosed texture sample");
          if (i === 0 && tokens[end + 1] !== "." && width !== 4) {
            const direct = end === tokens.length - 1;
            sampleSwizzles.set(
              end,
              direct && width === 1 ? ".r" : direct && width === 2 ? ".rg" : ".rgb",
            );
          }
          const fn = noise
            ? sampleFunction(
                {
                  kind: "noise",
                  quality: noise[2] === "mq" ? "mq" : noise[2] === "hq" ? "hq" : "lq",
                },
                noise[1] ? "sampleNoisePoint" : "sampleNoise",
              )
            : "sample" + mode!.toUpperCase();
          translated.push(fn, "(");
          i += 3;
          continue;
        }
        if (!declared.has(sampler)) throw new Error("Undeclared texture sampler " + sampler);
        if (isMissingImage(sampler.slice("sampler_".length))) {
          translated.push("sampleMissing", "(");
          i += 3;
          continue;
        }
        // The bundled native texture search path contains one eligible image.
        const random = /^sampler_rand(?:0\d|1[0-5])(?:_(\w+))?$/.exec(sampler);
        const asset = random
          ? [...textureCatalog].find(([name]) =>
              name.slice(8).startsWith(random[1]?.toLowerCase() ?? ""),
            )?.[1]
          : textureCatalog.get(sampler);
        if (!asset) throw new Error("Missing preset texture " + sampler);
        translated.push(sampleFunction({ kind: "image", url: asset }, "sampleNamed"), "(");
        i += 3;
        continue;
      }
      if (
        t.startsWith("texsize_") &&
        !locals.has(t) &&
        isMissingImage(t.slice("texsize_".length))
      ) {
        translated.push("vec4f", "(", "1.", ")");
        continue;
      }
      translated.push(translateToken(t, i));
      const swizzle = sampleSwizzles.get(i);
      if (swizzle) translated.push(".", swizzle.slice(1));
    }
    function translateToken(t: string, i: number): string {
      if (/^[.\d]/.test(t) && t !== ".") {
        if (!Number.isFinite(Number(t))) throw new Error("Invalid shader number");
        return t;
      }
      if (["%", "<", ">", "<=", ">=", "==", "!="].includes(t)) return t;
      if (t === "[" || t === "]" || t === "." || /^[()+*/,-]$/.test(t)) return t;
      if (tokens[i - 1] === "." && /^(?:[xyzw]{1,4}|[rgba]{1,4})$/.test(t)) return t;
      if (t === "float2x2" && tokens[i + 1] === "(") return "matrix2";
      if (tokens[i + 1] === "(" && Object.hasOwn(functions, t) && t !== "tex2D")
        return functions[t]!;
      if (t === "M_PI") return "3.14159265359";
      if (t === "M_PI_2") return "6.28318530718";
      if (t === "M_INV_PI_2") return "0.159154943091895";
      if (locals.has(t) && tokens[i + 1] !== "(") return "m_" + t;
      throw new Error("Unsupported shader symbol " + t);
    }
    return resolveExpression(
      translated,
      widths,
      matrices,
      integers,
      literalSums,
      products,
      uniforms,
      scopes.length ? new Map() : literalProducts,
      scopes.length ? new Set() : constantSums,
      scopes.length ? new Set() : literalVectors,
      scopes.length ? new Map() : literalSumLanes,
      scopes.length ? new Set() : frameConstants,
      profile,
      scopes.length ? new Set() : rgbDifferences,
    );
  }
  if (scopes.length) throw new Error("Unclosed shader scope");
  if (!writes) throw new Error("Shader must assign ret");
  if (bodyBlock) output.push("}");
  let code = output.join("\n");
  // q1..q32 are aliases of the packed bank lanes, including for local shader writes.
  if (/\bm__q[a-h]\b|\bm_q\d+ [+*/-]?=(?!=)/.test(code))
    code = code.replace(/\bm_q(\d+)\b/g, (_, number: string) => {
      const lane = Number(number) - 1;
      if (lane < 0 || lane >= 32 || number.startsWith("0")) return "m_q" + number;
      return "m__q" + "abcdefgh"[lane >> 2] + "." + "xyzw"[lane % 4];
    });
  const blurLevels = [1, 2, 3].filter(
    (level) =>
      code.includes("sampleBlur" + level + " (") || code.includes("sampleRawBlur" + level + " ("),
  );
  return {
    body: code,
    // projectM inserts plain main, then binds main descriptors in bytewise name order.
    firstMain: [
      "main",
      ...Array.from(source.matchAll(/sampler_((?:fc|fw|pc|pw)_main)\b/gi), (m) => m[1]!),
    ]
      .sort()[0]!
      .split("_")[0]!
      .toUpperCase(),
    images,
    blurLevels,
    usesFrameRandom: /\bm_rand_frame\b/.test(code),
  };
}
