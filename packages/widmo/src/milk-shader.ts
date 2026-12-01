// Only declarations, assignments, arithmetic and these HLSL intrinsics cross the GPU boundary.
const types = { float: "f32", float2: "vec2f", float3: "vec3f", float4: "vec4f" };
const functions: Readonly<Record<string, string>> = {
  ...types,
  lerp: "mix",
  frac: "fract",
  GetMain: "sampleMain",
  GetBlur1: "sampleBlur",
  tex2D: "sampleMain",
  ...Object.fromEntries(
    "abs atan2 cos dot exp floor length max min normalize pow saturate sin smoothstep step sqrt clamp"
      .split(" ")
      .map((x) => [x, x]),
  ),
};
export function shaderBody(source: string) {
  const clean = source.replace(/\/\/[^\n]*/g, "");
  const body = /^\s*shader_body\s*\{([^{}]*)\}\s*$/.exec(clean)?.[1];
  if (!body) throw new Error("Expected a MilkDrop shader_body");
  const locals = new Set([
    "ret",
    "uv",
    "uv_orig",
    "time",
    "texsize",
    ...Array.from({ length: 32 }, (_, i) => "q" + (i + 1)),
  ]);
  const output: string[] = [];
  let writes = false;
  const statements = body.split(";");
  if (statements.pop()?.trim()) throw new Error("Expected shader statement terminator");
  if (statements.length > 256) throw new Error("Shader exceeds 256 statements");
  for (let s of statements) {
    s = s.trim();
    if (!s) continue;
    const decl = /^(float[234]?)\s+([A-Za-z_]\w*)\s*(.*)$/s.exec(s);
    let prefix = "";
    if (decl) {
      const [, t, name, rest] = decl;
      if (locals.has(name!)) throw new Error("Duplicate shader variable " + name);
      locals.add(name!);
      prefix = "var m_" + name + ":" + types[t as keyof typeof types];
      s = rest!.trim();
      if (!s) {
        output.push(prefix + ";");
        continue;
      }
    } else {
      const assign = /^([A-Za-z_]\w*)\s*(.*)$/s.exec(s);
      if (!assign || !locals.has(assign[1]!))
        throw new Error("Unsupported shader statement " + s.slice(0, 64));
      prefix = "m_" + assign[1];
      writes ||= assign[1] === "ret";
      s = assign[2]!;
    }
    const op = /^([+\-*/]?=)\s*(.+)$/s.exec(s);
    if (!op) throw new Error("Expected shader assignment");
    // HLSL's tex2D returns float4; colour calculations in these shader bodies consume its RGB.
    const expr = op[2]!
      .replace(/\btex2D\s*\(\s*sampler_main\s*,/g, "GetMain(")
      .replace(/(GetMain\s*\([^()]*\))\.(?:xyz|rgb)\b/g, "$1");
    const tokens = expr.match(/(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[a-zA-Z_]\w*|\S/g) ?? [];
    if (tokens.length > 512) throw new Error("Shader expression exceeds 512 tokens");
    const translated = tokens.map((t, i) => {
      if (/^[.\d]/.test(t) && t !== ".") {
        if (!Number.isFinite(Number(t))) throw new Error("Invalid shader number");
        return t;
      }
      if (t === "." || /^[()+*/,-]$/.test(t)) return t;
      if (tokens[i - 1] === "." && /^(?:[xyzw]{1,4}|[rgba]{1,4})$/.test(t)) return t;
      if (tokens[i + 1] === "(" && Object.hasOwn(functions, t) && t !== "tex2D")
        return functions[t];
      if (locals.has(t)) return "m_" + t;
      throw new Error("Unsupported shader symbol " + t);
    });
    let expression = translated.join(" ");
    if (
      decl &&
      decl[1] !== "float" &&
      /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(expr.trim())
    ) {
      expression = types[decl[1] as keyof typeof types] + "(" + expression + ")";
    }
    output.push(prefix + " " + op[1] + " " + expression + ";");
  }
  if (!writes) throw new Error("Shader must assign ret");
  return output.join("\n");
}
